// The whole surface between the Blood core and the Chromium host.
// Messages are lists of strings: u32 count, then (u32 length, bytes) for each, little endian.
// The first string is the message name. See docs/protocol.md.
#pragma once
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct kh_api {
  // Blocks until an engine event is ready or timeout_ms passes. Returns its size, 0 on timeout,
  // or -1 when the browser is quitting. *ptr stays valid until the next call on this thread.
  int64_t (*next_event)(int64_t timeout_ms, const uint8_t** ptr);
  // The same for network requests waiting for a verdict. Used by the filter thread only.
  int64_t (*next_request)(int64_t timeout_ms, const uint8_t** ptr);
  void (*send)(const uint8_t* msg, size_t len);
  void (*verdict)(uint64_t id, int32_t code, const uint8_t* text, size_t len);
  // OS key store (DPAPI on Windows). Returns bytes written, or -1.
  int64_t (*protect)(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap);
  // Like next_event, for files to look into. Used by the scanner's thread only.
  int64_t (*next_file)(int64_t timeout_ms, const uint8_t** ptr);
  // What the system says about a file, see Opinion in platform.h. Returns bytes written, or -1.
  int64_t (*opinion)(const uint8_t* path, size_t n, uint8_t* out, size_t cap);
} kh_api;
// The core library exports kl_bind(address of a kh_api), then kl_core(), kl_filter() and kl_scan(), which
// the host runs on a thread each until next_event, next_request and next_file return -1.
#ifdef __cplusplus
}
#endif
