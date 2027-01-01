// What Windows knows about a file: its antivirus, and who signed it.
#include <windows.h>
#include <amsi.h>
#include <softpub.h>
#include <wintrust.h>
#include <cstdio>
#include "platform.h"
static std::string U(const wchar_t* w) {
  char b[800] = "";
  WideCharToMultiByte(CP_UTF8, 0, w, -1, b, sizeof b, nullptr, nullptr);
  return b;
}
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
  if (!with || !look) return "none (no way to ask)";
  HANDLE f = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (f == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_VIRUS_INFECTED || GetLastError() == ERROR_VIRUS_DELETED ? "bad" : "none (closed file, " + std::to_string(GetLastError()) + ")";
  std::string say = "none (too large)";
  LARGE_INTEGER size = {};
  // Larger files are left to its own watch over the disk, which sees every file as it is written.
  if (GetFileSizeEx(f, &size) && size.QuadPart > 0 && size.QuadPart <= 64 << 20) {
    std::string data(static_cast<size_t>(size.QuadPart), 0);
    DWORD got = 0;
    AMSI_RESULT r = AMSI_RESULT_CLEAN;
    if (ReadFile(f, &data[0], static_cast<DWORD>(data.size()), &got, nullptr)) {
      const HRESULT hr = look(with, data.data(), got, path.c_str(), nullptr, &r);
      if (SUCCEEDED(hr)) say = AmsiResultIsMalware(r) ? "bad" : "clean";
      else { char b[40]; snprintf(b, sizeof b, "none (no answer, %08lx)", static_cast<unsigned long>(hr)); say = b; }
    } else say = GetLastError() == ERROR_VIRUS_INFECTED || GetLastError() == ERROR_VIRUS_DELETED ? "bad" : "none (unreadable)";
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
  const std::wstring w = FsPath(path).make_preferred().wstring();
  return "virus=" + Virus(w) + "\n" + Signature(w);
}
