#include <algorithm>
// Lume host: a thin shell around Chromium (CEF). It owns the window and the engine objects and
// turns them into messages. Every decision (what to block, what to open, what to say, what the
// assistant may do) is made by the Blood core on the other side of bridge.h.
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <fstream>
#include <functional>
#include <map>
#include <mutex>
#include <set>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include "bridge.h"
#include "include/base/cef_callback.h"
#include "include/cef_app.h"
#include "include/cef_browser.h"
#include "include/cef_client.h"
#include "include/cef_command_line.h"
#include "include/cef_image.h"
#include "include/cef_parser.h"
#include "include/cef_urlrequest.h"
#include "include/cef_version.h"
#include "include/views/cef_box_layout.h"
#include "include/views/cef_browser_view.h"
#include "include/views/cef_fill_layout.h"
#include "include/views/cef_overlay_controller.h"
#include "include/views/cef_window.h"
#include "include/wrapper/cef_closure_task.h"
#include "include/wrapper/cef_helpers.h"
#include "platform.h"
#include "vault.h"

namespace {

using std::string;
using Msg = std::vector<string>;
constexpr char kScheme[] = "glasstide";

// ---- message queues -------------------------------------------------------------------------

string Pack(const Msg& m) {
  string out;
  auto u32 = [&](size_t n) {
    uint32_t v = static_cast<uint32_t>(n);
    for (int i = 0; i < 4; i++) out.push_back(static_cast<char>(v >> (8 * i)));
  };
  u32(m.size());
  for (auto& s : m) { u32(s.size()); out += s; }
  return out;
}

Msg Unpack(const uint8_t* p, size_t n) {
  Msg m;
  size_t at = 0;
  auto u32 = [&]() -> uint32_t {
    if (n - at < 4) { at = n; return 0; }
    uint32_t v = p[at] | p[at + 1] << 8 | p[at + 2] << 16 | static_cast<uint32_t>(p[at + 3]) << 24;
    at += 4;
    return v;
  };
  uint32_t count = u32();
  for (uint32_t i = 0; i < count && at < n; i++) {
    uint32_t len = u32();
    if (len > n - at) break;
    m.emplace_back(reinterpret_cast<const char*>(p + at), len);
    at += len;
  }
  return m;
}

class Queue {
 public:
  void Push(string s) {
    { std::lock_guard<std::mutex> l(mu_); q_.push_back(std::move(s)); }
    cv_.notify_one();
  }
  void Close() {
    { std::lock_guard<std::mutex> l(mu_); closed_ = true; }
    cv_.notify_all();
  }
  int64_t Pop(int64_t ms, const uint8_t** ptr, string& held) {
    std::unique_lock<std::mutex> l(mu_);
    cv_.wait_for(l, std::chrono::milliseconds(ms), [&] { return closed_ || !q_.empty(); });
    if (q_.empty()) return closed_ ? -1 : 0;
    held = std::move(q_.front());
    q_.pop_front();
    *ptr = reinterpret_cast<const uint8_t*>(held.data());
    return static_cast<int64_t>(held.size());
  }
 private:
  std::mutex mu_;
  std::condition_variable cv_;
  std::deque<string> q_;
  bool closed_ = false;
};

Queue g_events, g_requests, g_vault, g_files;
void Emit(Msg m) { g_events.Push(Pack(m)); }
string S(int64_t v) { return std::to_string(v); }
int64_t N(const string& s) { return std::strtoll(s.c_str(), nullptr, 10); }
bool Internal(const string& url) { return url.rfind("glasstide://", 0) == 0; }

// Requests paused while the filter thread decides.
struct Held { CefRefPtr<CefRequest> request; CefRefPtr<CefCallback> callback; int tab; bool nav, masked; };
std::mutex g_held_mu;
std::map<uint64_t, Held> g_held;
uint64_t g_next_held = 1;

// ---- app state (UI thread only unless noted) ------------------------------------------------

class Client;

// The engine likes to connect to a site before a click is done, or because a page asks it to. That would
// reach sites we are about to stop, so it never does.
void NoGuessing(CefRefPtr<CefRequestContext> ctx) {
  auto v = CefValue::Create();
  v->SetInt(2);
  CefString why;
  if (!ctx->SetPreference("net.network_prediction_options", v, why)) fprintf(stderr, "lume: no guessing: %s\n", why.ToString().c_str());
}
struct Tab {
  int id = 0;
  bool sealed = false;
  int mask = 0;        // the identity it wears, 0 for none
  string first;        // where a masked tab goes once its disguise is on
  CefRefPtr<CefBrowserView> view;
  CefRefPtr<CefBrowser> browser;
  CefRefPtr<CefRegistration> cdp;
  CefRefPtr<CefBrowserView> dev;  // its developer tools, when they are docked
  CefRefPtr<CefBrowser> dev_browser;
  string dev_session;             // their line to the page, separate from the core's
  CefPoint dev_at;                // the spot to inspect once they are ready
};
// A made-up identity: its own cookies and route, and the engine calls that disguise a page or worker.
struct Mask {
  struct Step { char to; string method, params; };
  CefRefPtr<CefRequestContext> ctx;
  std::vector<Step> steps;
};
struct App {
  std::map<int, Mask> masks;
  string ui_dir;
  CefRefPtr<CefWindow> window;
  // row: [mid: [content, dev_box: [dev_bar, dev_stack]], panel]
  CefRefPtr<CefPanel> row, mid, content, dev_box, dev_stack;
  CefRefPtr<CefBrowserView> bar, panel, pop, dev_bar;
  string dock = "right";  // where developer tools open: right, bottom or window
  int dev_size = 520;
  CefRefPtr<CefOverlayController> overlay;
  std::map<int, Tab> tabs;
  int active = 0;
  string root, account = "main";       // the folder all accounts share, and whose window this is
  std::vector<string> pass;            // switches another account's window needs too
  bool lead = false;                   // this window looks after updates
  string install;    // an update to put in place on the way out
  bool reopen = false;
  int focused = 0;   // the page that last took the keyboard
  int bar_h = 56, panel_w = 0;
  uint32_t bg = 0xFF06070A;
  int next_adopted = 1000001;
  bool windows_free = false;  // pages may open windows without a click
  std::vector<CefDraggableRegion> drag_bar;
  std::map<int, std::vector<CefDraggableRegion>> drag_page;
  std::map<int, CefRefPtr<CefBeforeDownloadCallback>> dl_begin;
  std::map<int, CefRefPtr<CefDownloadItemCallback>> dl_live;
  std::set<int> dl_cancel;
  std::map<int, CefRefPtr<CefPermissionPromptCallback>> perms;
  std::map<int, std::pair<CefRefPtr<CefMediaAccessCallback>, uint32_t>> media;
  int next_perm = 1;
  std::map<int, CefRefPtr<CefURLRequest>> net;
  bool closing = false;
  int live = 0;
} g;
std::mutex g_top_mu;
std::map<int, string> g_top;  // tab id -> top-level URL, read on the IO thread

CefRefPtr<CefBrowser> TabBrowser(const string& id) {
  auto it = g.tabs.find(static_cast<int>(N(id)));
  return it == g.tabs.end() ? nullptr : it->second.browser;
}

// The strip is at the top; our own pages start below it and can be dragged too.
void ApplyDrag() {
  if (!g.window) return;
  std::vector<CefDraggableRegion> all;
  for (auto d : g.drag_bar) all.push_back(d);
  auto it = g.drag_page.find(g.active);
  if (it != g.drag_page.end()) for (auto d : it->second) { d.bounds.y += g.bar_h; all.push_back(d); }
  // Buttons win over the glass they lie on, whatever order the page lists them in.
  std::stable_partition(all.begin(), all.end(), [](const CefDraggableRegion& d) { return d.draggable; });
  // Whatever floats over the strip takes the clicks there.
  if (g.overlay) { auto r = g.overlay->GetBounds(); if (r.width > 1) all.push_back({r, false}); }
  g.window->SetDraggableRegions(all);
}

// ---- accounts: each one is a folder and a process of its own -----------------------------------

// The id becomes part of a path, so nothing but the core's own form gets through.
bool AccountId(const string& id) {
  if (id == "main") return true;
  if (id.size() != 9 || id[0] != 'a') return false;
  return id.find_first_not_of("0123456789abcdef", 1) == string::npos;
}
string AccountDir(const string& id) { return id == "main" ? g.root : g.root + "/accounts/" + id; }
bool AccountExists(const string& id) {
  std::error_code e;
  return AccountId(id) && (id == "main" || std::filesystem::is_directory(FsPath(AccountDir(id)), e));
}
bool AccountOpen(const string& id) { return FileIsHeld(AccountDir(id) + "/open.lock"); }
std::vector<string> FoldersIn(const string& dir) {
  std::vector<string> out;
  std::error_code e;
  for (std::filesystem::directory_iterator it(FsPath(dir), e), end; !e && it != end; it.increment(e)) {
    auto name = it->path().filename().u8string();
    out.emplace_back(name.begin(), name.end());
  }
  return out;
}
std::vector<string> OtherOpenAccounts() {
  std::vector<string> all = {"main"}, out;
  for (auto& n : FoldersIn(g.root + "/accounts")) all.push_back(n);
  for (auto& id : all) if (id != g.account && AccountExists(id) && AccountOpen(id)) out.push_back(id);
  return out;
}
void OpenAccount(const string& id, bool close = false) {
  std::vector<string> a = g.pass;
  a.push_back("--account=" + id);
  if (close) a.push_back("--close-account");
  LaunchSelf(a);
}
// Out of sight first: a folder that is still in use cannot be renamed on Windows, so nothing is half deleted.
bool RemoveAccount(const string& id) {
  if (id == "main" || id == g.account || !AccountExists(id) || AccountOpen(id)) return false;
  auto gone = FsPath(g.root + "/accounts/.gone-" + id);
  std::error_code e;
  std::filesystem::rename(FsPath(AccountDir(id)), gone, e);
  if (e) return false;
  std::thread([gone] { std::error_code x; std::filesystem::remove_all(gone, x); }).detach();
  return true;
}
// What a removal could not finish last time.
// Copies what the core reads from one of Chrome's profiles. Returns the names of files that would not copy.
string CopyChrome(const string& from, const string& to) {
  namespace fs = std::filesystem;
  std::error_code e;
  fs::remove_all(FsPath(to), e);
  fs::create_directories(FsPath(to), e);
  string lost;
  for (const string name : {"History", "Favicons", "Web Data"}) {
    const auto path = FsPath(from + "/" + name);
    if (!fs::exists(path, e)) continue;
    // The file and its log belong together. If Chrome wrote to the file meanwhile, take both again.
    for (int i = 0; i < 4; i++) {
      const auto before = fs::last_write_time(path, e);
      bool ok = CopyOpenFile(from + "/" + name, to + "/" + name);
      fs::remove(FsPath(to + "/" + name + "-wal"), e);
      // Without its log the file can look complete and still miss the latest, or everything.
      if (fs::exists(FsPath(from + "/" + name + "-wal"), e)) ok &= CopyOpenFile(from + "/" + name + "-wal", to + "/" + name + "-wal");
      if (!ok && i == 3) lost += (lost.empty() ? "" : " ") + name;
      if (ok && fs::last_write_time(path, e) == before) break;
      std::this_thread::sleep_for(std::chrono::milliseconds(150));
    }
  }
  // The names hold the time each session began, so the last ones by name are the newest.
  std::vector<string> days;
  for (fs::directory_iterator it(FsPath(from + "/Sessions"), e), end; !e && it != end; it.increment(e)) {
    const string name = it->path().filename().string();
    if (name.rfind("Session_", 0) == 0) days.push_back(name);
  }
  std::sort(days.rbegin(), days.rend());
  for (size_t i = 0; i < days.size() && i < 2; i++) {
    if (CopyOpenFile(from + "/Sessions/" + days[i], to + "/Session_" + S(i + 1))) continue;
    // On Windows an open Chrome lets nobody read this one. The one before it holds old tabs, not the open ones.
    if (i == 0) { lost += (lost.empty() ? "" : " ") + string("Session"); break; }
  }
  return lost;
}
void SweepRemoved() {
  for (auto& n : FoldersIn(g.root + "/accounts"))
    if (n.rfind(".gone-", 0) == 0 && AccountId(n.substr(6)))
      std::thread([p = FsPath(g.root + "/accounts/" + n)] { std::error_code x; std::filesystem::remove_all(p, x); }).detach();
}
// The account named on the command line, else the windows an update closed, else the last one used.
string PickAccount(const string& asked, std::vector<string>& more) {
  if (!asked.empty()) return AccountExists(asked) ? asked : "main";
  const auto list = FsPath(g.root + "/reopen");
  std::vector<string> ids;
  {
    std::ifstream in(list);
    for (string id; std::getline(in, id);) if (AccountExists(id)) ids.push_back(id);
  }
  std::error_code e;
  std::filesystem::remove(list, e);
  if (!ids.empty()) { more.assign(ids.begin() + 1, ids.end()); return ids[0]; }
  string last;
  std::ifstream in(FsPath(g.root + "/last-account"));
  std::getline(in, last);
  return AccountExists(last) ? last : "main";
}

// ---- internal pages -------------------------------------------------------------------------

class PageHandler : public CefResourceHandler {
 public:
  PageHandler(int status, string mime, string body)
      : status_(status), mime_(std::move(mime)), body_(std::move(body)) {}
  bool Open(CefRefPtr<CefRequest>, bool& handle, CefRefPtr<CefCallback>) override {
    handle = true;
    return true;
  }
  void GetResponseHeaders(CefRefPtr<CefResponse> r, int64_t& len, CefString&) override {
    r->SetStatus(status_);
    r->SetMimeType(mime_);
    r->SetCharset("utf-8");
    r->SetHeaderByName("Cache-Control", "no-store", true);
    // Internal pages run only their own files and can talk to nobody but the core.
    r->SetHeaderByName("Content-Security-Policy",
                       "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                       "img-src 'self' data: https:; font-src 'self'; connect-src 'self'; "
                       "media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; "
                       "form-action 'none'", true);
    len = static_cast<int64_t>(body_.size());
  }
  bool Read(void* out, int n, int& got, CefRefPtr<CefResourceReadCallback>) override {
    size_t k = std::min(static_cast<size_t>(n), body_.size() - at_);
    std::memcpy(out, body_.data() + at_, k);
    at_ += k;
    got = static_cast<int>(k);
    return k > 0;
  }
  void Cancel() override {}
 private:
  int status_;
  string mime_, body_;
  size_t at_ = 0;
  IMPLEMENT_REFCOUNTING(PageHandler);
};

class SchemeFactory : public CefSchemeHandlerFactory {
 public:
  CefRefPtr<CefResourceHandler> Create(CefRefPtr<CefBrowser> browser, CefRefPtr<CefFrame> frame,
                                       const CefString&, CefRefPtr<CefRequest> request) override {
    CefURLParts parts;
    CefParseURL(request->GetURL(), parts);
    string host = CefString(&parts.host).ToString(), path = CefString(&parts.path).ToString();
    // Only a top-level Lume page may load Lume pages or call the core. A website that tries
    // (fetch, iframe, image) gets nothing.
    string from = frame ? frame->GetURL().ToString() : "";
    // While a page is still arriving its address can lag behind its first files, so those are served by
    // what they are: our own public files. Only calls to the core need a page that has settled.
    if (!browser || !frame || !frame->IsMain())
      return new PageHandler(403, "text/plain", "");
    if (path == "/_core") {
      if (request->GetMethod().ToString() != "POST" || !Internal(from))
        return new PageHandler(403, "text/plain", "");
      string body;
      if (auto post = request->GetPostData()) {
        CefPostData::ElementVector els;
        post->GetElements(els);
        for (auto& e : els) {
          size_t n = e->GetBytesCount(), old = body.size();
          body.resize(old + n);
          e->GetBytes(n, &body[old]);
        }
      }
      CefPostTask(TID_UI, base::BindOnce(&SchemeFactory::Deliver, browser, body));
      return new PageHandler(204, "text/plain", "");
    }
    string file = path.size() > 1 ? path.substr(1) : host + ".html";
    if (file.find("..") != string::npos || file.find('\\') != string::npos)
      return new PageHandler(404, "text/plain", "");
    std::ifstream in(FsPath(g.ui_dir + "/" + file), std::ios::binary);
    if (!in) return new PageHandler(404, "text/plain", "Not found");
    std::stringstream ss;
    ss << in.rdbuf();
    auto dot = file.rfind('.');
    string ext = file.substr(dot == string::npos ? 0 : dot + 1);
    string mime = ext == "mjs" ? "text/javascript" : CefGetMimeType(ext).ToString();
    return new PageHandler(200, mime.empty() ? "application/octet-stream" : mime, ss.str());
  }
  static void Deliver(CefRefPtr<CefBrowser> b, string body);
 private:
  IMPLEMENT_REFCOUNTING(SchemeFactory);
};

// ---- masks ----------------------------------------------------------------------------------

// Puts the disguise on a page, or with a session on a frame or worker inside it. Those are held still until
// the last call here lets them go, so none of their code runs undisguised.
int Disguise(CefRefPtr<CefBrowser> b, int mask, const string& session, char kind) {
  static int id = 1100000000;
  int script = 0;
  auto it = g.masks.find(mask);
  auto say = [&](const string& method, const string& params) {
    string m = "{\"id\":" + S(id++) + ",\"method\":\"" + method + "\",\"params\":" + params + (session.empty() ? "}" : ",\"sessionId\":\"" + session + "\"}");
    b->GetHost()->SendDevToolsMessage(m.data(), m.size());
  };
  if (it != g.masks.end() && kind != '-') {
    for (auto& s : it->second.steps) if (s.to == 'b' || s.to == kind) {
      say(s.method, s.params);
      if (s.method == "Page.addScriptToEvaluateOnNewDocument") script = id - 1;
    }
    say("Target.setAutoAttach", "{\"autoAttach\":true,\"waitForDebuggerOnStart\":true,\"flatten\":true}");
  }
  if (!session.empty()) say("Runtime.runIfWaitingForDebugger", "{}");
  return script;  // once the page's process answers this one, all before it is in place
}

// ---- devtools bus: how the core reads and drives pages ---------------------------------------

void ToolsHeard(int tab, int id, const string& result);
void ToolsSay(int tab, const string& js);
// Sends a protocol message to a tab. Always from a fresh task: answers can arrive while others are being heard.
void Ask(CefRefPtr<CefBrowser> b, const string& m) {
  CefPostTask(TID_UI, base::BindOnce([](CefRefPtr<CefBrowser> b, string m) { b->GetHost()->SendDevToolsMessage(m.data(), m.size()); }, b, m));
}

class Cdp : public CefDevToolsMessageObserver {
 public:
  explicit Cdp(int tab, int mask, std::function<void()> dressed) : tab_(tab), mask_(mask), dressed_(std::move(dressed)) {}
  void Await(int id) { last_ = id; }
  bool OnDevToolsMessage(CefRefPtr<CefBrowser> b, const void* p, size_t n) override {
    std::string_view m(static_cast<const char*>(p), n);
    // Chromium puts the session last: ,"sessionId":"<32 letters>"}
    const bool within = m.size() >= 48 && m.substr(m.size() - 48, 14) == ",\"sessionId\":\"";
    // Whatever belongs to a session is for the docked developer tools, not for the core, unless a mask opened it.
    if (within && !inside_.count(string(m.substr(m.size() - 34, 32)))) {
      auto it = g.tabs.find(tab_);
      if (it == g.tabs.end() || it->second.dev_session.empty()) return false;
      if (m.substr(0, 12) == "{\"id\":100000") return true;
      auto v = CefValue::Create();
      v->SetString(string(m));
      ToolsSay(tab_, "__tools.heard(" + CefWriteJSON(v, JSON_WRITER_DEFAULT).ToString() + ")");
      return true;
    }
    if (!mask_) return false;
    // In a masked tab every frame and worker reports here before it runs.
    if (m.rfind("{\"method\":\"Target.attachedToTarget\"", 0) == 0) {
      auto v = CefParseJSON(string(m), JSON_PARSER_RFC);
      auto d = v ? v->GetDictionary()->GetDictionary("params") : nullptr;
      auto t = d ? d->GetDictionary("targetInfo") : nullptr;
      if (!t) return true;
      string session = d->GetString("sessionId"), type = t->GetString("type");
      // The developer tools opened their own line to the page.
      if (type == "page" && !d->GetBool("waitingForDebugger")) return true;
      inside_.insert(session);
      // One worker can be reported through several frames. It gets one disguise.
      if (!known_.insert(t->GetString("targetId")).second) type = "again";
      char kind = type == "iframe" || type == "page" ? 'p' : type.find("worker") != string::npos ? 'w' : '-';
      // From a fresh task: the engine is still in the middle of telling us.
      CefPostTask(TID_UI, base::BindOnce([](CefRefPtr<CefBrowser> b, int mask, string session, char kind) { Disguise(b, mask, session, kind); }, b, mask_, session, kind));
      return true;
    }
    if (last_ && m.rfind("{\"id\":" + S(last_) + ",\"result\"", 0) == 0) { last_ = 0; dressed_(); return true; }
    return within;
  }
  void OnDevToolsMethodResult(CefRefPtr<CefBrowser>, int id, bool ok, const void* r, size_t n) override {
    if (id >= 1000000000) { if (ok) ToolsHeard(tab_, id, string(static_cast<const char*>(r), n)); return; }
    Emit({"cdp_result", S(tab_), S(id), ok ? "1" : "0", string(static_cast<const char*>(r), n)});
  }
  void OnDevToolsEvent(CefRefPtr<CefBrowser>, const CefString& method, const void* p, size_t n) override {
    string m = method.ToString();
    if (m == "Runtime.bindingCalled" || m == "Page.javascriptDialogOpening")
      Emit({"cdp_event", S(tab_), m, string(static_cast<const char*>(p), n)});
  }
 private:
  int tab_, mask_, last_ = 0;
  std::function<void()> dressed_;
  std::set<string> inside_, known_;
  IMPLEMENT_REFCOUNTING(Cdp);
};

// ---- one client for every browser: UI surfaces have negative ids, tabs positive ones ---------

constexpr size_t kLook = 65536;
const char kSignInBack[] = "http://127.0.0.1:1455/auth/callback";
enum Surface { kBar = -1, kPanel = -2, kPop = -3, kDev = -4 };
const char* SurfaceName(int id) { return id == kBar ? "bar" : id == kPanel ? "panel" : id == kDev ? "dev" : "pop"; }
void OpenDev(int tab, const string& what, CefPoint at = CefPoint());
void DropDev(int tab);
void PlaceDev();

// "CS+T" for Ctrl+Shift+T. Empty for keys no shortcut uses.
string Combo(const CefKeyEvent& e) {
  int k = e.windows_key_code;
  string key = (k >= 'A' && k <= 'Z') || (k >= '0' && k <= '9') ? string(1, static_cast<char>(k))
      : k == 9 ? "Tab" : k == 27 ? "Esc" : k == 37 ? "Left" : k == 39 ? "Right" : k == 187 ? "Plus"
      : k == 189 ? "Minus" : k == 188 ? "Comma" : k == 33 ? "PageUp" : k == 34 ? "PageDown" : k >= 112 && k <= 123 ? "F" + S(k - 111) : "";
  if (key.empty()) return key;
  string mods = string(e.modifiers & (EVENTFLAG_CONTROL_DOWN | EVENTFLAG_COMMAND_DOWN) ? "C" : "") +
                (e.modifiers & EVENTFLAG_SHIFT_DOWN ? "S" : "") + (e.modifiers & EVENTFLAG_ALT_DOWN ? "A" : "");
  return mods.empty() ? key : mods + "+" + key;
}

class Client : public CefClient, public CefLifeSpanHandler, public CefDisplayHandler,
               public CefLoadHandler, public CefRequestHandler, public CefResourceRequestHandler,
               public CefDownloadHandler, public CefPermissionHandler, public CefKeyboardHandler,
               public CefContextMenuHandler, public CefFindHandler, public CefDragHandler,
               public CefFocusHandler {
 public:
  explicit Client(int id, int mask = 0) : id_(id), mask_(mask) {
    if (mask) g_requests.Push(Pack({"masked", S(id)}));  // before its first request
  }
  int id() const { return id_; }
  bool tab() const { return id_ > 0; }
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }
  CefRefPtr<CefDisplayHandler> GetDisplayHandler() override { return this; }
  CefRefPtr<CefLoadHandler> GetLoadHandler() override { return this; }
  CefRefPtr<CefRequestHandler> GetRequestHandler() override { return this; }
  CefRefPtr<CefDownloadHandler> GetDownloadHandler() override { return this; }
  CefRefPtr<CefPermissionHandler> GetPermissionHandler() override { return this; }
  CefRefPtr<CefKeyboardHandler> GetKeyboardHandler() override { return this; }
  CefRefPtr<CefContextMenuHandler> GetContextMenuHandler() override { return this; }
  CefRefPtr<CefFindHandler> GetFindHandler() override { return this; }
  CefRefPtr<CefDragHandler> GetDragHandler() override { return this; }
  CefRefPtr<CefFocusHandler> GetFocusHandler() override { return this; }

