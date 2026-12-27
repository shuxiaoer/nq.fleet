"""Serve .fleet/ontology with no-cache headers (dashboard / ontology / deck).

    python3 fleet/serve_cockpit.py
    # http://127.0.0.1:8092/{dashboard,ontology,deck}.html
"""
from __future__ import annotations

import functools
import http.server
import socketserver
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / ".fleet" / "ontology"


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:  # quiet
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> int:
    with Server(("127.0.0.1", 8092), functools.partial(Handler, directory=str(ROOT))) as httpd:
        print(f"serving {ROOT} on http://127.0.0.1:8092", flush=True)
        httpd.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
