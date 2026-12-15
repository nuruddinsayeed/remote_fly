"""OpenAI-compatible stand-in that plans search, face and approach for
whatever the instruction names ("approach the backpack" -> backpack). A
repair message that says which name to use gets a plan with that name."""
import json, re, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

def plan_for(what):
    return {"understood": f"Find the {what} and approach it", "cannot_do": "", "steps": [
        {"skill": "rotate_search", "params": {"total_deg": 360, "target_class": what}, "why": "find it"},
        {"skill": "face_target", "params": {"target_class": what}, "why": "nose on it"},
        {"skill": "approach", "params": {"target_class": what, "standoff_m": 1.5}, "why": "close in"}]}

class H(BaseHTTPRequestHandler):
    def _send(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        self._send({"data": [{"id": "fake"}]})
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0)); body = json.loads(self.rfile.read(n) or b"{}")
        msgs = body["messages"]; last = msgs[-1]["content"]
        if "single word" in last:
            text = "ready"
        else:
            m = re.search(r"use '([a-z ]+)', not", last)
            if m:
                what = m.group(1)
            else:
                first = next(x["content"] for x in msgs if x["role"] == "user")
                what = re.search(r"approach the ([a-zA-Z ]+)$", first.strip()).group(1)
            text = json.dumps(plan_for(what))
        self._send({"choices": [{"message": {"content": text}, "finish_reason": "stop"}], "usage": {}})
    def log_message(self, *a): pass

HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
