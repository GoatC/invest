"""Serves ios/tests/look/index.html for every path, as the site answers each of its pages (ios/tests/look.sh)."""
import http.server
import pathlib
import sys

PAGE = (pathlib.Path(__file__).parent / "index.html").read_bytes()


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/favicon"):
            self.send_response(404)
            self.end_headers()
            return
        if self.path.startswith("/api/native/v1/boot"):
            # Boots with nothing native: the look run shows the web pages.
            body = b'{"v":1,"version":"look","tabs":[],"screens":[],"available":[]}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler).serve_forever()
