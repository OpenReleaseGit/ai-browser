// The few things that differ per operating system.
#pragma once
#include <filesystem>
#include <functional>
#include <string>
#include <vector>
#include "bridge.h"
class CefMainArgs;
extern const char kPlatform[];
std::string ExeDir();
std::string DataDir();
std::string DownloadsDir();
// The path as the system itself writes it. The engine gives up on a download under any other spelling.
std::string NativePath(std::string path);
std::filesystem::path FsPath(const std::string& utf8);
void* CoreSymbol(const char* name);
bool NoSandboxWanted(bool asked);
void Speak(const std::string& text, int rate, int volume);  // rate -10..10, volume 0..100
void Hush();
bool HoldFile(const std::string& path);    // takes a lock file until this process ends; false if another has it
bool FileIsHeld(const std::string& path);  // whether some process has it now
void LaunchSelf(const std::vector<std::string>& args);
void MarkRunning();  // lets the installer see that a copy is open
void RunInstaller(const std::string& path, bool reopen);
// One Tor process at a time. It also ends when this process does. `ended` comes from another thread.
// It runs in the folder of `settings`, and finds its country lists beside `exe`.
void RunTor(const std::string& exe, const std::string& settings, std::function<void()> ended);
void StopTor();
// Runs a program without a window and passes on each line it writes, then its exit code, both from another thread. Its own
// children end with it, and all of them end with this process. The first argument is the program's full path.
void RunHelper(const std::string& id, const std::vector<std::string>& args, std::function<void(const std::string&)> line, std::function<void(int)> ended);
void StopHelper(const std::string& id);  // "" stops them all
void OpenSystemPage(const std::string& name);  // "wifi": where the computer hides its hardware address
// Chrome's folder with all its profiles, or "" without one.
std::string ChromeDir();
// Copies a file that another program may have open. False if it cannot be read.
bool CopyOpenFile(const std::string& from, const std::string& to);
// Whether links from other programs open here: "yes", "no", "missing" when the system does not know Lume, or
// "" where it cannot be told. Only the person can change it, on the system's own page.
std::string IsStandardBrowser();
void ChooseStandardBrowser();
// Asks for a folder and calls `done` from another thread. False where there is no such dialog.
bool PickFolder(void* owner, const std::string& title, const std::string& start, std::function<void(const std::string&)> done);
void CopyText(const std::string& text);
void CopySecret(const std::string& text);  // stays out of the clipboard history and the cloud
void WipeSecret();                         // unless something else was copied since
void OpenInFiles(const std::string& path);
void StepBack();  // this thread's work can wait for everyone else's
// What the system knows about a file, in lines: "virus=" clean, bad or none (no antivirus answered), "sign=" ok, none,
// altered (changed after it was signed) or refused, and "by=" the name on a good signature. May take a while.
std::string Opinion(const std::string& path);
int64_t Protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap);
