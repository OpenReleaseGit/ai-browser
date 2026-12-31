// Linux is for developing Glasstide, not for shipping it. There is no key store to rely on, so the file is
// only kept from other users, and the page that shows it says so. LUME_TEST_HELLO=yes or no plays the
// part of Windows Hello.
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iterator>
#include "vault.h"
namespace {
const char kMark[] = "LUME-PLAIN-1", kCode[] = "TEST-CODE";
bool open_now = false;
std::string Hello() { auto v = getenv("LUME_TEST_HELLO"); return v ? v : ""; }
std::string Lock() { return Hello().empty() ? "plain" : "hello plain"; }
std::string Load(const std::string& path) {
  std::ifstream f(path, std::ios::binary);
  return {std::istreambuf_iterator<char>(f), {}};
}
bool Store(const std::string& path, const std::string& s, int how) {
  std::string to = how == O_TRUNC ? path + ".new" : path;
  int fd = open(to.c_str(), O_WRONLY | O_CREAT | how, 0600);
  if (fd < 0) return false;
  bool ok = write(fd, s.data(), s.size()) == static_cast<ssize_t>(s.size());
  close(fd);
  return ok && (how != O_TRUNC || rename(to.c_str(), path.c_str()) == 0);
}
}  // namespace
VaultAnswer VaultPeek(const std::string& path) { return {access(path.c_str(), F_OK) ? "none" : "ok", Lock()}; }
VaultAnswer VaultMake(const std::string& path, const std::string& text) {
  if (!access(path.c_str(), F_OK)) return {};
  if (Hello() == "no") return {"no"};
  open_now = Store(path, JoinParts({kMark, text}), O_TRUNC);
  return {open_now ? "ok" : "failed", Lock(), text, kCode};
}
VaultAnswer VaultOpen(const std::string& path, const std::string& code) {
  std::string raw = Load(path);
  if (raw.empty()) return {"none"};
  if (code.empty() ? Hello() == "no" : code != kCode) return {"no"};
  Parts p;
  size_t at = 0;
  if (!SplitParts(raw, at, p) || p.size() != 2 || p[0] != kMark) return {"broken"};
  open_now = true;
  VaultAnswer a{"ok", Lock(), p[1]};
  std::string in = Load(path + ".in");
  for (at = 0; SplitParts(in, at, p) && p.size() == 1;) a.dropped.push_back(p[0]);
  return a;
}
VaultAnswer VaultSave(const std::string& path, const std::string& text) {
  if (!open_now || !Store(path, JoinParts({kMark, text}), O_TRUNC)) return {};
  unlink((path + ".in").c_str());
  return {"ok", Lock()};
}
VaultAnswer VaultDrop(const std::string& path, const std::string& text) {
  if (access(path.c_str(), F_OK)) return {"none"};
  return {Store(path + ".in", JoinParts({text}), O_APPEND) ? "ok" : "failed"};
}
VaultAnswer VaultNewCode(const std::string&) { return {open_now ? "ok" : "failed", Lock(), "", kCode}; }
VaultAnswer VaultErase(const std::string& path) {
  open_now = false;
  unlink((path + ".in").c_str());
  return {unlink(path.c_str()) ? "failed" : "ok", Lock()};
}
void VaultLock() { open_now = false; }