  void OnLoadEnd(CefRefPtr<CefBrowser> b, CefRefPtr<CefFrame>, int) override {
    if (id_ != kPop) return;
    // The only way to a clear background in a windowed browser.
    auto clear = CefParseJSON("{\"color\":{\"r\":0,\"g\":0,\"b\":0,\"a\":0}}", JSON_PARSER_RFC);
    b->GetHost()->ExecuteDevToolsMethod(1000000001, "Emulation.setDefaultBackgroundColorOverride", clear->GetDictionary());
  }

  // life span
  void OnAfterCreated(CefRefPtr<CefBrowser> b) override {
    g.live++;
    if (!tab()) return;
    auto& t = g.tabs[id_];
    t.id = id_;
    t.browser = b;
    t.mask = mask_;
    CefRefPtr<Client> me = this;
    CefRefPtr<Cdp> bus = new Cdp(id_, mask_, [me] { me->Dressed(); });
    t.cdp = b->GetHost()->AddDevToolsMessageObserver(bus);
    if (mask_) {
      bus->Await(Disguise(b, mask_, "", 'p'));
      if (!t.first.empty()) b->GetMainFrame()->LoadURL(t.first);
    }
    Emit({"tab_ready", S(id_), t.sealed ? "1" : "0"});
  }
  // A page that closes itself takes its tab with it, never the window.
  bool DoClose(CefRefPtr<CefBrowser>) override {
    if (!tab() || g.closing) return false;
    Emit({"tab_done", S(id_)});
    return true;
  }
  void OnBeforeClose(CefRefPtr<CefBrowser> b) override {
    if (tab()) {
      g.tabs.erase(id_);
      g.drag_page.erase(id_);
      { std::lock_guard<std::mutex> l(g_top_mu); g_top.erase(id_); }
      if (g.active == id_) g.active = 0;
      // An identity ends with its last tab, and its cookies with it.
      if (mask_ && std::none_of(g.tabs.begin(), g.tabs.end(), [&](auto& t) { return t.second.mask == mask_; })) g.masks.erase(mask_);
      Emit({"tab_closed", S(id_)});
    }
    if (--g.live <= 0) CefQuitMessageLoop();
  }
  bool OnBeforePopup(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, int, const CefString& url,
                     const CefString&, cef_window_open_disposition_t d, bool gesture, const CefPopupFeatures&,
                     CefWindowInfo&, CefRefPtr<CefClient>& client, CefBrowserSettings&,
                     CefRefPtr<CefDictionaryValue>&, bool*) override {
    if (!tab()) { Emit({"open", "0", url.ToString(), "0"}); return true; }
    if (!gesture && !g.windows_free) { Emit({"popup_blocked", S(id_), url.ToString()}); return true; }
    if (d == CEF_WOD_NEW_BACKGROUND_TAB) { Window(0, f, url); return true; }
    // Real popups keep their opener, which Google and other sign-in windows rely on. They become
    // tabs in OnPopupBrowserViewCreated, and stay out of sight and off the network until the filter thread
    // has judged them.
    Window(g.next_adopted, f, url);
    client = new Client(g.next_adopted++, mask_);
    return false;
  }
  // Tells the filter thread that this page opens a window. 0 stands for one the core will make itself.
  void Window(int id, CefRefPtr<CefFrame> f, const CefString& url) {
    string top;
    { std::lock_guard<std::mutex> l(g_top_mu); top = g_top[id_]; }
    g_requests.Push(Pack({"popup", S(id), S(id_), url.ToString(), top, f ? f->GetURL().ToString() : ""}));
  }

