// The vault on Windows.
//
// A random master key guards the file. It is stored twice, wrapped each time:
//   for this PC: in Windows Hello (a signature only the person's face, finger or PIN releases), then in
//     the security chip (an RSA key that cannot leave it), then in the Windows account (DPAPI).
//     A PC without Hello or without a chip skips that layer.
//   for a bad day: in a recovery code, because a PIN reset or a new PC takes the Hello key away.
// Every save encrypts the details with a new random key under the master key, and binds the whole
// header to it, so a changed file does not open. While the vault is locked, things can be put in but
// not taken out: they are encrypted to a public key whose other half is inside the vault.
#include <windows.h>
#include <bcrypt.h>
#include <dpapi.h>
#include <ncrypt.h>
#include <atomic>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <thread>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Security.Credentials.h>
#include <winrt/Windows.Security.Cryptography.h>
#include <winrt/Windows.Storage.Streams.h>
#include "platform.h"
#include "vault.h"
namespace {
using std::string;
using namespace winrt::Windows::Security::Credentials;
using winrt::Windows::Security::Cryptography::CryptographicBuffer;
const char kMark[] = "LUME-PROFILE-1";
const wchar_t kChipKey[] = L"Lume profile";
enum { MARK, LOCK, NAME, CHALLENGE, SELF, RECOVERY, INBOX, KEY, BODY, PARTS };
constexpr size_t kMaxInbox = 4 << 20;

PUCHAR P(const string& s) { return reinterpret_cast<PUCHAR>(const_cast<char*>(s.data())); }
ULONG L(const string& s) { return static_cast<ULONG>(s.size()); }
void Wipe(string& s) { if (!s.empty()) SecureZeroMemory(s.data(), s.size()); s.clear(); }
// Wipes a secret when it goes out of scope.
struct Secret {
  string s;
  Secret() = default;
  explicit Secret(string v) : s(std::move(v)) {}
  Secret(const Secret&) = delete;
  Secret& operator=(const Secret&) = delete;
  ~Secret() { Wipe(s); }
};
string Random(size_t n) {
  string s(n, 0);
  if (BCryptGenRandom(nullptr, P(s), L(s), BCRYPT_USE_SYSTEM_PREFERRED_RNG)) abort();
  return s;
}
string Derive(const string& secret, const string& use) {
  string key = "Lume profile v1 " + use, out(32, 0);
  if (BCryptHash(BCRYPT_HMAC_SHA256_ALG_HANDLE, P(key), L(key), P(secret), L(secret), P(out), 32)) return "";
  return out;
}
// AES-256-GCM. Sealed bytes are nonce (12), tag (16), then the text.
bool Gcm(bool seal, const string& key, const string& bound, const string& in, string& out) {
  if (key.size() != 32 || (!seal && in.size() < 28)) return false;
  BCRYPT_KEY_HANDLE k = nullptr;
  if (BCryptGenerateSymmetricKey(BCRYPT_AES_GCM_ALG_HANDLE, &k, nullptr, 0, P(key), 32, 0)) return false;
  string head = seal ? Random(12) + string(16, 0) : in.substr(0, 28), text = seal ? in : in.substr(28), got(text.size(), 0);
  BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO m;
  BCRYPT_INIT_AUTH_MODE_INFO(m);
  m.pbNonce = P(head); m.cbNonce = 12;
  m.pbTag = P(head) + 12; m.cbTag = 16;
  m.pbAuthData = P(bound); m.cbAuthData = L(bound);
  ULONG n = 0;
  NTSTATUS st = seal ? BCryptEncrypt(k, P(text), L(text), &m, nullptr, 0, P(got), L(got), &n, 0)
                     : BCryptDecrypt(k, P(text), L(text), &m, nullptr, 0, P(got), L(got), &n, 0);
  BCryptDestroyKey(k);
  if (seal) Wipe(text);
  if (st) { Wipe(got); return false; }
  out = seal ? head + got : got;
  if (seal) return true;
  Wipe(got);
  return true;
}
bool Account(bool seal, const string& in, string& out) {
  string b(in.size() + 4096, 0);
  int64_t n = Protect(seal ? 1 : 0, P(in), in.size(), P(b), b.size());
  if (n < 0) return false;
  b.resize(static_cast<size_t>(n));
  out = b;
  Wipe(b);
  return true;
}

// ---- the security chip ----

NCRYPT_KEY_HANDLE ChipKey(bool make) {
  NCRYPT_PROV_HANDLE p = 0;
  NCRYPT_KEY_HANDLE k = 0;
  if (NCryptOpenStorageProvider(&p, MS_PLATFORM_CRYPTO_PROVIDER, 0)) return 0;
  if (NCryptOpenKey(p, &k, kChipKey, 0, NCRYPT_SILENT_FLAG)) {
    k = 0;
    DWORD bits = 2048;
    if (make && !NCryptCreatePersistedKey(p, &k, BCRYPT_RSA_ALGORITHM, kChipKey, 0, 0)) {
      if (NCryptSetProperty(k, NCRYPT_LENGTH_PROPERTY, reinterpret_cast<PBYTE>(&bits), sizeof bits, 0) || NCryptFinalizeKey(k, NCRYPT_SILENT_FLAG)) {
        NCryptFreeObject(k);
        k = 0;
      }
    }
  }
  NCryptFreeObject(p);
  return k;
}
bool Chip(bool seal, const string& in, string& out) {
  NCRYPT_KEY_HANDLE k = ChipKey(seal);
  if (!k) return false;
  BCRYPT_OAEP_PADDING_INFO pad = {BCRYPT_SHA256_ALGORITHM, nullptr, 0};
  string b(512, 0);
  DWORD n = 0;
  auto st = seal ? NCryptEncrypt(k, P(in), L(in), &pad, P(b), L(b), &n, NCRYPT_PAD_OAEP_FLAG | NCRYPT_SILENT_FLAG)
                 : NCryptDecrypt(k, P(in), L(in), &pad, P(b), L(b), &n, NCRYPT_PAD_OAEP_FLAG | NCRYPT_SILENT_FLAG);
  NCryptFreeObject(k);
  if (!st) { b.resize(n); out = b; }
  Wipe(b);
  return !st;
}

// ---- Windows Hello ----

// The dialog can open behind the window that asked for it. Brings it to the front.
struct Front {
  std::atomic<bool> stop{false};
  std::thread t{[this] {
    for (int i = 0; i < 40 && !stop; i++) {
      if (HWND w = FindWindowW(L"Credential Dialog Xaml Host", nullptr)) { SetForegroundWindow(w); return; }
      Sleep(150);
    }
  }};
  ~Front() { stop = true; t.join(); }
};
bool HelloReady() {
  try { return KeyCredentialManager::IsSupportedAsync().get(); } catch (...) { return false; }
}
string From(KeyCredentialStatus s) { return s == KeyCredentialStatus::NotFound ? "lost" : s == KeyCredentialStatus::UnknownError ? "failed" : "no"; }
// The key a signature over `challenge` gives. The same key signs the same bytes the same way each time.
string Hello(const string& name, const string& challenge, bool make, string& key) {
  try {
    Front front;
    winrt::hstring id = winrt::to_hstring(name);
    auto r = make ? KeyCredentialManager::RequestCreateAsync(id, KeyCredentialCreationOption::ReplaceExisting).get()
                  : KeyCredentialManager::OpenAsync(id).get();
    if (r.Status() != KeyCredentialStatus::Success) return From(r.Status());
    auto data = CryptographicBuffer::CreateFromByteArray(winrt::array_view<const uint8_t>(P(challenge), P(challenge) + challenge.size()));
    auto s = r.Credential().RequestSignAsync(data).get();
    if (s.Status() != KeyCredentialStatus::Success) return From(s.Status());
    winrt::com_array<uint8_t> sig;
    CryptographicBuffer::CopyToByteArray(s.Result(), sig);
    Secret whole(string(sig.begin(), sig.end()));
    SecureZeroMemory(sig.data(), sig.size());
    key = Derive(whole.s, "hello");
    return "ok";
  } catch (...) { return "failed"; }
}

// ---- the inbox: anyone can put in, only the open vault takes out ----

bool InboxKeys(string& pub, string& priv) {
  BCRYPT_KEY_HANDLE k = nullptr;
  if (BCryptGenerateKeyPair(BCRYPT_RSA_ALG_HANDLE, &k, 3072, 0)) return false;
  bool ok = !BCryptFinalizeKeyPair(k, 0);
  auto get = [&](LPCWSTR kind, string& out) {
    ULONG n = 0;
    if (BCryptExportKey(k, nullptr, kind, nullptr, 0, &n, 0)) return false;
    out.assign(n, 0);
    return !BCryptExportKey(k, nullptr, kind, P(out), n, &n, 0);
  };
  ok = ok && get(BCRYPT_RSAPUBLIC_BLOB, pub) && get(BCRYPT_RSAFULLPRIVATE_BLOB, priv);
  BCryptDestroyKey(k);
  return ok;
}
bool Rsa(bool seal, const string& blob, const string& in, string& out) {
  BCRYPT_KEY_HANDLE k = nullptr;
  if (BCryptImportKeyPair(BCRYPT_RSA_ALG_HANDLE, nullptr, seal ? BCRYPT_RSAPUBLIC_BLOB : BCRYPT_RSAFULLPRIVATE_BLOB, &k, P(blob), L(blob), 0)) return false;
  BCRYPT_OAEP_PADDING_INFO pad = {BCRYPT_SHA256_ALGORITHM, nullptr, 0};
  string b(1024, 0);
  ULONG n = 0;
  auto st = seal ? BCryptEncrypt(k, P(in), L(in), &pad, nullptr, 0, P(b), L(b), &n, BCRYPT_PAD_OAEP)
                 : BCryptDecrypt(k, P(in), L(in), &pad, nullptr, 0, P(b), L(b), &n, BCRYPT_PAD_OAEP);
  BCryptDestroyKey(k);
  if (!st) { b.resize(n); out = b; }
  Wipe(b);
  return !st;
}

// ---- files ----

string Load(const string& path) {
  std::ifstream f(FsPath(path), std::ios::binary);
  return {std::istreambuf_iterator<char>(f), {}};
}
bool Put(const string& path, const string& s, bool add) {
  auto to = FsPath(add ? path : path + ".new").wstring();
  HANDLE h = CreateFileW(to.c_str(), add ? FILE_APPEND_DATA : GENERIC_WRITE, 0, nullptr, add ? OPEN_ALWAYS : CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  DWORD n = 0;
  bool ok = WriteFile(h, s.data(), L(s), &n, nullptr) && n == s.size() && FlushFileBuffers(h);
  CloseHandle(h);
  return ok && (add || MoveFileExW(to.c_str(), FsPath(path).c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH));
}
bool There(const string& path) { return GetFileAttributesW(FsPath(path).c_str()) != INVALID_FILE_ATTRIBUTES; }
bool Read(const string& path, Parts& p) {
  size_t at = 0;
  return SplitParts(Load(path), at, p) && p.size() == PARTS && p[MARK] == kMark;
}

// ---- the open vault ----

struct Open {
  bool on = false;
  alignas(16) uint8_t master[32];  // scrambled in memory except while in use
  Parts head;                      // the parts before KEY, as they were when it opened
  string priv;                     // the inbox's private half, scrambled the same way
  size_t priv_size = 0;
} now;
void Hide(const string& master, const string& priv) {
  memcpy(now.master, master.data(), 32);
  CryptProtectMemory(now.master, 32, CRYPTPROTECTMEMORY_SAME_PROCESS);
  now.priv_size = priv.size();
  now.priv = priv;
  now.priv.resize((priv.size() + 15) / 16 * 16);
  CryptProtectMemory(now.priv.data(), L(now.priv), CRYPTPROTECTMEMORY_SAME_PROCESS);
}
void Master(Secret& s) {
  s.s.assign(reinterpret_cast<char*>(now.master), 32);
  CryptUnprotectMemory(s.s.data(), 32, CRYPTPROTECTMEMORY_SAME_PROCESS);
}
void Private(Secret& s) {
  s.s = now.priv;
  CryptUnprotectMemory(s.s.data(), L(s.s), CRYPTPROTECTMEMORY_SAME_PROCESS);
  s.s.resize(now.priv_size);
}
bool Has(const string& lock, const char* what) { return (" " + lock + " ").find(string(" ") + what + " ") != string::npos; }

// Wraps the master key for this PC, with every layer it has.
string WrapHere(const string& master, Parts& head) {
  Secret blob{master};
  string lock = "user";
  if (HelloReady()) {
    { char hex[33]; string r = Random(16); for (int i = 0; i < 16; i++) snprintf(hex + 2 * i, 3, "%02x", static_cast<unsigned char>(r[i])); head[NAME] = string("Lume ") + hex; }
    head[CHALLENGE] = Random(32);
    Secret key;
    string st = Hello(head[NAME], head[CHALLENGE], true, key.s);
    if (st != "ok") return st;
    string out;
    if (!Gcm(true, key.s, "", blob.s, out)) return "failed";
    blob.s = out;
    lock = "hello " + lock;
  } else head[NAME] = head[CHALLENGE] = "";
  string in_chip, back;
  // Trusted only after it has given the same bytes back.
  if (Chip(true, blob.s, in_chip) && Chip(false, in_chip, back) && back == blob.s) { blob.s = in_chip; lock = "chip " + lock; }
  Wipe(back);
  head[LOCK] = lock;
  return Account(true, blob.s, head[SELF]) ? "ok" : "failed";
}
string UnwrapHere(const Parts& p, Secret& master) {
  Secret a, b;
  if (!Account(false, p[SELF], a.s)) return "lost";
  if (Has(p[LOCK], "chip")) { if (!Chip(false, a.s, b.s)) return "lost"; std::swap(a.s, b.s); }
  if (Has(p[LOCK], "hello")) {
    Secret key;
    string st = Hello(p[NAME], p[CHALLENGE], false, key.s);
    if (st != "ok") return st;
    if (!Gcm(false, key.s, "", a.s, b.s)) return "lost";
    std::swap(a.s, b.s);
  }
  if (a.s.size() != 32) return "lost";
  master.s = a.s;
  return "ok";
}

const char kLetters[] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
string Plain(const string& code) {  // forgives small letters, spaces, and O for 0
  string out;
  for (char c : code) {
    c = static_cast<char>(toupper(static_cast<unsigned char>(c)));
    if (c == 'O') c = '0';
    if (c == 'I' || c == 'L') c = '1';
    if (strchr(kLetters, c) && c) out += c;
  }
  return out;
}
bool WrapCode(const string& master, Parts& head, string& code) {
  string r = Random(32);
  code.clear();
  for (size_t i = 0; i < 32; i++) { if (i && i % 4 == 0) code += '-'; code += kLetters[r[i] & 31]; }  // 160 bits
  Secret key{Derive(Plain(code), "recovery")};
  return Gcm(true, key.s, "", master, head[RECOVERY]);
}

bool Write(const string& path, const string& text) {
  Secret master, priv, fresh{Random(32)};
  Master(master);
  Private(priv);
  Secret body{JoinParts({text, priv.s})};
  Parts p = now.head;
  p.resize(PARTS);
  Parts head(p.begin(), p.begin() + KEY);
  if (!Gcm(true, master.s, JoinParts(head), fresh.s, p[KEY])) return false;
  head.push_back(p[KEY]);
  return Gcm(true, fresh.s, JoinParts(head), body.s, p[BODY]) && Put(path, JoinParts(p), false);
}
}  // namespace

VaultAnswer VaultPeek(const string& path) {
  Parts p;
  if (!There(path)) {
    VaultAnswer a{"none", HelloReady() ? "hello user" : "user"};
    if (NCRYPT_KEY_HANDLE k = ChipKey(true)) { NCryptFreeObject(k); a.lock = "chip " + a.lock; }
    return a;
  }
  return Read(path, p) ? VaultAnswer{"ok", p[LOCK]} : VaultAnswer{"broken"};
}
VaultAnswer VaultMake(const string& path, const string& text) {
  if (There(path)) return {};
  Secret master{Random(32)}, priv;
  Parts head(KEY);
  head[MARK] = kMark;
  VaultAnswer a;
  a.status = WrapHere(master.s, head);
  if (a.status != "ok") return a;
  if (!WrapCode(master.s, head, a.code) || !InboxKeys(head[INBOX], priv.s)) return {};
  now.head = head;
  Hide(master.s, priv.s);
  now.on = Write(path, text);
  if (!now.on) { VaultLock(); return {}; }
  a.lock = head[LOCK];
  a.text = text;
  return a;
}
VaultAnswer VaultOpen(const string& path, const string& code) {
  if (!There(path)) return {"none"};
  Parts p;
  if (!Read(path, p)) return {"broken"};
  Secret master, fresh, body;
  if (code.empty()) {
    string st = UnwrapHere(p, master);
    if (st != "ok") return {st, p[LOCK]};
  } else {
    Secret key{Derive(Plain(code), "recovery")};
    if (!Gcm(false, key.s, "", p[RECOVERY], master.s)) return {"no", p[LOCK]};
  }
  Parts head(p.begin(), p.begin() + KEY), in;
  if (!Gcm(false, master.s, JoinParts(head), p[KEY], fresh.s)) return {"broken", p[LOCK]};
  head.push_back(p[KEY]);
  size_t at = 0;
  if (!Gcm(false, fresh.s, JoinParts(head), p[BODY], body.s) || !SplitParts(body.s, at, in) || in.size() != 2) return {"broken", p[LOCK]};
  head.pop_back();
  now.head = head;
  Hide(master.s, in[1]);
  now.on = true;
  VaultAnswer a{"ok", p[LOCK], in[0]};
  // A code means this PC could not open it, or is a new one. Tie it to this PC from here on.
  if (!code.empty() && WrapHere(master.s, now.head) == "ok" && Write(path, in[0])) a.lock = now.head[LOCK];
  else if (!code.empty()) now.head = head;
  string box = Load(path + ".in");
  Parts d;
  for (at = 0; SplitParts(box, at, d) && d.size() == 2;) {
    Secret key;
    string text;
    if (Rsa(false, in[1], d[0], key.s) && Gcm(false, key.s, "inbox", d[1], text)) a.dropped.push_back(text);
  }
  Wipe(in[1]);
  return a;
}
VaultAnswer VaultSave(const string& path, const string& text) {
  if (!now.on || !Write(path, text)) return {};
  DeleteFileW(FsPath(path + ".in").c_str());
  return {"ok", now.head[LOCK]};
}
VaultAnswer VaultDrop(const string& path, const string& text) {
  Parts p;
  if (!There(path)) return {"none"};
  if (!Read(path, p)) return {"broken"};
  std::error_code e;
  auto size = std::filesystem::file_size(FsPath(path + ".in"), e);
  if (!e && size > kMaxInbox) return {};
  Secret key{Random(32)};
  Parts d(2);
  if (!Rsa(true, p[INBOX], key.s, d[0]) || !Gcm(true, key.s, "inbox", text, d[1])) return {};
  return {Put(path + ".in", JoinParts(d), true) ? "ok" : "failed"};
}
VaultAnswer VaultNewCode(const string& path) {
  if (!now.on) return {};
  VaultAnswer a = VaultOpen(path, "");  // asks the person again, and reads what is there
  if (a.status != "ok") return a;
  Secret master;
  Master(master);
  if (!WrapCode(master.s, now.head, a.code) || !Write(path, a.text)) return {};
  Wipe(a.text);
  a.dropped.clear();
  return a;
}
VaultAnswer VaultErase(const string& path) {
  Parts p;
  if (Read(path, p) && Has(p[LOCK], "hello")) { try { KeyCredentialManager::DeleteAsync(winrt::to_hstring(p[NAME])).get(); } catch (...) {} }
  VaultLock();
  DeleteFileW(FsPath(path + ".in").c_str());
  return {DeleteFileW(FsPath(path).c_str()) ? "ok" : "failed"};
}
void VaultLock() {
  SecureZeroMemory(now.master, 32);
  Wipe(now.priv);
  now.head.clear();
  now.on = false;
}
