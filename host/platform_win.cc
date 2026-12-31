// Built as lume.dll. CEF's signed-off bootstrap.exe (shipped as lume.exe) loads it and sets up
// Chromium's sandbox before any of this runs.
#include <windows.h>
#include <dpapi.h>
#include <knownfolders.h>
#include <sapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <softpub.h>
#include <wintrust.h>
#include <amsi.h>
#include <mutex>
#include <string>
#include <thread>
#include "include/cef_app.h"
#include "include/cef_sandbox_win.h"
#include "platform.h"
int LumeRun(const CefMainArgs& args, void* sandbox);
const char kPlatform[] = "windows";
static std::wstring W(const std::string& s) {
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w(n, 0);
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
  return w;
}
static std::string U(const std::wstring& w) {
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s(n, 0);
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
  return s;
}
static std::string Slash(std::string s) { for (auto& c : s) if (c == '\\') c = '/'; return s; }
static std::string Known(REFKNOWNFOLDERID id) {
  PWSTR p = nullptr;
  std::string out;
  if (SUCCEEDED(SHGetKnownFolderPath(id, 0, nullptr, &p))) out = Slash(U(p));
  CoTaskMemFree(p);
  return out;
}
std::string ExeDir() {
  wchar_t b[32768];
  DWORD n = GetModuleFileNameW(nullptr, b, 32768);
  std::string s = Slash(U(std::wstring(b, n)));
  return s.substr(0, s.rfind('/'));
}
std::string DataDir() {
  static const std::string dir = [] {
    std::string base = Known(FOLDERID_LocalAppData), now = base + "/Lume";
    if (GetFileAttributesW(W(now).c_str()) != INVALID_FILE_ATTRIBUTES) return now;
    // Earlier builds were called Glasstide, and Kinglet before that. Bring everything along once.
    for (const char* name : {"/Glasstide", "/Kinglet"}) {
      const std::string old = base + name;
      if (GetFileAttributesW(W(old + "/engine").c_str()) == INVALID_FILE_ATTRIBUTES) continue;
      // The installer that just updated us runs from inside the old folder and needs a moment to end.
      for (int i = 0; i < 50; i++) {
        if (MoveFileW(W(old).c_str(), W(now).c_str())) return now;
        Sleep(200);
      }
      return old;  // still in use: better the old name than a browser that seems to have lost everything
    }
    return now;
  }();
  return dir;
}
void MarkRunning() {
  CreateMutexW(nullptr, FALSE, L"LumeRunning");  // held until the process ends
  // The installer Glasstide started could empty its program folder but not remove it, because it was
  // running from there. This only ever removes an empty folder.
  RemoveDirectoryW(W(Known(FOLDERID_LocalAppData) + "/Programs/Glasstide").c_str());
}
bool HoldFile(const std::string& path) {
  // Nobody else can open it, and Windows removes it when this process ends, however that happens.
  for (int i = 0; i < 5; i++) {
    HANDLE h = CreateFileW(W(path).c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_ALWAYS,
                           FILE_ATTRIBUTE_NORMAL | FILE_FLAG_DELETE_ON_CLOSE, nullptr);
    if (h != INVALID_HANDLE_VALUE) return true;  // kept open on purpose
    if (GetLastError() != ERROR_SHARING_VIOLATION && GetLastError() != ERROR_ACCESS_DENIED) return false;
    Sleep(10);  // another window may only be looking
  }
  return false;
}
bool FileIsHeld(const std::string& path) {
  HANDLE h = CreateFileW(W(path).c_str(), GENERIC_READ, 0, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h != INVALID_HANDLE_VALUE) { CloseHandle(h); return false; }
  return GetLastError() == ERROR_SHARING_VIOLATION;
}
void LaunchSelf(const std::vector<std::string>& args) {
  wchar_t exe[32768];
  if (!GetModuleFileNameW(nullptr, exe, 32768)) return;
  std::wstring line = L"\"" + std::wstring(exe) + L"\"";
  for (auto& s : args) line += L" \"" + W(s) + L"\"";  // ids and paths, which cannot hold a quote
  STARTUPINFOW si = {sizeof si};
  PROCESS_INFORMATION pi = {};
  if (CreateProcessW(exe, line.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) {
    AllowSetForegroundWindow(pi.dwProcessId);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
  }
}
void RunInstaller(const std::string& path, bool reopen) {
  std::wstring file = W(path);
  for (auto& c : file) if (c == L'/') c = L'\\';
  std::wstring line = L"\"" + file + L"\" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UPDATE=1" + (reopen ? L" /REOPEN=1" : L"");
  // Started from the temporary folder, so that it does not hold on to the one it replaces.
  wchar_t temp[MAX_PATH + 1] = L"";
  GetTempPathW(MAX_PATH + 1, temp);
  STARTUPINFOW si = {sizeof si};
  PROCESS_INFORMATION pi = {};
  if (CreateProcessW(nullptr, line.data(), nullptr, nullptr, FALSE, DETACHED_PROCESS, nullptr, temp[0] ? temp : nullptr, &si, &pi)) {
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
  }
}
std::string NativePath(std::string path) { for (auto& c : path) if (c == '/') c = '\\'; return path; }
std::string DownloadsDir() { return Known(FOLDERID_Downloads); }
std::filesystem::path FsPath(const std::string& s) { return W(s); }
void* CoreSymbol(const char* name) {
  static HMODULE lib = LoadLibraryW(W(ExeDir() + "/lume_core.dll").c_str());
  return lib ? reinterpret_cast<void*>(GetProcAddress(lib, name)) : nullptr;
}
bool NoSandboxWanted(bool) { return false; }  // no way to run unsandboxed on Windows
static ISpVoice* Voice() {
  static ISpVoice* v = [] {
    ISpVoice* p = nullptr;
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    CoCreateInstance(CLSID_SpVoice, nullptr, CLSCTX_ALL, IID_ISpVoice, reinterpret_cast<void**>(&p));
    return p;
  }();
  return v;
}
void Speak(const std::string& text, int rate, int volume) {
  if (auto* v = Voice()) {
    v->SetRate(rate);
    v->SetVolume(static_cast<USHORT>(volume));
    v->Speak(W(text).c_str(), SPF_ASYNC | SPF_PURGEBEFORESPEAK | SPF_IS_NOT_XML, nullptr);
  }
}
void Hush() { if (auto* v = Voice()) v->Speak(L"", SPF_ASYNC | SPF_PURGEBEFORESPEAK, nullptr); }
void CopyText(const std::string& text) {
  if (!OpenClipboard(nullptr)) return;
  EmptyClipboard();
  std::wstring w = W(text);
  if (HGLOBAL h = GlobalAlloc(GMEM_MOVEABLE, (w.size() + 1) * sizeof(wchar_t))) {
    memcpy(GlobalLock(h), w.c_str(), (w.size() + 1) * sizeof(wchar_t));
    GlobalUnlock(h);
    SetClipboardData(CF_UNICODETEXT, h);
  }
  CloseClipboard();
}
void OpenInFiles(const std::string& path) {
  std::wstring w = W(path);
  for (auto& c : w) if (c == L'/') c = L'\\';
  ShellExecuteW(nullptr, L"open", L"explorer.exe", (L"/select,\"" + w + L"\"").c_str(), nullptr, SW_SHOWNORMAL);
}
static std::mutex tor_mu;
static HANDLE tor = nullptr;
void RunTor(const std::string& exe, const std::string& settings, std::function<void()> ended) {
  StopTor();
  // Tor reads its command line in the old code page, so the one full path it gets is a short, plain one.
  const std::wstring lists = W(exe.substr(0, exe.rfind('/'))), folder = W(settings.substr(0, settings.rfind('/')));
  wchar_t brief[MAX_PATH];
  const DWORD got = GetShortPathNameW(lists.c_str(), brief, MAX_PATH);
  const std::wstring dir = got && got < MAX_PATH ? brief : lists;
  std::wstring line = L"\"" + W(exe) + L"\" -f torrc --GeoIPFile \"" + dir + L"/geoip\" --GeoIPv6File \"" + dir + L"/geoip6\" --__OwningControllerProcess " + std::to_wstring(GetCurrentProcessId());
  STARTUPINFOW si = {sizeof si};
  PROCESS_INFORMATION pi = {};
  if (!CreateProcessW(W(exe).c_str(), line.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, folder.c_str(), &si, &pi)) { ended(); return; }
  CloseHandle(pi.hThread);
  HANDLE wait = nullptr;
  DuplicateHandle(GetCurrentProcess(), pi.hProcess, GetCurrentProcess(), &wait, SYNCHRONIZE, FALSE, 0);
  { std::lock_guard<std::mutex> l(tor_mu); tor = pi.hProcess; }
  std::thread([wait, ended, mine = pi.hProcess] {
    WaitForSingleObject(wait, INFINITE);
    CloseHandle(wait);
    { std::lock_guard<std::mutex> l(tor_mu); if (tor != mine) return; CloseHandle(tor); tor = nullptr; }
    ended();
  }).detach();
}
void StopTor() {
  std::lock_guard<std::mutex> l(tor_mu);
  if (!tor) return;
  TerminateProcess(tor, 0);
  WaitForSingleObject(tor, 3000);  // it holds its folder until it is gone
  CloseHandle(tor);
  tor = nullptr;
}
void OpenSystemPage(const std::string& name) {
  if (name == "wifi") ShellExecuteW(nullptr, L"open", L"ms-settings:network-wifi", nullptr, nullptr, SW_SHOWNORMAL);
}
int64_t Protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap) {
  DATA_BLOB i{static_cast<DWORD>(n), const_cast<BYTE*>(in)}, o{};
  BOOL ok = seal ? CryptProtectData(&i, L"Lume", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o)
                 : CryptUnprotectData(&i, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o);
  if (!ok) return -1;
  int64_t r = o.cbData <= cap ? static_cast<int64_t>(o.cbData) : -1;
  if (r >= 0) memcpy(out, o.pbData, o.cbData);
  LocalFree(o.pbData);
  return r;
}
void StepBack() { SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_LOWEST); }
// Asks whichever antivirus the computer has, through the door Windows keeps for that.
static std::string Virus(const std::wstring& path) {
  static const HMODULE lib = LoadLibraryExW(L"amsi.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  if (!lib) return "none";
  static const auto start = reinterpret_cast<decltype(&AmsiInitialize)>(GetProcAddress(lib, "AmsiInitialize"));
  static const auto look = reinterpret_cast<decltype(&AmsiScanBuffer)>(GetProcAddress(lib, "AmsiScanBuffer"));
  static HAMSICONTEXT with = [] {
    HAMSICONTEXT c = nullptr;
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    return start && SUCCEEDED(start(L"Lume", &c)) ? c : nullptr;
  }();
  if (!with || !look) return "none";
  HANDLE f = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (f == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_VIRUS_INFECTED || GetLastError() == ERROR_VIRUS_DELETED ? "bad" : "none";
  std::string say = "none";
  LARGE_INTEGER size = {};
  // Larger files are left to its own watch over the disk, which sees every file as it is written.
  if (GetFileSizeEx(f, &size) && size.QuadPart > 0 && size.QuadPart <= 64 << 20) {
    std::string data(static_cast<size_t>(size.QuadPart), 0);
    DWORD got = 0;
    AMSI_RESULT r = AMSI_RESULT_CLEAN;
    if (ReadFile(f, &data[0], static_cast<DWORD>(data.size()), &got, nullptr)) {
      if (SUCCEEDED(look(with, data.data(), got, path.c_str(), nullptr, &r))) say = AmsiResultIsMalware(r) ? "bad" : "clean";
    } else if (GetLastError() == ERROR_VIRUS_INFECTED || GetLastError() == ERROR_VIRUS_DELETED) say = "bad";
  }
  CloseHandle(f);
  return say;
}
static std::string Signature(const std::wstring& path) {
  WINTRUST_FILE_INFO file = {sizeof file};
  file.pcwszFilePath = path.c_str();
  WINTRUST_DATA d = {sizeof d};
  d.dwUIChoice = WTD_UI_NONE;
  d.fdwRevocationChecks = WTD_REVOKE_NONE;
  d.dwUnionChoice = WTD_CHOICE_FILE;
  d.pFile = &file;
  d.dwStateAction = WTD_STATEACTION_VERIFY;
  d.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;  // nobody outside hears about the file
  GUID how = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  const LONG r = WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &how, &d);
  std::string say = "sign=none";
  if (r == ERROR_SUCCESS) {
    say = "sign=ok";
    auto* p = WTHelperProvDataFromStateData(d.hWVTStateData);
    auto* s = p ? WTHelperGetProvSignerFromChain(p, 0, FALSE, 0) : nullptr;
    auto* c = s ? WTHelperGetProvCertFromChain(s, 0) : nullptr;
    wchar_t name[200] = L"";
    if (c && CertGetNameStringW(c->pCert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, name, 200) > 1) say += "\nby=" + U(name);
  } else if (r == TRUST_E_BAD_DIGEST) say = "sign=altered";
  else if (r == TRUST_E_EXPLICIT_DISTRUST || r == CERT_E_REVOKED) say = "sign=refused";
  d.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &how, &d);
  return say;
}
std::string Opinion(const std::string& path) {
  const std::wstring w = W(NativePath(path));
  return "virus=" + Virus(w) + "\n" + Signature(w);
}
CEF_BOOTSTRAP_EXPORT int RunWinMain(HINSTANCE instance, LPTSTR, int, void* sandbox, cef_version_info_t*) {
  return LumeRun(CefMainArgs(instance), sandbox);
}