  // display
  void OnAddressChange(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, const CefString& u) override {
    if (!tab() || !f->IsMain()) return;
    { std::lock_guard<std::mutex> l(g_top_mu); g_top[id_] = u.ToString(); }
    Emit({"url", S(id_), u.ToString()});
  }
  void OnTitleChange(CefRefPtr<CefBrowser>, const CefString& t) override {
    if (tab()) Emit({"title", S(id_), t.ToString()});
  }
  void OnFaviconURLChange(CefRefPtr<CefBrowser> b, const std::vector<CefString>& u) override {
    if (!tab() || u.empty()) return;
    auto it = g.tabs.find(id_);
    if (!mask_ && (it == g.tabs.end() || !it->second.sealed)) { Emit({"favicon", S(id_), u[0].ToString()}); return; }
    // The strip would fetch the address itself, outside this tab's cookies and route. So the tab fetches it.
    class Got : public CefDownloadImageCallback {
     public:
      explicit Got(int id) : id_(id) {}
      void OnDownloadImageFinished(const CefString&, int, CefRefPtr<CefImage> i) override {
        int w = 0, h = 0;
        auto png = i ? i->GetAsPNG(1.0f, true, w, h) : nullptr;
        if (!png || !png->GetSize()) return;
        std::vector<char> raw(png->GetSize());
        png->GetData(raw.data(), raw.size(), 0);
        Emit({"favicon", S(id_), "data:image/png;base64," + CefBase64Encode(raw.data(), raw.size()).ToString()});
      }
     private:
      int id_;
      IMPLEMENT_REFCOUNTING(Got);
    };
    b->GetHost()->DownloadImage(u[0], true, 32, false, new Got(id_));
  }
  void OnFullscreenModeChange(CefRefPtr<CefBrowser>, bool on) override;
  void OnStatusMessage(CefRefPtr<CefBrowser>, const CefString& v) override {
    if (tab()) Emit({"status", S(id_), v.ToString()});
  }
  bool OnConsoleMessage(CefRefPtr<CefBrowser>, cef_log_severity_t, const CefString& m,
                        const CefString& src, int line) override {
    if (!tab()) fprintf(stderr, "[%s] %s (%s:%d)\n", SurfaceName(id_), m.ToString().c_str(), src.ToString().c_str(), line);
    return !tab();
  }
  void OnMediaAccessChange(CefRefPtr<CefBrowser>, bool video, bool audio) override {
    if (tab()) Emit({"capture", S(id_), video ? "1" : "0", audio ? "1" : "0"});
  }

  // load
  void OnLoadingStateChange(CefRefPtr<CefBrowser>, bool l, bool back, bool fwd) override {
    if (tab()) Emit({"loading", S(id_), l ? "1" : "0", back ? "1" : "0", fwd ? "1" : "0"});
  }
  void OnLoadError(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, ErrorCode c, const CefString& t,
                   const CefString& u) override {
    if (tab() && f->IsMain() && c != ERR_ABORTED) Emit({"load_error", S(id_), S(c), t.ToString(), u.ToString()});
  }

  // requests
  bool OnBeforeBrowse(CefRefPtr<CefBrowser> b, CefRefPtr<CefFrame> f, CefRefPtr<CefRequest> r, bool gesture,
                      bool redirect) override {
    // The end of "Continue with ChatGPT". The answer stays inside the browser; nothing listens on a port.
    if (tab() && f->IsMain() && r->GetURL().ToString().rfind(kSignInBack, 0) == 0) {
      Emit({"signed_in", S(id_), r->GetURL().ToString()});
      return true;
    }
    if (tab() && f->IsMain() && r->GetURL().ToString().rfind("http", 0) == 0) {
      const uint32_t how = r->GetTransitionType();
      if ((how & TT_FORWARD_BACK_FLAG) || (how & TT_SOURCE_MASK) == TT_RELOAD) g_requests.Push(Pack({"own", S(id_)}));
      string top;
      { std::lock_guard<std::mutex> l(g_top_mu); top = g_top[id_]; }
      g_requests.Push(Pack({"leave", S(id_), r->GetURL().ToString(), top, redirect ? "1" : "0", r->GetPostData() ? "1" : "0", gesture ? "1" : "0"}));
    }
    // A pop-up starts loading by itself, and its page would run before the disguise. So it goes there a
    // moment later. A form it was opened with cannot be sent twice and is let through.
    if (id_ > 1000000 && mask_ && !dressed_ && f->IsMain() && !r->GetPostData() && r->GetURL().ToString().rfind("http", 0) == 0) {
      early_ = r->GetURL();
      // The page's process takes the disguise only once it has a page.
      CefPostTask(TID_UI, base::BindOnce([](CefRefPtr<CefBrowser> b) { b->GetMainFrame()->LoadURL("about:blank"); }, b));
      return true;
    }
    // A website may not send a tab to a Lume page.
    string from = f->GetURL().ToString();
    return Internal(r->GetURL().ToString()) &&
           (redirect || !f->IsMain() ||
            (!r->GetReferrerURL().empty() && !Internal(r->GetReferrerURL().ToString())));
  }
  bool OnOpenURLFromTab(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, const CefString& u,
                        cef_window_open_disposition_t, bool) override {
    if (tab()) Window(0, f, u); else Emit({"open", S(id_), u.ToString(), "1"});
    return true;
  }
  bool OnCertificateError(CefRefPtr<CefBrowser>, cef_errorcode_t e, const CefString& u,
                          CefRefPtr<CefSSLInfo>, CefRefPtr<CefCallback>) override {
    Emit({"cert", S(id_), S(e), u.ToString()});
    return false;
  }
  void OnRenderProcessTerminated(CefRefPtr<CefBrowser> b, TerminationStatus s, int, const CefString&) override {
    if (!tab()) { b->Reload(); return; }  // the browser's own surfaces come straight back
    Emit({"crashed", tab() ? S(id_) : SurfaceName(id_), S(s)});
  }
  CefRefPtr<CefResourceRequestHandler> GetResourceRequestHandler(
      CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefRefPtr<CefRequest>, bool, bool, const CefString&,
      bool&) override {
    return tab() ? this : nullptr;
  }
  ReturnValue OnBeforeResourceLoad(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, CefRefPtr<CefRequest> r,
                                   CefRefPtr<CefCallback> cb) override {
    string url = r->GetURL().ToString();
    if (url.rfind("http", 0) != 0) return RV_CONTINUE;
    string top;
    { std::lock_guard<std::mutex> l(g_top_mu); top = g_top[id_]; }
    bool nav = r->GetResourceType() == RT_MAIN_FRAME;
    // What the page sends, for the network watch. It looks at the first part and never leaves this process.
    string body;
    size_t sent = 0;
    if (auto post = r->GetPostData()) {
      CefPostData::ElementVector els;
      post->GetElements(els);
      for (auto& e : els) {
        size_t n = e->GetBytesCount(), old = body.size(), take = std::min(n, kLook - std::min(kLook, old));
        sent += n;
        if (!take || e->GetType() != PDE_TYPE_BYTES) continue;
        body.resize(old + take);
        body.resize(old + e->GetBytes(take, &body[old]));
      }
    }
    uint64_t id;
    { std::lock_guard<std::mutex> l(g_held_mu); id = g_next_held++; g_held[id] = {r, cb, id_, nav, mask_ != 0}; }
    g_requests.Push(Pack({"req", S(static_cast<int64_t>(id)), S(id_), url, nav ? url : top, S(r->GetResourceType()),
                          nav ? top : f ? f->GetURL().ToString() : "", S(sent), body}));
    return RV_CONTINUE_ASYNC;
  }
  void OnProtocolExecution(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefRefPtr<CefRequest> r, bool& allow) override {
    allow = false;
    Emit({"external", S(id_), r->GetURL().ToString()});
  }

