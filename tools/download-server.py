"""A small site with every common kind of download, for trying them out. Usage: download-server.py [port]"""
import http.server, io, sys, time, zipfile

z = io.BytesIO()
with zipfile.ZipFile(z, "w") as f: f.writestr("hello.txt", "hello " * 5000)
ZIP, PDF, EXE = z.getvalue(), b"%PDF-1.4\n%%EOF\n", b"MZ" + bytes(4000)
PAGE = """<!doctype html><title>Files</title>
<a id=plain href=/plain.zip>plain</a> <a id=blank target=_blank href=/blank.zip>new tab</a>
<a id=noopener target=_blank rel=noopener href=/noopener.zip>new tab, no opener</a>
<a id=attr download=attr.txt href=/text>download attribute</a> <a id=moved href=/moved>redirect</a>
<a id=exe href=/setup.exe>program</a> <a id=pdf href=/paper.pdf>pdf</a>
<form method=post action=/posted><button id=post>post</button></form>
<button id=blob onclick="const a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob(['made here']));a.download='blob.txt';a.click()">blob</button>
<button id=late onclick="setTimeout(()=>location.href='/late.zip',1500)">later</button>
<button id=win onclick="window.open('/win.zip')">window.open</button>
<button id=frame onclick="const f=document.createElement('iframe');f.src='/frame.zip';f.hidden=true;document.body.append(f)">frame</button>
<a id=slow target=_blank href=/slow.zip>slow, in a new tab</a>"""

class Site(http.server.BaseHTTPRequestHandler):
    def give(self, body, kind, name=None, slow=False):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        if name: self.send_header("Content-Disposition", f'attachment; filename="{name}"')
        self.end_headers()
        if not slow: return self.wfile.write(body)
        for i in range(0, len(body), len(body) // 8 + 1):
            self.wfile.write(body[i:i + len(body) // 8 + 1]); self.wfile.flush(); time.sleep(0.5)

    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/": self.give(PAGE.encode(), "text/html")
        elif p == "/moved":
            self.send_response(302); self.send_header("Location", "/moved.zip"); self.send_header("Content-Length", "0"); self.end_headers()
        elif p == "/text": self.give(b"plain words\n" * 50, "text/plain")
        elif p == "/setup.exe": self.give(EXE, "application/octet-stream", "setup.exe")
        elif p == "/paper.pdf": self.give(PDF, "application/pdf", "paper.pdf")
        elif p.endswith(".zip"): self.give(ZIP, "application/zip", p[1:], p == "/slow.zip")
        else: self.send_error(404)

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self.give(ZIP, "application/zip", "posted.zip")

    def log_message(self, *a): pass

http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8399), Site).serve_forever()
