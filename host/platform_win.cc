// Built as lume.dll. CEF's signed-off bootstrap.exe (shipped as lume.exe) loads it and sets up
// Chromium's sandbox before any of this runs.
#include <windows.h>
#include <dpapi.h>
#include <knownfolders.h>
#include <sapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <map>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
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
static DWORD secret_at = 0;
static void Copy(const std::string& text, bool secret) {
  if (!OpenClipboard(nullptr)) return;
  EmptyClipboard();
  auto put = [](UINT kind, const void* p, size_t n) {
    HGLOBAL h = GlobalAlloc(GMEM_MOVEABLE, n);
    if (!h) return;
    memcpy(GlobalLock(h), p, n);
    GlobalUnlock(h);
    if (!SetClipboardData(kind, h)) GlobalFree(h);
  };
  std::wstring w = W(text);
  put(CF_UNICODETEXT, w.c_str(), (w.size() + 1) * sizeof(wchar_t));
  if (secret) {
    // What Windows looks at before it keeps a copy or sends it to other devices.
    const DWORD no = 0;
    for (auto name : {L"ExcludeClipboardContentFromMonitorProcessing", L"CanIncludeInClipboardHistory", L"CanUploadToCloudClipboard"}) put(RegisterClipboardFormatW(name), &no, sizeof no);
  }
  CloseClipboard();
  secret_at = secret ? GetClipboardSequenceNumber() : 0;
}
void CopyText(const std::string& text) { Copy(text, false); }
void CopySecret(const std::string& text) { Copy(text, true); }
void WipeSecret() {
  if (!secret_at || GetClipboardSequenceNumber() != secret_at || !OpenClipboard(nullptr)) return;
  EmptyClipboard();
  CloseClipboard();
  secret_at = 0;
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
static std::mutex helper_mu;
static std::map<std::string, HANDLE> helpers;  // a job for each, which ends everything in it once its handle closes
// One argument the way Windows programs split their command line.
static std::wstring Quoted(const std::wstring& s) {
  std::wstring out = L"\"";
  size_t slashes = 0;
  for (wchar_t c : s) {
    if (c == L'\\') { slashes++; continue; }
    out.append(c == L'"' ? slashes * 2 + 1 : slashes, L'\\');
    slashes = 0;
    out += c;
  }
  out.append(slashes * 2, L'\\');
  return out + L"\"";
}
void RunHelper(const std::string& id, const std::vector<std::string>& args, std::function<void(const std::string&)> line, std::function<void(int)> ended) {
  StopHelper(id);
  const std::wstring exe = W(NativePath(args[0]));
  std::wstring words = Quoted(exe);
  for (size_t i = 1; i < args.size(); i++) words += L" " + Quoted(W(args[i]));
  SECURITY_ATTRIBUTES open = {sizeof open, nullptr, TRUE};
  HANDLE read = nullptr, write = nullptr, job = CreateJobObjectW(nullptr, nullptr);
  HANDLE none = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &open, OPEN_EXISTING, 0, nullptr);
  CreatePipe(&read, &write, &open, 0);
  SetHandleInformation(read, HANDLE_FLAG_INHERIT, 0);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION rules = {};
  rules.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  SetInformationJobObject(job, JobObjectExtendedLimitInformation, &rules, sizeof rules);
  // It inherits these two and nothing else the browser has open.
  SIZE_T size = 0;
  InitializeProcThreadAttributeList(nullptr, 1, 0, &size);
  std::vector<char> room(size);
  STARTUPINFOEXW si = {};
  si.StartupInfo.cb = sizeof si;
  si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
  si.StartupInfo.hStdInput = none;
  si.StartupInfo.hStdOutput = si.StartupInfo.hStdError = write;
  si.lpAttributeList = reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(room.data());
  HANDLE both[] = {none, write};
  InitializeProcThreadAttributeList(si.lpAttributeList, 1, 0, &size);
  UpdateProcThreadAttribute(si.lpAttributeList, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST, both, sizeof both, nullptr, nullptr);
  PROCESS_INFORMATION pi = {};
  const bool ok = CreateProcessW(exe.c_str(), words.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW | CREATE_SUSPENDED | EXTENDED_STARTUPINFO_PRESENT,
                                 nullptr, nullptr, &si.StartupInfo, &pi);
  DeleteProcThreadAttributeList(si.lpAttributeList);
  CloseHandle(write);
  CloseHandle(none);
  if (!ok) { CloseHandle(read); CloseHandle(job); ended(-1); return; }
  AssignProcessToJobObject(job, pi.hProcess);
  { std::lock_guard<std::mutex> l(helper_mu); helpers[id] = job; }
  ResumeThread(pi.hThread);
  CloseHandle(pi.hThread);
  std::thread([=, process = pi.hProcess] {
    std::string text;
    char part[4096];
    for (DWORD n = 0; ReadFile(read, part, sizeof part, &n, nullptr) && n;) {
      text.append(part, n);
      for (size_t end; (end = text.find('\n')) != std::string::npos; text.erase(0, end + 1)) line(text.substr(0, end && text[end - 1] == '\r' ? end - 1 : end));
    }
    if (!text.empty()) line(text);
    CloseHandle(read);
    WaitForSingleObject(process, INFINITE);
    DWORD code = 1;
    GetExitCodeProcess(process, &code);
    CloseHandle(process);
    {
      std::lock_guard<std::mutex> l(helper_mu);
      auto it = helpers.find(id);
      if (it != helpers.end() && it->second == job) { helpers.erase(it); CloseHandle(job); }
    }
    ended(static_cast<int>(code));
  }).detach();
}
void StopHelper(const std::string& id) {
  std::lock_guard<std::mutex> l(helper_mu);
  for (auto it = helpers.begin(); it != helpers.end();) {
    if (!id.empty() && it->first != id) { ++it; continue; }
    CloseHandle(it->second);
    it = helpers.erase(it);
  }
}
// Windows' own dialog, on a thread of its own so that the browser keeps running. Chromium's says "Upload" on its button.
bool PickFolder(void* owner, const std::string& title, const std::string& start, std::function<void(const std::string&)> done) {
  std::thread([owner = static_cast<HWND>(owner), title = W(title), start = W(start), done = std::move(done)]() mutable {
    if (FAILED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE))) return;
    for (auto& c : start) if (c == L'/') c = L'\\';  // the shell reads no other kind
    IFileOpenDialog* d = nullptr;
    if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&d)))) {
      DWORD o = 0;
      d->GetOptions(&o);
      d->SetOptions(o | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
      d->SetTitle(title.c_str());
      IShellItem* at = nullptr;
      if (!start.empty() && SUCCEEDED(SHCreateItemFromParsingName(start.c_str(), nullptr, IID_PPV_ARGS(&at)))) { d->SetFolder(at); at->Release(); }
      IShellItem* got = nullptr;
      if (SUCCEEDED(d->Show(owner)) && SUCCEEDED(d->GetResult(&got))) {
        PWSTR path = nullptr;
        if (SUCCEEDED(got->GetDisplayName(SIGDN_FILESYSPATH, &path))) { done(U(path)); CoTaskMemFree(path); }
        got->Release();
      }
      d->Release();
    }
    CoUninitialize();
  }).detach();
  return true;
}
void OpenSystemPage(const std::string& name) {
  if (name == "wifi") ShellExecuteW(nullptr, L"open", L"ms-settings:network-wifi", nullptr, nullptr, SW_SHOWNORMAL);
}
std::string ChromeDir() {
  wchar_t set[32768];  // for tests
  const DWORD n = GetEnvironmentVariableW(L"LUME_CHROME_DIR", set, 32768);
  const std::string dir = n && n < 32768 ? Slash(U(std::wstring(set, n))) : Known(FOLDERID_LocalAppData) + "/Google/Chrome/User Data";
  return GetFileAttributesW(W(dir + "/Local State").c_str()) == INVALID_FILE_ATTRIBUTES ? "" : dir;
}
bool CopyOpenFile(const std::string& from, const std::string& to) {
  HANDLE in = CreateFileW(W(from).c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
  if (in == INVALID_HANDLE_VALUE) return false;
  HANDLE out = CreateFileW(W(to).c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
  bool ok = out != INVALID_HANDLE_VALUE;
  std::vector<char> b(1 << 20);
  for (DWORD n = 0, put = 0; ok; ) {
    ok = ReadFile(in, b.data(), (DWORD)b.size(), &n, nullptr);
    if (!ok || !n) break;
    ok = WriteFile(out, b.data(), n, &put, nullptr) && put == n;
  }
  CloseHandle(in);
  if (out != INVALID_HANDLE_VALUE) CloseHandle(out);
  return ok;
}
std::string IsStandardBrowser() {
  wchar_t v[256];
  DWORD n = sizeof v;
  if (RegGetValueW(HKEY_CURRENT_USER, L"Software\\RegisteredApplications", L"Lume", RRF_RT_REG_SZ, nullptr, v, &n) != ERROR_SUCCESS) return "missing";
  const bool com = SUCCEEDED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED));
  std::string out;
  IApplicationAssociationRegistration* r = nullptr;
  if (SUCCEEDED(CoCreateInstance(CLSID_ApplicationAssociationRegistration, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&r)))) {
    out = "yes";
    for (const wchar_t* kind : {L"http", L"https"}) {
      PWSTR who = nullptr;
      if (FAILED(r->QueryCurrentDefault(kind, AT_URLPROTOCOL, AL_EFFECTIVE, &who)) || !who || wcscmp(who, L"LumeHTML")) out = "no";
      CoTaskMemFree(who);
    }
    r->Release();
  }
  if (com) CoUninitialize();
  return out;
}
void ChooseStandardBrowser() {
  // Windows 11 opens Lume's own page, Windows 10 the list of default apps.
  ShellExecuteW(nullptr, L"open", L"ms-settings:defaultapps?registeredAppUser=Lume", nullptr, nullptr, SW_SHOWNORMAL);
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
CEF_BOOTSTRAP_EXPORT int RunWinMain(HINSTANCE instance, LPTSTR, int, void* sandbox, cef_version_info_t*) {
  return LumeRun(CefMainArgs(instance), sandbox);
}
