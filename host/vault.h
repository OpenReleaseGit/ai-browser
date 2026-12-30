// The person's own details, kept as one encrypted file. The operating system does the cryptography;
// the keys stay on this side and never reach the core, the pages or the assistant.
// Everything here runs on one thread of its own, because Windows Hello waits for the person.
#pragma once
#include <string>
#include <vector>
struct VaultAnswer {
  // ok, none (no file yet), no (the person said no), lost (this PC cannot open it, a recovery code can),
  // broken (changed by something else), failed
  std::string status = "failed";
  std::string lock;  // what guards it: any of "hello", "chip" and "user", or "plain"
  std::string text;
  std::string code;                  // a new recovery code, shown once
  std::vector<std::string> dropped;  // what was learned while it was locked
};
VaultAnswer VaultPeek(const std::string& path);
VaultAnswer VaultMake(const std::string& path, const std::string& text);
VaultAnswer VaultOpen(const std::string& path, const std::string& code);
VaultAnswer VaultSave(const std::string& path, const std::string& text);
VaultAnswer VaultDrop(const std::string& path, const std::string& text);
VaultAnswer VaultNewCode(const std::string& path);
VaultAnswer VaultErase(const std::string& path);
void VaultLock();

// Lists of byte strings on disk: u32 count, then (u32 length, bytes) for each, little endian.
using Parts = std::vector<std::string>;
inline std::string JoinParts(const Parts& p) {
  std::string out;
  auto u32 = [&](size_t n) { for (int i = 0; i < 4; i++) out.push_back(static_cast<char>(n >> (8 * i))); };
  u32(p.size());
  for (auto& s : p) { u32(s.size()); out += s; }
  return out;
}
// Reads one list from `at` on. False when the bytes do not add up.
inline bool SplitParts(const std::string& in, size_t& at, Parts& out) {
  auto u32 = [&](size_t& v) {
    if (in.size() - at < 4) return false;
    v = 0;
    for (int i = 0; i < 4; i++) v |= static_cast<size_t>(static_cast<unsigned char>(in[at + i])) << (8 * i);
    at += 4;
    return true;
  };
  size_t n, len;
  out.clear();
  if (at > in.size() || !u32(n) || n > 64) return false;
  for (size_t i = 0; i < n; i++) {
    if (!u32(len) || len > in.size() - at) return false;
    out.push_back(in.substr(at, len));
    at += len;
  }
  return true;
}