  // downloads
  bool OnBeforeDownload(CefRefPtr<CefBrowser> b, CefRefPtr<CefDownloadItem> d, const CefString& name,
                        CefRefPtr<CefBeforeDownloadCallback> cb) override {
    int id = static_cast<int>(d->GetId());
    g.dl_begin[id] = cb;
    Emit({"dl_begin", S(id), S(id_), d->GetURL().ToString(), name.ToString(), d->GetMimeType().ToString(), S(d->GetTotalBytes()),
          b && b->GetMainFrame() && b->GetMainFrame()->GetURL().empty() ? "1" : "0"});  // a tab opened only for this file
    return true;
  }
  void OnDownloadUpdated(CefRefPtr<CefBrowser>, CefRefPtr<CefDownloadItem> d,
                         CefRefPtr<CefDownloadItemCallback> cb) override {
    int id = static_cast<int>(d->GetId());
    if (g.dl_cancel.count(id)) { cb->Cancel(); }
    g.dl_live[id] = cb;
    const char* st = d->IsComplete() ? "done" : d->IsCanceled() ? "canceled" : d->IsInterrupted() ? "failed" : "active";
    if (*st != 'a') g.dl_live.erase(id);
    Emit({"dl", S(id), st, S(d->GetReceivedBytes()), S(d->GetTotalBytes()), S(d->GetCurrentSpeed()), d->GetFullPath().ToString(),
          S(d->GetInterruptReason())});
  }

  // permissions
  bool OnRequestMediaAccessPermission(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, const CefString& origin,
                                      uint32_t kinds, CefRefPtr<CefMediaAccessCallback> cb) override {
    if (!tab()) { cb->Continue(kinds & CEF_MEDIA_PERMISSION_DEVICE_AUDIO_CAPTURE); return true; }
    int id = g.next_perm++;
    g.media[id] = {cb, kinds};
    Emit({"perm", S(id), S(id_), origin.ToString(), "media", S(kinds)});
    return true;
  }
  bool OnShowPermissionPrompt(CefRefPtr<CefBrowser>, uint64_t, const CefString& origin, uint32_t kinds,
                              CefRefPtr<CefPermissionPromptCallback> cb) override {
    int id = g.next_perm++;
    g.perms[id] = cb;
    Emit({"perm", S(id), S(id_), origin.ToString(), "site", S(kinds)});
    return true;
  }

  // keyboard: the core owns the shortcut table
  bool OnPreKeyEvent(CefRefPtr<CefBrowser>, const CefKeyEvent& e, CefEventHandle, bool*) override {
    if (e.type != KEYEVENT_RAWKEYDOWN) return false;
    static const std::set<string> known = {
        "C+T", "C+W", "C+L", "C+R", "C+F", "C+D", "C+H", "C+J", "C+K", "C+P", "C+0", "C+1", "C+2",
        "C+3", "C+4", "C+5", "C+6", "C+7", "C+8", "C+9", "C+Tab", "CS+Tab", "CS+T", "CS+N", "CS+K", "CS+B",
        "CS+I", "CS+J", "CS+C", "CS+F", "CS+A", "CS+M", "CS+O", "CS+R", "C+Plus", "CS+Plus", "C+Minus", "C+Comma", "A+Left", "A+Right", "F5",
        "F11", "F12", "F6", "Esc", "C+E", "C+Q", "C+PageUp", "C+PageDown", "CS+PageUp", "CS+PageDown"};
    string combo = Combo(e);
    if (!known.count(combo)) return false;
    // Typing can start before the core has answered, so the box in the overlay takes the keyboard now.
    if (combo == "C+T" || combo == "CS+N" || combo == "CS+K" || combo == "C+L" || combo == "C+K" || combo == "F6") {
      if (g.pop && g.focused != kPop && g.pop->GetBrowser()) {
        g.pop->GetBrowser()->GetMainFrame()->ExecuteJavaScript("window.__core&&window.__core({t:'hold'})", "", 0);
        g.pop->RequestFocus();
      }
    }
    Emit({"key", combo, tab() ? S(id_) : SurfaceName(id_)});
    return combo != "Esc";
  }

  // context menu: page menus are Chromium's own list plus two Lume items
  void OnBeforeContextMenu(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, CefRefPtr<CefContextMenuParams> p,
                           CefRefPtr<CefMenuModel> m) override {
    if (!tab()) { if (!p->IsEditable()) m->Clear(); return; }
    int at = 0;
    if (!p->GetUnfilteredLinkUrl().empty()) {
      m->InsertItemAt(at++, MENU_ID_USER_FIRST, "Open link in new tab");
      m->InsertItemAt(at++, MENU_ID_USER_FIRST + 1, "Open link in sealed tab");
      m->InsertItemAt(at++, MENU_ID_USER_FIRST + 2, "Copy link");
      m->InsertSeparatorAt(at++);
    }
    if (p->GetMediaType() == CM_MEDIATYPE_IMAGE) m->InsertItemAt(at++, MENU_ID_USER_FIRST + 6, "Save image");
    if (!p->GetSelectionText().empty()) {
      m->InsertItemAt(at++, MENU_ID_USER_FIRST + 3, "Ask the assistant about this");
      m->InsertItemAt(at++, MENU_ID_USER_FIRST + 4, "Search for selection");
      m->InsertSeparatorAt(at++);
    }
    m->AddItem(MENU_ID_USER_FIRST + 5, "Inspect");
  }
  bool OnContextMenuCommand(CefRefPtr<CefBrowser> b, CefRefPtr<CefFrame> f, CefRefPtr<CefContextMenuParams> p,
                            int c, EventFlags) override {
    string link = p->GetUnfilteredLinkUrl().ToString();
    switch (c - MENU_ID_USER_FIRST) {
      case 0: Emit({"open", S(id_), link, "1"}); return true;
      case 1: Emit({"open_sealed", S(id_), link}); return true;
      case 2: CopyText(link); return true;
      case 3: Emit({"ask", S(id_), p->GetSelectionText().ToString()}); return true;
      case 4: Emit({"search", S(id_), p->GetSelectionText().ToString()}); return true;
      case 5: if (tab()) OpenDev(id_, "", CefPoint(p->GetXCoord(), p->GetYCoord())); return true;
      case 6: b->GetHost()->StartDownload(p->GetSourceUrl()); return true;
    }
    return false;
  }
  void OnFindResult(CefRefPtr<CefBrowser>, int, int count, const CefRect&, int at, bool last) override {
    if (at > 0) find_at_ = at;  // the last update often leaves it out
    if (last || at > 0) Emit({"find", S(id_), S(count ? find_at_ : 0), S(count)});
  }
  void OnDraggableRegionsChanged(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f,
                                 const std::vector<CefDraggableRegion>& r) override {
    if (id_ == kBar) g.drag_bar = r;
    else if (tab() && f && Internal(f->GetURL().ToString())) g.drag_page[id_] = r;
    else return;
    ApplyDrag();
  }
  void OnGotFocus(CefRefPtr<CefBrowser>) override { g.focused = id_; }

 private:
  void Dressed() {
    dressed_ = true;
    auto it = g.tabs.find(id_);
    if (early_.empty() || it == g.tabs.end() || !it->second.browser) return;
    auto v = CefValue::Create();
    v->SetString(early_);
    early_.clear();
    // From inside, so that the window keeps its tie to the page that opened it.
    it->second.browser->GetMainFrame()->ExecuteJavaScript("location.replace(" + CefWriteJSON(v, JSON_WRITER_DEFAULT).ToString() + ")", "", 0);
  }
  string early_;  // where a masked pop-up wanted to go before its disguise was on
  bool dressed_ = false;
  int find_at_ = 0;
  const int id_, mask_;
  IMPLEMENT_REFCOUNTING(Client);
};

void SchemeFactory::Deliver(CefRefPtr<CefBrowser> b, string body) {
  auto* c = static_cast<Client*>(b->GetHost()->GetClient().get());
  if (c) Emit({"ui", c->tab() ? "tab:" + S(c->id()) : SurfaceName(c->id()), body});
}

// Developer tools are Chromium's own page. In a window of their own Chromium runs them. Docked, they live
// in a view of ours, and what they say to the page goes through this process: nothing listens on a port.
const char kToolsPage[] = "devtools://devtools/bundled/devtools_app.html?ws=glasstide";
const char kToolsWire[] = R"JS((() => {
  if (location.protocol !== 'devtools:') return;
  const say = window.glasstideTools;
  delete window.glasstideTools;
  let session = '', told = false;
  window.WebSocket = class {
    constructor() { this.readyState = 0; window.__tools = this; say('open'); }
    opened(id) { session = id; this.readyState = 1; this.onopen && this.onopen({}); }
    heard(text) {
      const mark = `,"sessionId":"${session}"`, at = text.lastIndexOf(mark);
      this.onmessage && this.onmessage({ data: at < 0 ? text : text.slice(0, at) + text.slice(at + mark.length) });
    }
    send(text) {
      const m = JSON.parse(text);
      if (!m.sessionId) m.sessionId = session;
      say(JSON.stringify(m));
      if (m.method === 'Runtime.enable' && !told) { told = true; setTimeout(() => say('ready'), 500); }
    }
    close() { this.readyState = 3; }
  };
  addEventListener('DOMContentLoaded', () => {
    const host = window.InspectorFrontendHost;
    if (!host) return;
    host.openInNewTab = (url) => say('tab ' + url);
    const parts = new Map();
    host.save = (url, text, _as, packed) => {
      const a = document.createElement('a'), raw = packed ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : text;
      parts.set(url, [raw]);
      a.href = URL.createObjectURL(new Blob([raw])); a.download = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop()) || 'page.txt'; a.click();
      setTimeout(() => window.InspectorFrontendAPI && InspectorFrontendAPI.savedURL && InspectorFrontendAPI.savedURL(url), 0);
    };
  });
})())JS";

