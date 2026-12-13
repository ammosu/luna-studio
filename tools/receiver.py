"""Tiny localhost receiver: browser JS POSTs PNG bytes to /save?name=xxx.png -> parts/xxx.png"""
import http.server, os, re, sys, urllib.parse
OUT = sys.argv[1] if len(sys.argv) > 1 else "parts"
os.makedirs(OUT, exist_ok=True)
class H(http.server.BaseHTTPRequestHandler):
    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "https://aistudio.google.com")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.end_headers()
    def do_POST(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        name = re.sub(r"[^\w.-]", "_", q.get("name", ["x.png"])[0])
        data = self.rfile.read(int(self.headers["Content-Length"]))
        open(os.path.join(OUT, name), "wb").write(data)
        print("saved", name, len(data), flush=True)
        self.send_response(200); self.cors(); self.end_headers(); self.wfile.write(b"ok")
http.server.ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
