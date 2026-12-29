// Built as kinglet.dll. CEF's signed-off bootstrap.exe (shipped as kinglet.exe) loads it and sets up
// Chromium's sandbox before any of this runs.
#include <windows.h>
#include <dpapi.h>
#include <knownfolders.h>
#include <sapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <mutex>
#include <string>
#include "include/cef_app.h"
#include "include/cef_sandbox_win.h"
#include "platform.h"
int KingletRun(const CefMainArgs& args, void* sandbox);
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
std::string DataDir() { return Known(FOLDERID_LocalAppData).replace(0, 0, "") + "/Kinglet"; }
std::string DownloadsDir() { return Known(FOLDERID_Downloads); }
std::filesystem::path FsPath(const std::string& s) { return W(s); }
void* CoreSymbol(const char* name) {
  static HMODULE lib = LoadLibraryW(W(ExeDir() + "/kinglet_core.dll").c_str());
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
int64_t Protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap) {
  DATA_BLOB i{static_cast<DWORD>(n), const_cast<BYTE*>(in)}, o{};
  BOOL ok = seal ? CryptProtectData(&i, L"Kinglet", nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o)
                 : CryptUnprotectData(&i, nullptr, nullptr, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &o);
  if (!ok) return -1;
  int64_t r = o.cbData <= cap ? static_cast<int64_t>(o.cbData) : -1;
  if (r >= 0) memcpy(out, o.pbData, o.cbData);
  LocalFree(o.pbData);
  return r;
}
CEF_BOOTSTRAP_EXPORT int RunWinMain(HINSTANCE instance, LPTSTR, int, void* sandbox, cef_version_info_t*) {
  return KingletRun(CefMainArgs(instance), sandbox);
}