class DevClient : public CefClient, public CefLifeSpanHandler, public CefKeyboardHandler, public CefFocusHandler,
                  public CefRequestHandler, public CefLoadHandler, public CefDevToolsMessageObserver {
 public:
  DevClient(int tab, string what, bool docked) : tab_(tab), docked_(docked), what_(std::move(what)), owner_(new Client(tab)) {}
  CefRefPtr<CefLifeSpanHandler> GetLifeSpanHandler() override { return this; }
  CefRefPtr<CefKeyboardHandler> GetKeyboardHandler() override { return this; }
  CefRefPtr<CefFocusHandler> GetFocusHandler() override { return this; }
  CefRefPtr<CefRequestHandler> GetRequestHandler() override { return this; }
  CefRefPtr<CefLoadHandler> GetLoadHandler() override { return this; }
  CefRefPtr<CefDownloadHandler> GetDownloadHandler() override { return owner_->GetDownloadHandler(); }
  void OnAfterCreated(CefRefPtr<CefBrowser> b) override {
    g.live++;
    auto it = g.tabs.find(tab_);
    if (it != g.tabs.end()) it->second.dev_browser = b;
    int id = 1000000100;
    auto run = [&](const char* method, CefRefPtr<CefDictionaryValue> d) { b->GetHost()->ExecuteDevToolsMethod(id++, method, d); };
    // Dark, like the window around them, unless the person picks a theme in their own settings.
    run("Emulation.setEmulatedMedia", CefParseJSON("{\"features\":[{\"name\":\"prefers-color-scheme\",\"value\":\"dark\"}]}", JSON_PARSER_RFC)->GetDictionary());
    if (!docked_) return;
    wire_ = b->GetHost()->AddDevToolsMessageObserver(this);
    run("Page.enable", nullptr);
    run("Runtime.enable", nullptr);
    run("Runtime.addBinding", CefParseJSON("{\"name\":\"glasstideTools\"}", JSON_PARSER_RFC)->GetDictionary());
    auto d = CefDictionaryValue::Create();
    d->SetString("source", kToolsWire);
    id = 1000000200;
    run("Page.addScriptToEvaluateOnNewDocument", d);
  }
  // The page opens once the wire is in place, or it would look for a real server.
  void OnDevToolsMethodResult(CefRefPtr<CefBrowser> b, int id, bool ok, const void*, size_t) override {
    if (id == 1000000200 && ok) CefPostTask(TID_UI, base::BindOnce([](CefRefPtr<CefBrowser> b) { b->GetMainFrame()->LoadURL(kToolsPage); }, b));
  }
  void OnDevToolsEvent(CefRefPtr<CefBrowser> b, const CefString& method, const void* p, size_t n) override {
    if (method != "Runtime.bindingCalled") return;
    auto v = CefParseJSON(p, n, JSON_PARSER_RFC);
    auto it = g.tabs.find(tab_);
    if (!v || !v->GetDictionary() || it == g.tabs.end() || !it->second.browser) return;
    string say = v->GetDictionary()->GetString("payload");
    if (say == "open") {
      Hang(it->second);
      Ask(it->second.browser, "{\"id\":1000000010,\"method\":\"Target.getTargetInfo\"}");
    } else if (say == "ready") { ready_ = true; Look(); Start(b->GetMainFrame());
    } else if (say.rfind("tab ", 0) == 0) { Emit({"open", S(tab_), say.substr(4), "0"});
    } else if (!it->second.dev_session.empty()) { Ask(it->second.browser, say); }
  }
  // Ends the tools' line to the page. Breakpoints, throttling and the like end with it.
  static void Hang(Tab& t) {
    if (t.dev_session.empty() || !t.browser) return;
    string m = "{\"id\":1000000012,\"method\":\"Target.detachFromTarget\",\"params\":{\"sessionId\":\"" + t.dev_session + "\"}}";
    t.dev_session.clear();
    Ask(t.browser, m);
  }
  // Shows the element the person right-clicked.
  void Look() {
    auto it = g.tabs.find(tab_);
    if (!ready_ || it == g.tabs.end() || it->second.dev_at.IsEmpty() || it->second.dev_session.empty()) return;
    auto at = it->second.dev_at;
    it->second.dev_at = CefPoint();
    double zoom = std::pow(1.2, it->second.browser->GetHost()->GetZoomLevel());
    string m = "{\"id\":1000000013,\"method\":\"Runtime.evaluate\",\"params\":{\"includeCommandLineAPI\":true,\"expression\":\"inspect(document.elementFromPoint(" +
               S(std::lround(at.x / zoom)) + "," + S(std::lround(at.y / zoom)) + "))\"},\"sessionId\":\"" + it->second.dev_session + "\"}";
    Ask(it->second.browser, m);
  }
  bool DoClose(CefRefPtr<CefBrowser>) override {
    if (g.closing || !docked_) return false;
    // Only the dock goes, not the window it is in.
    CefPostTask(TID_UI, base::BindOnce(&DropDev, tab_));
    return true;
  }
  void OnBeforeClose(CefRefPtr<CefBrowser> b) override {
    wire_ = nullptr;
    auto it = g.tabs.find(tab_);
    if (it != g.tabs.end() && it->second.dev_browser && it->second.dev_browser->IsSame(b)) {
      it->second.dev_browser = nullptr;
      it->second.dev = nullptr;
      Hang(it->second);
      PlaceDev();
    }
    if (--g.live <= 0) CefQuitMessageLoop();
  }
  bool OnBeforePopup(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, int, const CefString& url, const CefString&,
                     cef_window_open_disposition_t, bool, const CefPopupFeatures&, CefWindowInfo&,
                     CefRefPtr<CefClient>&, CefBrowserSettings&, CefRefPtr<CefDictionaryValue>&, bool*) override {
    Emit({"open", S(tab_), url.ToString(), "0"});
    return true;
  }
  bool OnOpenURLFromTab(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame>, const CefString& u,
                        cef_window_open_disposition_t, bool) override {
    Emit({"open", S(tab_), u.ToString(), "0"});
    return true;
  }
  void OnLoadEnd(CefRefPtr<CefBrowser>, CefRefPtr<CefFrame> f, int) override {
    if (!docked_ && f->IsMain()) Start(f);
  }
  void Start(CefRefPtr<CefFrame> f) {
    if (!what_.empty()) Show(f, what_);
    what_.clear();
  }
  // The tools' own way in for the program around them. `inspect` picks an element, anything else is a panel.
  static void Show(CefRefPtr<CefFrame> f, const string& what) {
    f->ExecuteJavaScript("(function go(n){const a=window.InspectorFrontendAPI;if(!a){if(n)setTimeout(go,100,n-1);return}" +
        string(what == "inspect" ? "a.enterInspectElementMode()" : "a.showPanel('" + what + "')") + "})(50)", "", 0);
  }
  bool OnPreKeyEvent(CefRefPtr<CefBrowser>, const CefKeyEvent& e, CefEventHandle, bool*) override {
    static const std::set<string> ours = {"F12", "CS+I", "CS+J", "CS+C", "C+T", "C+W", "CS+N", "C+Tab", "CS+Tab", "C+PageUp", "C+PageDown", "F11"};
    if (e.type != KEYEVENT_RAWKEYDOWN) return false;
    string combo = Combo(e);
    if (!ours.count(combo)) return false;
    Emit({"key", combo, S(tab_)});
    return true;
  }
  void OnGotFocus(CefRefPtr<CefBrowser>) override { g.focused = kDev; }

 private:
  const int tab_;
  const bool docked_;
  bool ready_ = false;
  string what_;
  CefRefPtr<Client> owner_;  // files saved from the tools are ordinary downloads
  CefRefPtr<CefRegistration> wire_;
  IMPLEMENT_REFCOUNTING(DevClient);
};

void ToolsSay(int tab, const string& js) {
  auto it = g.tabs.find(tab);
  if (it != g.tabs.end() && it->second.dev && it->second.dev_browser) it->second.dev_browser->GetMainFrame()->ExecuteJavaScript(js, "", 0);
}

// Answers to the calls that open the tools' line: which page this is, then the line itself.
void ToolsHeard(int tab, int id, const string& result) {
  auto it = g.tabs.find(tab);
  auto v = id == 1000000010 || id == 1000000011 ? CefParseJSON(result, JSON_PARSER_RFC) : nullptr;
  if (!v || !v->GetDictionary() || it == g.tabs.end() || !it->second.dev) return;
  auto d = v->GetDictionary();
  if (id == 1000000010 && d->GetDictionary("targetInfo")) {
    string m = "{\"id\":1000000011,\"method\":\"Target.attachToTarget\",\"params\":{\"flatten\":true,\"targetId\":\"" +
               d->GetDictionary("targetInfo")->GetString("targetId").ToString() + "\"}}";
    Ask(it->second.browser, m);
  } else if (id == 1000000011) {
    it->second.dev_session = d->GetString("sessionId");
    ToolsSay(tab, "__tools.opened('" + it->second.dev_session + "')");
  }
}

// ---- views -----------------------------------------------------------------------------------

// Developer tools in their own window. Chromium insists on its own style for them.
class ToolsDelegate : public CefBrowserViewDelegate {
 public:
  CefSize GetPreferredSize(CefRefPtr<CefView>) override { return CefSize(1100, 760); }
  cef_runtime_style_t GetBrowserRuntimeStyle() override { return CEF_RUNTIME_STYLE_CHROME; }
 private:
  IMPLEMENT_REFCOUNTING(ToolsDelegate);
};

class ViewDelegate : public CefBrowserViewDelegate {
 public:
  explicit ViewDelegate(int id) : id_(id) {}
  CefSize GetPreferredSize(CefRefPtr<CefView>) override {
    if (id_ == kBar) return CefSize(800, g.bar_h);
    if (id_ == kPanel) return CefSize(g.panel_w, 400);
    if (id_ == kDev) return CefSize(100, 34);
    return CefSize(800, 600);
  }
  cef_runtime_style_t GetBrowserRuntimeStyle() override { return CEF_RUNTIME_STYLE_ALLOY; }
  CefRefPtr<CefBrowserViewDelegate> GetDelegateForPopupBrowserView(
      CefRefPtr<CefBrowserView>, const CefBrowserSettings&, CefRefPtr<CefClient> client, bool devtools) override {
    if (devtools) return new ToolsDelegate;
    auto* c = static_cast<Client*>(client.get());
    return new ViewDelegate(c ? c->id() : 0);
  }
  bool OnPopupBrowserViewCreated(CefRefPtr<CefBrowserView>, CefRefPtr<CefBrowserView> popup, bool devtools) override {
    if (devtools) return false;
    int id = popup->GetBrowser() ? static_cast<Client*>(popup->GetBrowser()->GetHost()->GetClient().get())->id() : 0;
    if (id <= 0) return false;
    g.tabs[id].view = popup;
    popup->SetVisible(false);
    g.content->AddChildView(popup);
    Emit({"tab_adopted", S(id), S(id_)});
    return true;
  }
 private:
  const int id_;
  IMPLEMENT_REFCOUNTING(ViewDelegate);
};

class RowDelegate : public CefPanelDelegate {
 public:
  CefSize GetPreferredSize(CefRefPtr<CefView>) override { return CefSize(800, 600); }
 private:
  IMPLEMENT_REFCOUNTING(RowDelegate);
};

CefRefPtr<CefBrowserView> MakeView(int id, const string& url, CefRefPtr<CefRequestContext> ctx = nullptr, int mask = 0) {
  CefBrowserSettings s;
  // Websites that set no color of their own expect white.
  s.background_color = id == kPop ? 0 : id > 0 ? 0xFFFFFFFF : g.bg;
  return CefBrowserView::CreateBrowserView(new Client(id, mask), url, s, nullptr, ctx, new ViewDelegate(id));
}

class DevBoxDelegate : public CefPanelDelegate {
 public:
  CefSize GetPreferredSize(CefRefPtr<CefView>) override { 
    // The page keeps some room, however small the window gets.
    auto all = g.mid->GetSize();
    int most = (g.dock == "bottom" ? all.height : all.width) - 200, n = all.IsEmpty() ? g.dev_size : std::max(200, std::min(g.dev_size, most));
    return CefSize(n, n);
  }
 private:
  IMPLEMENT_REFCOUNTING(DevBoxDelegate);
};

// Shows the tools of the open tab beside or under its page, and nothing when it has none.
void PlaceDev() {
  if (!g.window || !g.mid || g.closing) return;
  auto it = g.tabs.find(g.active);
  bool on = it != g.tabs.end() && it->second.dev;
  if (!on && !g.dev_bar) return;
  if (!g.dev_bar) {
    g.dev_bar = MakeView(kDev, "glasstide://dev/");
    g.dev_box->AddChildViewAt(g.dev_bar, 0);
  }
  CefBoxLayoutSettings b;
  b.horizontal = g.dock != "bottom";
  b.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  g.mid->SetToBoxLayout(b)->SetFlexForView(g.content, 1);
  for (auto& [id, t] : g.tabs) if (t.dev && t.dev->IsVisible() != (on && id == g.active)) t.dev->SetVisible(on && id == g.active);
  g.dev_box->SetVisible(on);
  g.dev_box->InvalidateLayout();
  g.window->Layout();
}

bool HasDev(const Tab& t) { return t.dev || (t.browser && t.browser->GetHost()->HasDevTools()); }

void OpenDev(int tab, const string& what, CefPoint at) {
  auto it = g.tabs.find(tab);
  if (it == g.tabs.end() || !it->second.browser || !g.dev_stack) return;
  Tab& t = it->second;
  CefWindowInfo wi;
  CefBrowserSettings s;
  bool open = HasDev(t);
  t.dev_at = at;
  if (!open && g.dock != "window") {
    s.background_color = g.bg;
    // In the page's own context, so that what the tools fetch takes the same route.
    t.dev = CefBrowserView::CreateBrowserView(new DevClient(tab, what, true), "about:blank", s, nullptr, t.browser->GetHost()->GetRequestContext(), new ViewDelegate(0));
    t.dev->SetVisible(false);
    g.dev_stack->AddChildView(t.dev);
    PlaceDev();
  } else if (!t.dev && (!open || !at.IsEmpty())) {
    t.browser->GetHost()->ShowDevTools(wi, new DevClient(tab, what, false), s, at);
  }
  if (t.dev) t.dev->RequestFocus();
  if (!open || !t.dev_browser) return;
  if (!what.empty()) DevClient::Show(t.dev_browser->GetMainFrame(), what);
  if (t.dev) static_cast<DevClient*>(t.dev_browser->GetHost()->GetClient().get())->Look();
}

// Letting go of a docked view closes it, as with tabs.
void DropDev(int tab) {
  auto it = g.tabs.find(tab);
  if (it == g.tabs.end()) return;
  auto view = it->second.dev;
  it->second.dev = nullptr;
  DevClient::Hang(it->second);
  if (!view) { if (it->second.browser) it->second.browser->GetHost()->CloseDevTools(); return; }
  view->SetVisible(false);
  if (g.dev_stack) g.dev_stack->RemoveChildView(view);
  PlaceDev();
  if (tab == g.active && it->second.view) it->second.view->RequestFocus();
}

