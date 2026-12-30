// Checks the Windows vault end to end: what goes in comes out, and nothing else gets in or out.
// Windows Hello needs a person, so on a PC that has it this asks for it.
#include <windows.h>
#include <dpapi.h>
#include <cstdio>
#include <fstream>
#include <iterator>
#include "platform.h"
#include "vault.h"
using std::string;
// The two things the vault borrows from platform_win.cc, which needs all of Chromium to link.
std::filesystem::path FsPath(const string& s) { return std::filesystem::path(s); }
int64_t Protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap) {
  DATA_BLOB i{static_cast<DWORD>(n), const_cast<BYTE*>(in)}, o{};
  if (!(seal ? CryptProtectData(&i, L"Lume", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o)
             : CryptUnprotectData(&i, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o))) return -1;
  int64_t r = o.cbData <= cap ? static_cast<int64_t>(o.cbData) : -1;
  if (r >= 0) memcpy(out, o.pbData, o.cbData);
  LocalFree(o.pbData);
  return r;
}
static int bad = 0;
static void Check(const char* what, bool ok, const string& more = "") {
  printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, ok ? "" : more.c_str());
  fflush(stdout);
  bad += !ok;
}
static string Get(const string& p) { std::ifstream f(p, std::ios::binary); return {std::istreambuf_iterator<char>(f), {}}; }
static void Set(const string& p, const string& s) { std::ofstream(p, std::ios::binary | std::ios::trunc) << s; }
int main(int n, char** args) {
  if (n < 2) return 2;
  const string path = args[1], secret = "[{\"key\":\"name.first\",\"values\":[\"Quillfeather\"]}]";
  VaultErase(path);
  VaultAnswer a = VaultPeek(path);
  Check("nothing there yet", a.status == "none", a.status);
  printf("      this PC offers: %s\n", a.lock.c_str());
  a = VaultMake(path, secret);
  Check("set up", a.status == "ok" && a.code.size() == 39, a.status + " " + a.code);
  printf("      guarded by: %s\n", a.lock.c_str());
  const string code = a.code;
  Check("not set up twice", VaultMake(path, "x").status != "ok");
  Check("the file shows nothing", Get(path).find("Quillfeather") == string::npos && Get(path).find(code) == string::npos);
  const string first = Get(path), more = "[{\"key\":\"name.first\",\"values\":[\"Quillfeather\",\"Other\"]}]";
  Check("save", VaultSave(path, more).status == "ok");
  const string second = Get(path);
  VaultLock();
  Check("a locked vault does not save", VaultSave(path, "gone").status != "ok" && Get(path) == second);
  a = VaultOpen(path, "");
  Check("open on this PC", a.status == "ok" && a.text == more, a.status);
  VaultLock();
  Check("wrong recovery code", VaultOpen(path, "0000-0000-0000-0000-0000-0000-0000-0000").status == "no");
  Check("take in while locked", VaultDrop(path, "first thing").status == "ok" && VaultDrop(path, "second thing").status == "ok");
  Check("the inbox shows nothing", Get(path + ".in").find("thing") == string::npos);
  a = VaultOpen(path, "");
  Check("the inbox comes out", a.dropped.size() == 2 && a.dropped[1] == "second thing", std::to_string(a.dropped.size()));
  Check("the inbox empties on save", VaultSave(path, more).status == "ok" && Get(path + ".in").empty());
  VaultLock();
  string typed = code;
  for (char& c : typed) c = c == '-' ? ' ' : c == '0' ? 'o' : static_cast<char>(tolower(c));
  a = VaultOpen(path, typed);
  Check("open with the recovery code, typed loosely", a.status == "ok" && a.text == more, a.status);
  VaultLock();
  Check("and on this PC again after that", VaultOpen(path, "").text == more);
  a = VaultNewCode(path);
  const string next = a.code;
  VaultLock();
  Check("a new code replaces the old one", a.status == "ok" && next != code && VaultOpen(path, code).status == "no" && VaultOpen(path, next).status == "ok", a.status);
  VaultLock();
  const string whole = Get(path);
  int opened = 0;
  // Every part of the file is covered, so a change anywhere must keep it shut.
  for (size_t i = 0; i < whole.size(); i += 1 + whole.size() / 240) {
    string s = whole;
    s[i] ^= 1;
    Set(path, s);
    VaultAnswer x = VaultOpen(path, "");
    if (x.status == "ok" || !x.text.empty()) { opened++; printf("      byte %zu of %zu\n", i, whole.size()); }
    VaultLock();
  }
  Check("a changed file does not open", opened == 0, std::to_string(opened));
  Set(path, whole.substr(0, whole.size() - 40));
  Check("a cut file does not open", VaultOpen(path, "").status == "broken");
  Set(path, whole);
  Check("the untouched file still does", VaultOpen(path, "").text == more);
  Check("erase", VaultErase(path).status == "ok" && VaultPeek(path).status == "none");
  Check("closed after erasing", VaultSave(path, more).status != "ok");
  printf(bad ? "%d failed\n" : "all passed\n", bad);
  return bad ? 1 : 0;
}
