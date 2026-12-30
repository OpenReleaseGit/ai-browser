// The few things that differ per operating system.
#pragma once
#include <filesystem>
#include <string>
#include <vector>
#include "bridge.h"
class CefMainArgs;
extern const char kPlatform[];
std::string ExeDir();
std::string DataDir();
std::string DownloadsDir();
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
void CopyText(const std::string& text);
void OpenInFiles(const std::string& path);
int64_t Protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap);
