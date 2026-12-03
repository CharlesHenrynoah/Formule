"""Service HTTP local. Le front JavaScript ne parle pas à Strands directement."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from formule_harness.agent import bind, decide, load_env, prefer_ipv4

PORT = 4007


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        print(f"[harness] {self.address_string()} {fmt % args}")

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?", 1)[0] != "/health":
            self._send(404, {"code": "not_found"})
            return
        self._send(200, {"ok": True, "engine": "strands-harness", "language": "python"})

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path not in {"/bind", "/decide"}:
            self._send(404, {"code": "not_found"})
            return
        length = int(self.headers.get("content-length") or 0)
        try:
            incoming = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            self._send(400, {"code": "json", "message": "corps illisible"})
            return
        prompt = str(incoming.get("prompt") or "")
        try:
            if path == "/decide":
                objectives = incoming.get("objectives") if isinstance(incoming.get("objectives"), list) else []
                notes = [str(x) for x in incoming.get("notes") or [] if isinstance(x, str)]
                self._send(200, decide(prompt, objectives, notes))
                return
            requirements = incoming.get("requirements") if isinstance(incoming.get("requirements"), list) else []
            datasets = incoming.get("datasets") if isinstance(incoming.get("datasets"), list) else []
            self._send(200, bind(prompt, requirements, datasets))
        except Exception as exc:  # le modèle ou le réseau — pas un veto d'intention
            self._send(503, {"code": "harness", "message": str(exc)[:300]})


def main() -> None:
    prefer_ipv4()
    load_env()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"[harness] prêt sur http://127.0.0.1:{PORT}", flush=True)
    server.serve_forever()
