// Linked into the Blood core library. Forwards the core's calls to the host's function table.
#include "bridge.h"
#include <string.h>
static const kh_api* api;
void kb_bind(uint64_t a) { api = (const kh_api*)(uintptr_t)a; }
// The message the last wait on this thread returned.
static _Thread_local const uint8_t* held;
int64_t kb_wait_event(int64_t ms) { return api->next_event(ms, &held); }
int64_t kb_wait_request(int64_t ms) { return api->next_request(ms, &held); }
void kb_take(uint8_t* out, size_t n) { memcpy(out, held, n); }
void kb_send(const uint8_t* m, size_t n) { api->send(m, n); }
void kb_verdict(uint64_t id, int32_t code, const uint8_t* t, size_t n) { api->verdict(id, code, t, n); }
int64_t kb_protect(int32_t seal, const uint8_t* in, size_t n, uint8_t* out, size_t cap) {
  return api->protect(seal, in, n, out, cap);
}
int64_t kb_wait_file(int64_t ms) { return api->next_file(ms, &held); }
int64_t kb_opinion(const uint8_t* path, size_t n, uint8_t* out, size_t cap) { return api->opinion(path, n, out, cap); }
