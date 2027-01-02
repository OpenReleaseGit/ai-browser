#include <X11/Xlib.h>
#include <dlfcn.h>
#include <fcntl.h>
#include <signal.h>
#include <spawn.h>
#include <sys/file.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <mutex>
#include <thread>
#include "include/cef_app.h"
#include "platform.h"
extern char** environ;
int LumeRun(const CefMainArgs& args, void* sandbox);
const char kPlatform[] = "linux";
static std::string Env(const char* k, const std::string& d = "") { auto v = getenv(k); return v ? v : d; }
std::string ExeDir() {
  char b[4096];
  ssize_t n = readlink("/proc/self/exe", b, sizeof b);
  std::string s(b, n > 0 ? n : 0);
  return s.substr(0, s.rfind('/'));
}
std::string DataDir() {
  static const std::string dir = [] {
    std::string base = Env("XDG_CONFIG_HOME", Env("HOME") + "/.config"), now = base + "/lume", old = base + "/glasstide";
    std::error_code e;  // earlier builds were called Glasstide
    if (!std::filesystem::exists(now, e) && std::filesystem::exists(old, e)) { std::filesystem::rename(old, now, e); if (e) return old; }
    return now;
  }();
  return dir;
}
std::string NativePath(std::string path) { return path; }
std::string DownloadsDir() { return Env("HOME") + "/Downloads"; }
std::filesystem::path FsPath(const std::string& s) { return s; }
void* CoreSymbol(const char* name) {
  static void* lib = dlopen((ExeDir() + "/liblume_core.so").c_str(), RTLD_NOW);
  if (!lib) { fprintf(stderr, "%s\n", dlerror()); return nullptr; }
  return dlsym(lib, name);
}
bool NoSandboxWanted(bool asked) { return asked; }
static std::mutex mu;
static pid_t talking = 0;
void Hush() {
  std::lock_guard<std::mutex> l(mu);
  if (talking > 0) kill(talking, SIGTERM);
}
static pid_t Start(std::initializer_list<std::string> a, const std::string& folder = "") {
  std::vector<char*> v;
  for (auto& s : a) v.push_back(const_cast<char*>(s.c_str()));
  v.push_back(nullptr);
  pid_t p = 0;
  posix_spawn_file_actions_t act;
  posix_spawn_file_actions_init(&act);
  if (!folder.empty()) posix_spawn_file_actions_addchdir_np(&act, folder.c_str());
  const bool ok = posix_spawnp(&p, v[0], &act, nullptr, v.data(), environ) == 0;
  posix_spawn_file_actions_destroy(&act);
  return ok ? p : 0;
}
void Speak(const std::string& text, int rate, int volume) {
  Hush();
  std::thread([=] {
    pid_t p = Start({"espeak-ng", "-s", std::to_string(170 + rate * 12), "-a", std::to_string(volume), "--", text});
    if (!p) return;
    { std::lock_guard<std::mutex> l(mu); talking = p; }
    waitpid(p, nullptr, 0);
    std::lock_guard<std::mutex> l(mu);
    if (talking == p) talking = 0;
  }).detach();
}
std::string ChromeDir() {
  const std::string dir = Env("LUME_CHROME_DIR", Env("XDG_CONFIG_HOME", Env("HOME") + "/.config") + "/google-chrome");
  return access((dir + "/Local State").c_str(), R_OK) ? "" : dir;
}
bool CopyOpenFile(const std::string& from, const std::string& to) {
  std::error_code e;
  return std::filesystem::copy_file(from, to, std::filesystem::copy_options::overwrite_existing, e);
}
std::string IsStandardBrowser() { return Env("LUME_TEST_DEFAULT"); }
void ChooseStandardBrowser() {}
void CopyText(const std::string& text) {
  if (FILE* f = popen("xclip -selection clipboard 2>/dev/null", "w")) { fwrite(text.data(), 1, text.size(), f); pclose(f); }
}
static std::string secret;
void CopySecret(const std::string& text) { CopyText(secret = text); }
void WipeSecret() {
  std::string now;
  if (FILE* f = popen("xclip -selection clipboard -o 2>/dev/null", "r")) {
    char b[600];
    now.assign(b, fread(b, 1, sizeof b, f));
    pclose(f);
  }
  if (!secret.empty() && now == secret) CopyText("");
  secret.clear();
}
void OpenInFiles(const std::string& path) {
  auto dir = std::filesystem::path(path).parent_path().string();
  std::thread([dir] { if (pid_t p = Start({"xdg-open", dir})) waitpid(p, nullptr, 0); }).detach();
}
static pid_t tor = 0;
void RunTor(const std::string& exe, const std::string& settings, std::function<void()> ended) {
  StopTor();
  const std::string dir = exe.substr(0, exe.rfind('/'));
  std::lock_guard<std::mutex> l(mu);
  pid_t p = tor = Start({exe, "-f", "torrc", "--GeoIPFile", dir + "/geoip", "--GeoIPv6File", dir + "/geoip6", "--__OwningControllerProcess", std::to_string(getpid())}, settings.substr(0, settings.rfind('/')));
  std::thread([=] {
    if (p) waitpid(p, nullptr, 0);
    { std::lock_guard<std::mutex> l(mu); if (tor != p) return; tor = 0; }
    ended();
  }).detach();
}
void StopTor() {
  std::lock_guard<std::mutex> l(mu);
  if (tor > 0) { kill(tor, SIGTERM); for (int i = 0; i < 150 && kill(tor, 0) == 0; i++) usleep(20000); }  // it holds its folder until it is gone
  tor = 0;
}
static std::map<std::string, pid_t> helpers;  // each leads a process group of its own
void RunHelper(const std::string& id, const std::vector<std::string>& args, std::function<void(const std::string&)> line, std::function<void(int)> ended) {
  StopHelper(id);
  chmod(args[0].c_str(), 0700);  // a fetched program arrives as a plain file
  int out[2];
  if (pipe2(out, O_CLOEXEC)) { ended(-1); return; }
  std::vector<char*> v;
  for (auto& s : args) v.push_back(const_cast<char*>(s.c_str()));
  v.push_back(nullptr);
  posix_spawn_file_actions_t act;
  posix_spawn_file_actions_init(&act);
  posix_spawn_file_actions_addopen(&act, 0, "/dev/null", O_RDONLY, 0);
  posix_spawn_file_actions_adddup2(&act, out[1], 1);
  posix_spawn_file_actions_adddup2(&act, out[1], 2);
  posix_spawnattr_t how;
  posix_spawnattr_init(&how);
  posix_spawnattr_setflags(&how, POSIX_SPAWN_SETPGROUP);
  pid_t p = 0;
  const bool ok = posix_spawn(&p, v[0], &act, &how, v.data(), environ) == 0;
  posix_spawn_file_actions_destroy(&act);
  posix_spawnattr_destroy(&how);
  close(out[1]);
  if (!ok) { close(out[0]); ended(-1); return; }
  { std::lock_guard<std::mutex> l(mu); helpers[id] = p; }
  std::thread([=, from = out[0]] {
    std::string text;
    char part[4096];
    for (ssize_t n; (n = read(from, part, sizeof part)) > 0;) {
      text.append(part, static_cast<size_t>(n));
      for (size_t end; (end = text.find('\n')) != std::string::npos; text.erase(0, end + 1)) line(text.substr(0, end));
    }
    if (!text.empty()) line(text);
    close(from);
    int code = 0;
    waitpid(p, &code, 0);
    { std::lock_guard<std::mutex> l(mu); auto it = helpers.find(id); if (it != helpers.end() && it->second == p) helpers.erase(it); }
    ended(WIFEXITED(code) ? WEXITSTATUS(code) : -1);
  }).detach();
}
void StopHelper(const std::string& id) {
  std::lock_guard<std::mutex> l(mu);
  for (auto& [name, p] : helpers) if (id.empty() || name == id) kill(-p, SIGKILL);
}
bool PickFolder(void*, const std::string&, const std::string&, std::function<void(const std::string&)>) { return false; }
void OpenSystemPage(const std::string&) {}
// No key store is guaranteed on Linux: the core keeps the file readable by its owner only.
int64_t Protect(int32_t, const uint8_t* in, size_t n, uint8_t* out, size_t cap) {
  if (n > cap) return -1;
  memcpy(out, in, n);
  return static_cast<int64_t>(n);
}
int main(int argc, char** argv) {
  XSetErrorHandler([](Display*, XErrorEvent*) { return 0; });
  XSetIOErrorHandler([](Display*) { return 0; });
  return LumeRun(CefMainArgs(argc, argv), nullptr);
}
void MarkRunning() {}
bool HoldFile(const std::string& path) {
  int fd = open(path.c_str(), O_RDWR | O_CREAT | O_CLOEXEC, 0600);
  if (fd < 0) return false;
  if (flock(fd, LOCK_EX | LOCK_NB) == 0) return true;  // kept open on purpose
  close(fd);
  return false;
}
bool FileIsHeld(const std::string& path) {
  int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd < 0) return false;
  bool held = flock(fd, LOCK_SH | LOCK_NB) != 0;
  close(fd);
  return held;
}
void LaunchSelf(const std::vector<std::string>& args) {
  char exe[4096];
  ssize_t n = readlink("/proc/self/exe", exe, sizeof exe - 1);
  if (n <= 0) return;
  exe[n] = 0;
  std::vector<char*> v = {exe};
  for (auto& s : args) v.push_back(const_cast<char*>(s.c_str()));
  v.push_back(nullptr);
  pid_t p = 0;
  if (posix_spawn(&p, exe, nullptr, nullptr, v.data(), environ) == 0) std::thread([p] { waitpid(p, nullptr, 0); }).detach();
}
void RunInstaller(const std::string& path, bool reopen) { fprintf(stderr, "installer: %s reopen=%d\n", path.c_str(), reopen); }
void StepBack() { setpriority(PRIO_PROCESS, static_cast<id_t>(gettid()), 15); }
std::string Opinion(const std::string&) { return ""; }  // there is nobody to ask