CefRefPtr<CefImage> Picture(const string& name) {
  std::ifstream f(FsPath(g.ui_dir + name), std::ios::binary);
  string png((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
  auto i = CefImage::CreateImage();
  return !png.empty() && i->AddPNG(1.0f, png.data(), png.size()) ? i : nullptr;
}

class WindowDelegate : public CefWindowDelegate {
 public:
  void OnWindowCreated(CefRefPtr<CefWindow> w) override {
    g.window = w;
    w->SetTitle("Lume");
    // lume.exe is CEF's own starter with Chromium's icon, so the window brings ours.
    if (auto i = Picture("/brand/lume-32.png")) w->SetWindowIcon(i);
    if (auto i = Picture("/brand/lume.png")) w->SetWindowAppIcon(i);
    w->SetBackgroundColor(g.bg);
    CefBoxLayoutSettings v;
    v.horizontal = false;
    v.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
    auto layout = w->SetToBoxLayout(v);
    g.row = CefPanel::CreatePanel(new RowDelegate);
    CefBoxLayoutSettings h;
    h.horizontal = true;
    h.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
    auto row = g.row->SetToBoxLayout(h);
    g.content = CefPanel::CreatePanel(new RowDelegate);
    g.content->SetToFillLayout();
    g.content->SetBackgroundColor(g.bg);
    g.mid = CefPanel::CreatePanel(new RowDelegate);
    g.mid->AddChildView(g.content);
    g.mid->SetToBoxLayout(h)->SetFlexForView(g.content, 1);
    g.dev_box = CefPanel::CreatePanel(new DevBoxDelegate);
    g.dev_box->SetBackgroundColor(g.bg);
    g.dev_stack = CefPanel::CreatePanel(new RowDelegate);
    g.dev_stack->SetToFillLayout();
    auto box = g.dev_box->SetToBoxLayout(v);
    g.dev_box->AddChildView(g.dev_stack);
    box->SetFlexForView(g.dev_stack, 1);
    g.dev_box->SetVisible(false);
    g.mid->AddChildView(g.dev_box);
    g.row->AddChildView(g.mid);
    row->SetFlexForView(g.mid, 1);
    g.bar = MakeView(kBar, "glasstide://bar/");
    g.bar->SetBackgroundColor(g.bg);
    w->AddChildView(g.bar);
    w->AddChildView(g.row);
    layout->SetFlexForView(g.row, 1);
    w->Show();
    g.pop = MakeView(kPop, "glasstide://pop/");
    g.pop->SetBackgroundColor(0);
    g.overlay = w->AddOverlayView(g.pop, CEF_DOCKING_MODE_CUSTOM, true);
    g.overlay->SetBounds(CefRect(0, 0, 1, 1));
    g.overlay->SetVisible(true);
    w->Activate();
    Emit({"window", "shown"});
  }
  void OnWindowDestroyed(CefRefPtr<CefWindow>) override {
    g.window = nullptr; g.bar = g.panel = g.pop = g.dev_bar = nullptr; g.overlay = nullptr;
    g.row = g.mid = g.content = g.dev_box = g.dev_stack = nullptr;
  }
  void OnWindowBoundsChanged(CefRefPtr<CefWindow> w, const CefRect& r) override {
    ApplyDrag();
    Emit({"bounds", S(r.width), S(r.height), w->IsMaximized() ? "1" : "0"});
  }
  bool CanClose(CefRefPtr<CefWindow>) override {
    if (!g.closing) {
      g.closing = true;
      Emit({"closing"});
      for (auto& [id, t] : std::map<int, Tab>(g.tabs))
        for (auto& b : {t.dev_browser, t.browser}) if (b) b->GetHost()->CloseBrowser(true);
      if (g.overlay) g.overlay->SetVisible(false);
      for (auto& v : {g.bar, g.panel, g.pop, g.dev_bar})
        if (v && v->GetBrowser()) v->GetBrowser()->GetHost()->CloseBrowser(true);
    }
    return true;
  }
  CefRect GetInitialBounds(CefRefPtr<CefWindow>) override { return CefRect(60, 40, 1360, 860); }
  CefSize GetMinimumSize(CefRefPtr<CefView>) override { return CefSize(480, 360); }
  bool IsFrameless(CefRefPtr<CefWindow>) override { return true; }
  cef_runtime_style_t GetWindowRuntimeStyle() override { return CEF_RUNTIME_STYLE_ALLOY; }
 private:
  IMPLEMENT_REFCOUNTING(WindowDelegate);
};

void Client::OnFullscreenModeChange(CefRefPtr<CefBrowser>, bool on) {
  if (!tab() || !g.window) return;
  g.bar->SetVisible(!on);
  if (g.panel) g.panel->SetVisible(!on && g.panel_w > 0);
  if (on) g.dev_box->SetVisible(false); else PlaceDev();
  g.window->SetFullscreen(on);
  Emit({"fullscreen", S(id_), on ? "1" : "0"});
}

// ---- the core's HTTPS client: Chromium's audited network stack --------------------------------

// Saves a download to disk instead of handing it to the core piece by piece.
class NetFile : public CefURLRequestClient {
 public:
  NetFile(int id, const string& path) : id_(id), out_(FsPath(path), std::ios::binary | std::ios::trunc) {}
  void OnRequestComplete(CefRefPtr<CefURLRequest> r) override {
    out_.close();
    auto resp = r->GetResponse();
    bool whole = r->GetRequestStatus() == UR_SUCCESS && !out_.fail();
    Emit({"net_done", S(id_), S(resp ? resp->GetStatus() : 0), whole ? "0" : "-1"});
    g.net.erase(id_);
  }
  void OnUploadProgress(CefRefPtr<CefURLRequest>, int64_t, int64_t) override {}
  void OnDownloadProgress(CefRefPtr<CefURLRequest>, int64_t got, int64_t) override {
    if (got - told_ > 1000000) { told_ = got; Emit({"net_got", S(id_), S(got)}); }
  }
  void OnDownloadData(CefRefPtr<CefURLRequest>, const void* d, size_t n) override { out_.write(static_cast<const char*>(d), n); }
  bool GetAuthCredentials(bool, const CefString&, int, const CefString&, const CefString&,
                          CefRefPtr<CefAuthCallback>) override { return false; }
 private:
  int id_;
  int64_t told_ = 0;
  std::ofstream out_;
  IMPLEMENT_REFCOUNTING(NetFile);
};

class Net : public CefURLRequestClient {
 public:
  explicit Net(int id) : id_(id) {}
  void OnRequestComplete(CefRefPtr<CefURLRequest> r) override {
    auto resp = r->GetResponse();
    Emit({"net_done", S(id_), S(resp ? resp->GetStatus() : 0), S(r->GetRequestError())});
    g.net.erase(id_);
  }
  void OnUploadProgress(CefRefPtr<CefURLRequest>, int64_t, int64_t) override {}
  void OnDownloadProgress(CefRefPtr<CefURLRequest>, int64_t, int64_t) override {}
  void OnDownloadData(CefRefPtr<CefURLRequest>, const void* d, size_t n) override {
    Emit({"net_data", S(id_), string(static_cast<const char*>(d), n)});
  }
  bool GetAuthCredentials(bool, const CefString&, int, const CefString&, const CefString&,
                          CefRefPtr<CefAuthCallback>) override { return false; }
 private:
  int id_;
  IMPLEMENT_REFCOUNTING(Net);
};

void Fetch(int id, const string& method, const string& url, const string& headers, const string& body) {
  auto r = CefRequest::Create();
  CefRequest::HeaderMap h;
  std::istringstream in(headers);
  for (string line; std::getline(in, line);) {
    auto at = line.find(": ");
    if (at != string::npos) h.insert({line.substr(0, at), line.substr(at + 2)});
  }
  CefRefPtr<CefPostData> post;
  if (!body.empty()) {
    post = CefPostData::Create();
    auto e = CefPostDataElement::Create();
    e->SetToBytes(body.size(), body.data());
    post->AddElement(e);
  }
  r->Set(url, method, post, h);
  r->SetFlags(UR_FLAG_DISABLE_CACHE | UR_FLAG_NO_RETRY_ON_5XX);
  // A separate in-memory profile: the core's requests never carry the person's cookies.
  static CefRefPtr<CefRequestContext> ctx = CefRequestContext::CreateContext(CefRequestContextSettings(), nullptr);
  g.net[id] = CefURLRequest::Create(r, new Net(id), ctx);
}

// ---- commands from the core ------------------------------------------------------------------

CefRefPtr<CefBrowserView> SurfaceView(const string& s) {
  return s == "bar" ? g.bar : s == "panel" ? g.panel : s == "pop" ? g.pop : s == "dev" ? g.dev_bar : nullptr;
}

void Run(Msg m) {
  if (m.empty() || g.closing) return;
  const string& c = m[0];
  auto arg = [&](size_t i) -> const string& { static const string none; return i < m.size() ? m[i] : none; };
  auto b = TabBrowser(arg(1));
  // The filter thread should know that the person, and not the page, moves this tab.
  if (c == "tab_new" || c == "nav" || c == "back" || c == "forward" || c == "reload") g_requests.Push(Pack({"own", arg(1)}));

  if (c == "ui") {
    CefRefPtr<CefBrowser> to;
    if (arg(1).rfind("tab:", 0) == 0) to = TabBrowser(arg(1).substr(4));
    else if (auto v = SurfaceView(arg(1))) to = v->GetBrowser();
    // Never run core messages inside a website.
    if (to && Internal(to->GetMainFrame()->GetURL().ToString()))
      to->GetMainFrame()->ExecuteJavaScript("window.__core&&window.__core(" + arg(2) + ")", "", 0);
  } else if (c == "mask_new") {  // identity, proxy, languages, then target, method and parameters of each step
    CefRequestContextSettings rs;
    auto ctx = CefRequestContext::CreateContext(rs, nullptr);
    ctx->RegisterSchemeHandlerFactory(kScheme, "", new SchemeFactory);
    CefString err;
    auto set = [&](const char* name, std::function<void(CefRefPtr<CefValue>)> fill) {
      auto v = CefValue::Create();
      fill(v);
      if (ctx->SetPreference(name, v, err)) return true;
      fprintf(stderr, "lume: %s: %s\n", name, err.ToString().c_str());
      return false;
    };
    bool ok = set("webrtc.ip_handling_policy", [](auto v) { v->SetString("disable_non_proxied_udp"); }) &&
              set("net.network_prediction_options", [](auto v) { v->SetInt(2); }) &&  // no guessing, so no early lookups
              set("intl.accept_languages", [&](auto v) { v->SetString(arg(3)); });
    if (!arg(2).empty()) ok &= set("proxy", [&](auto v) {
      auto d = CefDictionaryValue::Create();
      d->SetString("mode", "fixed_servers");
      d->SetString("server", arg(2));
      d->SetString("bypass_list", "<-loopback>");  // not even this computer is reached around it
      v->SetDictionary(d);
    });
    if (!ok) return;  // no identity: its tabs are refused below
    auto& k = g.masks[static_cast<int>(N(arg(1)))];
    k.ctx = ctx;
    for (size_t i = 4; i + 2 < m.size(); i += 3) k.steps.push_back({arg(i)[0], arg(i + 1), arg(i + 2)});
  } else if (c == "tor") {  // program, settings file
    RunTor(arg(1), arg(2), [] { Emit({"tor_end"}); });
  } else if (c == "tor_stop") { StopTor();
  } else if (c == "helper") {  // our name for it, program, arguments
    RunHelper(arg(1), {m.begin() + 2, m.end()}, [id = arg(1)](const string& s) { Emit({"helper", id, s}); }, [id = arg(1)](int code) { Emit({"helper_end", id, S(code)}); });
  } else if (c == "helper_stop") { StopHelper(arg(1));
  } else if (c == "system") { OpenSystemPage(arg(1));
  } else if (c == "default") {
    if (arg(1) == "set") ChooseStandardBrowser();
    else Emit({"default", "look", IsStandardBrowser()});
  } else if (c == "chrome" && arg(1) == "look") { Emit({"chrome", "look", ChromeDir()});
  } else if (c == "chrome" && arg(1) == "copy") {  // a profile of Chrome's, and where the copies go
    std::thread([from = arg(2), to = arg(3)] { Emit({"chrome", "copied", CopyChrome(from, to)}); }).detach();
  } else if (c == "tab_new") {  // id, url, sealed, identity
    if (!g.content) return;
    int id = static_cast<int>(N(arg(1)));
    CefRefPtr<CefRequestContext> ctx;
    int mask = static_cast<int>(N(arg(4)));
    if (mask) {
      // Never an ordinary tab in place of a masked one.
      if (!g.masks.count(mask)) { Emit({"tab_done", S(id)}); return; }
      ctx = g.masks[mask].ctx;
    } else if (arg(3) == "1") {
      // A sealed tab gets its own in-memory profile that disappears with it.
      CefRequestContextSettings rs;
      ctx = CefRequestContext::CreateContext(rs, nullptr);
      ctx->RegisterSchemeHandlerFactory(kScheme, "", new SchemeFactory);
      NoGuessing(ctx);
    }
    { std::lock_guard<std::mutex> l(g_top_mu); g_top[id] = arg(2); }
    auto& t = g.tabs[id];
    t.id = id;
    t.sealed = arg(3) == "1";
    t.mask = mask;
    if (mask) t.first = arg(2);
    t.view = MakeView(id, mask ? "" : arg(2), ctx, mask);
    t.view->SetVisible(false);
    g.content->AddChildView(t.view);
  } else if (c == "tab_show") {
    int id = static_cast<int>(N(arg(1)));
    auto it = g.tabs.find(id);
    if (it == g.tabs.end() || !g.content) return;
    for (auto& [k, t] : g.tabs) if (t.view && k != id && t.view->IsVisible()) t.view->SetVisible(false);
    it->second.view->SetVisible(true);
    g.active = id;
    ApplyDrag();
    PlaceDev();
    g.content->Layout();
    if (arg(2) == "1") it->second.view->RequestFocus();
  } else if (c == "tab_close") {
    auto it = g.tabs.find(static_cast<int>(N(arg(1))));
    if (it == g.tabs.end()) return;
    if (HasDev(it->second)) DropDev(it->first);
    // Letting go of the view is what closes a tab. CloseBrowser() would close the whole window.
    auto view = it->second.view;
    it->second.view = nullptr;
    if (g.active == it->first) g.active = 0;
    if (view) { view->SetVisible(false); if (g.content) g.content->RemoveChildView(view); }
  } else if (c == "nav") {
    if (b) b->GetMainFrame()->LoadURL(arg(2));
  } else if (c == "back") { if (b) b->GoBack();
  } else if (c == "forward") { if (b) b->GoForward();
  } else if (c == "reload") { if (b) { if (arg(2) == "1") b->ReloadIgnoreCache(); else b->Reload(); }
  } else if (c == "stop") { if (b) b->StopLoad();
  } else if (c == "mute") { if (b) b->GetHost()->SetAudioMuted(arg(2) == "1");
  } else if (c == "zoom") { if (b) b->GetHost()->SetZoomLevel(std::strtod(arg(2).c_str(), nullptr));
  } else if (c == "find") { if (b) { if (arg(2).empty()) b->GetHost()->StopFinding(true); else b->GetHost()->Find(arg(2), arg(3) != "0", false, arg(4) == "1"); }
  } else if (c == "folder") {  // the tab that asks, where to start
    class Picked : public CefRunFileDialogCallback {
      void OnFileDialogDismissed(const std::vector<CefString>& paths) override { if (!paths.empty()) Emit({"folder", paths[0].ToString()}); }
      IMPLEMENT_REFCOUNTING(Picked);
    };
    if (!b || !g.window) return;
    void* owner = reinterpret_cast<void*>(g.window->GetWindowHandle());
    if (PickFolder(owner, "Choose where to save files", arg(2), [](const string& path) { Emit({"folder", path}); })) return;
    b->GetHost()->RunFileDialog(FILE_DIALOG_OPEN_FOLDER, "Choose where to save files", arg(2), {}, new Picked);
  } else if (c == "print") { if (b) b->GetHost()->Print();
  } else if (c == "devtools") {  // tab, "toggle", "open" or "close", panel to show
    int id = static_cast<int>(N(arg(1)));
    if (!b) return;
    if (arg(2) == "close" || (arg(2) == "toggle" && HasDev(g.tabs[id]))) DropDev(id); else OpenDev(id, arg(3));
  } else if (c == "dev_dock") {  // right, bottom or window; size
    bool move = arg(1) != g.dock && (arg(1) == "window" || g.dock == "window");
    g.dock = arg(1);
    g.dev_size = static_cast<int>(N(arg(2)));
    if (!move) { PlaceDev(); return; }
    std::vector<int> open;
    for (auto& [id, t] : g.tabs) if (t.dev_browser) open.push_back(id);
    for (int id : open) DropDev(id);
    // They close in their own time, and only then can they open in the other place.
    if (std::count(open.begin(), open.end(), g.active)) CefPostDelayedTask(TID_UI, base::BindOnce([](int id) { OpenDev(id, ""); }, g.active), 300);
  } else if (c == "windows_free") { g.windows_free = arg(1) == "1";
  } else if (c == "tell") {  // from the filter thread to the core
    Emit(Msg(m.begin() + 1, m.end()));
  } else if (c == "download") { if (b) b->GetHost()->StartDownload(arg(2));
  } else if (c == "focus") {
    auto it = g.tabs.find(static_cast<int>(N(arg(1))));
    if (it != g.tabs.end() && it->second.view) {
      it->second.view->RequestFocus();
      if (b) b->GetHost()->SetFocus(true);
    }
  } else if (c == "cdp") {  // tab, id, method, params json
    if (!b) return;
    CefRefPtr<CefDictionaryValue> d;
    if (auto v = CefParseJSON(arg(4), JSON_PARSER_RFC)) d = v->GetDictionary();
    b->GetHost()->ExecuteDevToolsMethod(static_cast<int>(N(arg(2))), arg(3), d);
  } else if (c == "layout") {  // bar height, panel width, background argb
    if (!g.window) return;
    g.bar_h = static_cast<int>(N(arg(1)));
    int pw = static_cast<int>(N(arg(2)));
    if (!arg(3).empty()) {
      g.bg = static_cast<uint32_t>(N(arg(3)));
      g.window->SetBackgroundColor(g.bg);
      g.content->SetBackgroundColor(g.bg);
    }
    if (pw > 0 && !g.panel) {
      g.panel_w = pw;
      g.panel = MakeView(kPanel, "glasstide://panel/");
      g.row->AddChildView(g.panel);
    }
    g.panel_w = pw;
    if (g.panel) { g.panel->SetVisible(pw > 0); g.panel->InvalidateLayout(); }
    g.bar->InvalidateLayout();
    g.window->Layout();
    ApplyDrag();
  } else if (c == "pop") {  // x, y, w, h, focus; w = 0 hides
    if (!g.window) return;
    int w = static_cast<int>(N(arg(3)));
    if (w <= 0) {
      // Parked, not hidden: showing it again would pull the cursor out of the address bar.
      g.overlay->SetBounds(CefRect(0, 0, 1, 1));
      ApplyDrag();
      if (g.focused == kPop) {
        g.window->Activate();
        auto it = g.tabs.find(g.active);
        if (it != g.tabs.end() && it->second.view) it->second.view->RequestFocus();
      }
      return;
    }
    if (!g.overlay) return;
    g.overlay->SetBounds(CefRect(static_cast<int>(N(arg(1))), static_cast<int>(N(arg(2))), w, static_cast<int>(N(arg(4)))));
    ApplyDrag();
    if (arg(5) == "1" && g.focused != kPop) g.pop->RequestFocus();
  } else if (c == "focus_ui") {
    // Asking again for a keyboard it has would drop keys on the way.
    if (arg(1) == "pop" && g.focused == kPop) return;
    if (auto v = SurfaceView(arg(1))) { if (g.focused == kPop) g.window->Activate(); v->RequestFocus(); }
  } else if (c == "win") {
    if (!g.window) return;
    if (arg(1) == "min") g.window->Minimize();
    else if (arg(1) == "max") { if (g.window->IsMaximized()) g.window->Restore(); else g.window->Maximize(); }
    else if (arg(1) == "full") g.window->SetFullscreen(!g.window->IsFullscreen());
    else if (arg(1) == "title") g.window->SetTitle(arg(2));
    else if (arg(1) == "close") g.window->Close();
  } else if (c == "dl_accept") {
    auto it = g.dl_begin.find(static_cast<int>(N(arg(1))));
    if (it != g.dl_begin.end()) { it->second->Continue(NativePath(arg(2)), arg(3) == "1"); g.dl_begin.erase(it); }
  } else if (c == "dl_cancel") {
    int id = static_cast<int>(N(arg(1)));
    g.dl_cancel.insert(id);
    g.dl_begin.erase(id);
    if (g.dl_live.count(id)) g.dl_live[id]->Cancel();
  } else if (c == "dl_pause" || c == "dl_resume") {
    int id = static_cast<int>(N(arg(1)));
    if (g.dl_live.count(id)) { if (c == "dl_pause") g.dl_live[id]->Pause(); else g.dl_live[id]->Resume(); }
  } else if (c == "perm") {
    int id = static_cast<int>(N(arg(1)));
    bool ok = arg(2) == "1";
    if (g.perms.count(id)) { g.perms[id]->Continue(ok ? CEF_PERMISSION_RESULT_ACCEPT : CEF_PERMISSION_RESULT_DENY); g.perms.erase(id); }
    if (g.media.count(id)) { auto& p = g.media[id]; if (ok) p.first->Continue(p.second); else p.first->Cancel(); g.media.erase(id); }
  } else if (c == "net") {  // id, method, url, headers ("K: V\n" lines), body
    Fetch(static_cast<int>(N(arg(1))), arg(2), arg(3), arg(4), arg(5));
  } else if (c == "net_form") {  // id, url, headers, "name=value", media type, base64 recording
    auto audio = CefBase64Decode(arg(6));
    string raw(audio ? audio->GetSize() : 0, 0);
    if (audio) audio->GetData(raw.data(), raw.size(), 0);
    const string mark = "glasstide-form-7f3a9c51", eq = arg(4), type = arg(5).substr(0, arg(5).find(';'));
    auto cut = eq.find('=');
    string body = "--" + mark + "\r\nContent-Disposition: form-data; name=\"" + eq.substr(0, cut) + "\"\r\n\r\n" + eq.substr(cut + 1) +
                  "\r\n--" + mark + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.webm\"\r\nContent-Type: " + type +
                  "\r\n\r\n" + raw + "\r\n--" + mark + "--\r\n";
    Fetch(static_cast<int>(N(arg(1))), "POST", arg(2), arg(3) + "Content-Type: multipart/form-data; boundary=" + mark + "\n", body);
  } else if (c == "net_file") {  // id, url, path
    int id = static_cast<int>(N(arg(1)));
    auto r = CefRequest::Create();
    r->SetURL(arg(2));
    r->SetFlags(UR_FLAG_DISABLE_CACHE | UR_FLAG_NO_RETRY_ON_5XX);
    g.net[id] = CefURLRequest::Create(r, new NetFile(id, arg(3)), nullptr);
  } else if (c == "install") {  // installer to run once everything has closed, "1" to open again after
    g.install = arg(1); g.reopen = arg(2) == "1";
  } else if (c == "lead") {  // answered only when this window gets the job
    if (!g.lead && HoldFile(g.root + "/update.lock")) { g.lead = true; Emit({"lead"}); }
  } else if (c == "quit_others") {  // for an update: remember every open window, then close the others
    auto others = OtherOpenAccounts();
    { std::ofstream out(FsPath(g.root + "/reopen")); out << g.account << "\n"; for (auto& id : others) out << id << "\n"; }
    for (auto& id : others) OpenAccount(id, true);
  } else if (c == "account_open") {
    if (AccountExists(arg(1))) OpenAccount(arg(1));
  } else if (c == "account_remove") {
    Emit({"account_gone", RemoveAccount(arg(1)) ? "1" : "0"});
  } else if (c == "net_cancel") {
    auto it = g.net.find(static_cast<int>(N(arg(1))));
    if (it != g.net.end()) it->second->Cancel();
  } else if (c == "filter") {  // passed on to the filter thread, in order with requests
    g_requests.Push(Pack(Msg(m.begin() + 1, m.end())));
  } else if (c == "speak") { Speak(arg(1), static_cast<int>(N(arg(2))), static_cast<int>(N(arg(3))));
  } else if (c == "hush") { Hush();
  } else if (c == "copy") { CopyText(arg(1));
  } else if (c == "copy_secret") { CopySecret(arg(1));
  } else if (c == "copy_wipe") { WipeSecret();
  } else if (c == "reveal") { OpenInFiles(arg(1));
  } else if (c == "chrome_page") {  // chrome://extensions and friends need Chromium's own window
    CefWindowInfo wi;
    wi.runtime_style = CEF_RUNTIME_STYLE_CHROME;
    CefBrowserSettings s;
    CefBrowserHost::CreateBrowser(wi, nullptr, arg(1), s, nullptr, nullptr);
  } else if (c == "clear_data") {
    CefCookieManager::GetGlobalManager(nullptr)->DeleteCookies("", "", nullptr);
    CefRequestContext::GetGlobalContext()->ClearHttpCache(nullptr);
  }
}

// ---- bridge functions called from core threads -----------------------------------------------

int64_t NextEvent(int64_t ms, const uint8_t** p) { static thread_local string held; return g_events.Pop(ms, p, held); }
int64_t NextRequest(int64_t ms, const uint8_t** p) { static thread_local string held; return g_requests.Pop(ms, p, held); }
void Send(const uint8_t* p, size_t n) {
  Msg m = Unpack(p, n);
  // Straight to its own thread, so that a last save still happens while the window closes.
  if (!m.empty() && m[0].rfind("vault_", 0) == 0) { g_vault.Push(string(reinterpret_cast<const char*>(p), n)); return; }
  // The core sends "scan" and the scanner takes it from here, without a stop at the window's thread.
  if (!m.empty() && m[0] == "scan") { g_files.Push(string(reinterpret_cast<const char*>(p), n)); return; }
  CefPostTask(TID_UI, base::BindOnce(&Run, m));
}
int64_t NextFile(int64_t ms, const uint8_t** p) { static thread_local string held; return g_files.Pop(ms, p, held); }
int64_t SystemOpinion(const uint8_t* path, size_t n, uint8_t* out, size_t cap) {
  const string s = Opinion(string(reinterpret_cast<const char*>(path), n));
  if (s.size() > cap) return -1;
  memcpy(out, s.data(), s.size());
  return static_cast<int64_t>(s.size());
}
// The encrypted details. One request at a time, on a thread that may wait for the person.
void VaultThread() {
  const uint8_t* p;
  string held;
  for (int64_t n; (n = g_vault.Pop(60000, &p, held)) >= 0;) {
    if (n == 0) continue;
    Msg m = Unpack(p, static_cast<size_t>(n));
    m.resize(3);
    const string op = m[0].substr(6);
    VaultAnswer a;
    if (op == "lock") { VaultLock(); continue; }
    if (op == "peek") a = VaultPeek(m[1]);
    else if (op == "make") a = VaultMake(m[1], m[2]);
    else if (op == "open") a = VaultOpen(m[1], m[2]);
    else if (op == "save") a = VaultSave(m[1], m[2]);
    else if (op == "drop") a = VaultDrop(m[1], m[2]);
    else if (op == "code") a = VaultNewCode(m[1]);
    else if (op == "erase") a = VaultErase(m[1]);
    Msg out = {"vault", op, a.status, a.lock, a.text, a.code};
    out.insert(out.end(), a.dropped.begin(), a.dropped.end());
    Emit(out);
  }
  VaultLock();
}
void Verdict(uint64_t id, int32_t code, const uint8_t* t, size_t n) {
  Held h;
  {
    std::lock_guard<std::mutex> l(g_held_mu);
    auto it = g_held.find(id);
    if (it == g_held.end()) return;
    h = it->second;
    g_held.erase(it);
  }
  string text(reinterpret_cast<const char*>(t), n);
  // 0 allow, 1 allow with the privacy signal, 2 block, 3 load this address instead
  if (code == 2) {
    Emit({"blocked", S(h.tab), h.request->GetURL().ToString(), text, h.nav ? "1" : "0"});
    h.callback->Cancel();
    return;
  }
  if (code == 1 && !h.masked) h.request->SetHeaderByName("Sec-GPC", "1", true);
  if (code == 3) h.request->SetURL(text);
  h.callback->Continue();
}
const kh_api kApi = {NextEvent, NextRequest, Send, Verdict, Protect, NextFile, SystemOpinion};

// ---- app -------------------------------------------------------------------------------------

// The address or file Lume was asked to open. A line handed over by a second start on Windows ends in a
// zero, which --single-argument takes along with the address.
string AskedFor(CefRefPtr<CefCommandLine> c) {
  CefCommandLine::ArgumentList a;
  c->GetArguments(a);
  const string s = a.empty() ? "" : a[0].ToString();
  return s.substr(0, s.find('\0'));
}

class LumeApp : public CefApp, public CefBrowserProcessHandler {
 public:
  CefRefPtr<CefBrowserProcessHandler> GetBrowserProcessHandler() override { return this; }
  void OnRegisterCustomSchemes(CefRawPtr<CefSchemeRegistrar> r) override {
    r->AddCustomScheme(kScheme, CEF_SCHEME_OPTION_STANDARD | CEF_SCHEME_OPTION_SECURE |
                                    CEF_SCHEME_OPTION_DISPLAY_ISOLATED |
                                    CEF_SCHEME_OPTION_CORS_ENABLED | CEF_SCHEME_OPTION_FETCH_ENABLED);
  }
  void OnBeforeCommandLineProcessing(const CefString& type, CefRefPtr<CefCommandLine> c) override {
    if (!type.empty()) return;
    // Internal pages share one renderer instead of four.
    c->AppendSwitch("process-per-site");
    // Quiet the background work a lean browser does not need.
    for (auto s : {"disable-background-networking", "disable-component-update", "disable-domain-reliability",
                   "disable-breakpad", "no-pings", "no-default-browser-check", "no-first-run"})
      c->AppendSwitch(s);
    c->AppendSwitchWithValue("autoplay-policy", "document-user-activation-required");
    string off = c->GetSwitchValue("disable-features").ToString();
    c->AppendSwitchWithValue("disable-features", (off.empty() ? "" : off + ",") +
        "OptimizationHints,MediaRouter,InterestFeedContentSuggestions,Translate,GlobalMediaControls");
    string on = c->GetSwitchValue("enable-features").ToString();
    c->AppendSwitchWithValue("enable-features", (on.empty() ? "" : on + ",") +
        "IntensiveWakeUpThrottling:grace_period_seconds/10,FreezingOnBatterySaver,PartitionedCookies");
  }
  void OnContextInitialized() override {
    CefRegisterSchemeHandlerFactory(kScheme, "", new SchemeFactory);
    // Chromium's own form memory writes what people type to a plain file. Ours is encrypted, so it is off.
    for (const char* name : {"autofill.profile_enabled", "autofill.credit_card_enabled", "credentials_enable_service"}) {
      CefRefPtr<CefValue> off = CefValue::Create();
      off->SetBool(false);
      CefString why;
      auto all = CefRequestContext::GetGlobalContext();
      if (!all->CanSetPreference(name) || !all->SetPreference(name, off, why)) LOG(ERROR) << "Could not turn off " << name << " " << why.ToString();
    }
    NoGuessing(CefRequestContext::GetGlobalContext());
    CefWindow::CreateTopLevelWindow(new WindowDelegate);
  }
  bool OnAlreadyRunningAppRelaunch(CefRefPtr<CefCommandLine> c, const CefString&) override {
    if (c->HasSwitch("close-account")) {  // another account's window is about to update Lume
      g.install.clear();
      if (g.window) g.window->Close();
      return true;
    }
    Emit({"relaunch", AskedFor(c)});
    if (g.window) {
      if (g.window->IsMinimized()) g.window->Restore();
      g.window->BringToTop();
      g.window->Activate();
    }
    return true;
  }
 private:
  IMPLEMENT_REFCOUNTING(LumeApp);
};

}  // namespace

int LumeRun(const CefMainArgs& args, void* sandbox) {
  CefRefPtr<LumeApp> app = new LumeApp;
  int code = CefExecuteProcess(args, app, sandbox);
  if (code >= 0) return code;

  auto cl = CefCommandLine::CreateCommandLine();
#if defined(_WIN32)
  cl->InitFromString(::GetCommandLineW());
#else
  cl->InitFromArgv(args.argc, args.argv);
#endif
  string dir = ExeDir();
  g.root = cl->HasSwitch("profile") ? cl->GetSwitchValue("profile").ToString() : DataDir();
  g.pass.push_back("--profile=" + g.root);  // said outright, so that no window goes looking for old folders
  for (auto s : {"ui", "update-feed"})
    if (cl->HasSwitch(s)) g.pass.push_back("--" + string(s) + "=" + cl->GetSwitchValue(s).ToString());
  if (cl->HasSwitch("no-sandbox")) g.pass.push_back("--no-sandbox");
  std::vector<string> more;
  g.account = PickAccount(cl->GetSwitchValue("account").ToString(), more);
  const string data = AccountDir(g.account);
  std::error_code made;
  std::filesystem::create_directories(FsPath(data), made);
  if (cl->HasSwitch("close-account")) {
    if (cl->GetSwitchValue("account").ToString() != g.account || !AccountOpen(g.account)) return 0;  // already gone
  } else {
    HoldFile(data + "/open.lock");
    std::ofstream(FsPath(g.root + "/last-account")) << g.account;
  }
  g.ui_dir = cl->HasSwitch("ui") ? cl->GetSwitchValue("ui").ToString() : dir + "/ui";

  CefSettings s;
  s.no_sandbox = !sandbox && NoSandboxWanted(cl->HasSwitch("no-sandbox"));
  CefString(&s.root_cache_path) = data + "/engine";
  CefString(&s.cache_path) = data + "/engine/Default";
  s.persist_session_cookies = true;
  s.background_color = 0;  // each surface sets its own; the floating one stays clear
  s.log_severity = LOGSEVERITY_ERROR;
  // First in the queue, so that the core knows its folders before the window reports in.
  Emit({"account", g.root, g.account});
  Emit({"hello", data, DownloadsDir(), g.ui_dir, AskedFor(cl), kPlatform,
        cl->GetSwitchValue("update-feed").ToString()});
  Emit({"engine", MAKE_STRING(CHROME_VERSION_MAJOR), MAKE_STRING(CHROME_VERSION_MAJOR) "." MAKE_STRING(CHROME_VERSION_MINOR) "." MAKE_STRING(CHROME_VERSION_BUILD) "." MAKE_STRING(CHROME_VERSION_PATCH)});
  MarkRunning();
  if (!CefInitialize(args, s, app, sandbox)) return CefGetExitCode();

  SweepRemoved();
  for (auto& id : more) OpenAccount(id);

  auto bind = reinterpret_cast<void (*)(uint64_t)>(CoreSymbol("kl_bind"));
  auto core = reinterpret_cast<void (*)()>(CoreSymbol("kl_core"));
  auto filter = reinterpret_cast<void (*)()>(CoreSymbol("kl_filter"));
  auto scan = reinterpret_cast<void (*)()>(CoreSymbol("kl_scan"));
  if (!bind || !core || !filter || !scan) { fprintf(stderr, "lume: the core library is missing\n"); return 2; }
  bind(reinterpret_cast<uint64_t>(&kApi));
  std::thread ct([core] { core(); }), ft([filter] { filter(); }), st([scan] { StepBack(); scan(); }), vt(VaultThread);
  CefRunMessageLoop();
  g_events.Close();
  g_requests.Close();
  g_files.Close();
  ct.join();
  ft.join();
  st.join();
  g_vault.Close();
  vt.join();
  { std::lock_guard<std::mutex> l(g_held_mu); g_held.clear(); }
  g.net.clear(); g.perms.clear(); g.media.clear(); g.dl_begin.clear(); g.dl_live.clear(); g.tabs.clear(); g.masks.clear();
  StopTor();
  StopHelper("");
  CefShutdown();
  // While another account is open its files are in use. That window takes over and installs it later.
  if (!g.install.empty() && (g.reopen || OtherOpenAccounts().empty())) RunInstaller(g.install, g.reopen);
  return 0;
}
