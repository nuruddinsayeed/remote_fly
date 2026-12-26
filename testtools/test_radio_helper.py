"""The radio helper (radio/remotefly_radio.py) against a pretend radio and a
pretend browser: what goes through, who is let in, and what happens when
somebody goes away.

    python3 -I test_radio_helper.py          about 15 s; needs nothing but Python

GitHub runs it on Windows, Mac and Linux (.github/workflows/radio.yml).
Most of it runs on ports of its own. The last part starts the program as a
user does, on its real port, and is left out if that is in use.
"""
import atexit, base64, contextlib, importlib.util, io, json, os, signal, socket, struct, subprocess, sys, threading, time
from pathlib import Path

sys.dont_write_bytecode = True       # nothing is left beside the program
HELPER = Path(__file__).resolve().parent.parent / "radio" / "remotefly_radio.py"
SITE = "https://fly.example.org"
bad = []


def ok(cond, what, detail=""):
    print(f"  {'ok  ' if cond else 'FAIL'} {what}" + ("" if cond else f"\n       {detail}"))
    if not cond:
        bad.append(what)


def free_port(kind=socket.SOCK_STREAM):
    with socket.socket(socket.AF_INET, kind) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Helper:
    """The program in a thread of this process, so that its clock and its
    ports can be set."""

    def __init__(self, *argv):
        spec = importlib.util.spec_from_file_location("radio_helper", HELPER)
        self.m = m = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(m)
        self.page_port = m.PAGE_PORT = free_port()
        self.port = free_port(socket.SOCK_DGRAM)
        self.backpack = udp()
        m.BACKPACK = self.backpack.getsockname()
        self.later = 0
        real = time.monotonic
        clock = type("clock", (), {"strftime": staticmethod(time.strftime),
                                   "monotonic": staticmethod(lambda: real() + self.later)})
        m.time = clock
        self.said = []
        m.say = self.said.append
        sys.argv = ["remotefly_radio.py", "--port", str(self.port), *argv]
        with contextlib.redirect_stdout(io.StringIO()):
            threading.Thread(target=m.main, daemon=True).start()
            for _ in range(100):
                with contextlib.suppress(OSError):
                    socket.create_connection(("127.0.0.1", self.page_port), 0.2).close()
                    break
                time.sleep(0.02)

    def radio(self, data, frm):
        frm.sendto(data, ("127.0.0.1", self.port))


def udp(host="127.0.0.1"):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind((host, 0))
    s.settimeout(1.5)
    return s


class Browser:
    """A WebSocket as a browser opens it, with what it may do wrong."""

    def __init__(self, port, origin="http://localhost:8080", key=None):
        self.s = socket.create_connection(("127.0.0.1", port), 5)
        self.key = key or base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n"
                        + (f"Origin: {origin}\r\n" if origin is not None else "")
                        + f"Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {self.key}\r\nCookie: {'x' * 9000}\r\n\r\n").encode())
        self.buf = b""
        while b"\r\n\r\n" not in self.buf:
            more = self.s.recv(4096)
            if not more:
                break
            self.buf += more
        self.head, _, self.buf = self.buf.partition(b"\r\n\r\n")

    def _need(self, n):
        while len(self.buf) < n:
            more = self.s.recv(65536)
            if not more:
                raise EOFError
            self.buf += more
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def frame(self, timeout=1.5):
        """(kind, data), or None when nothing comes."""
        self.s.settimeout(timeout)
        try:
            a, size = self._need(2)
            if size == 126:
                size = struct.unpack("!H", self._need(2))[0]
            return a & 15, self._need(size)
        except socket.timeout:
            return None

    def send(self, data, kind=2, last=True, masked=True, size=None):
        n = len(data) if size is None else size
        head = bytes([(0x80 if last else 0) | kind])
        m = 0x80 if masked else 0
        head += bytes([m | n]) if n < 126 else bytes([m | 126]) + struct.pack("!H", n) if n < 65536 else bytes([m | 127]) + struct.pack("!Q", n)
        mask = os.urandom(4) if masked else b""
        self.s.sendall(head + mask + (bytes(b ^ mask[i % 4] for i, b in enumerate(data)) if masked else data))

    def facts(self, timeout=1.5):
        f = self.frame(timeout)
        return json.loads(f[1]) if f and f[0] == 1 else f

    def closed(self, timeout=2.5):
        """The code it was closed with, or 'cut' if it just ended."""
        try:
            while True:
                f = self.frame(timeout)
                if f is None:
                    return None
                if f[0] == 8:
                    return struct.unpack("!H", f[1][:2])[0] if f[1] else 1005
        except (EOFError, ConnectionError):
            return "cut"

    def close(self):
        self.s.close()


def arrives(sock):
    try:
        return sock.recvfrom(65535)[0]
    except ConnectionResetError:         # Windows, about something sent earlier
        return arrives(sock)
    except socket.timeout:
        return None


V2, V1 = b"\xfd\x09\x00\x00radio two", b"\xfe\x09radio one"


def through():
    print("through it, and back")
    h = Helper()
    b = Browser(h.page_port, key="dGhlIHNhbXBsZSBub25jZQ==")
    ok(b"101" in b.head and b"s3pPLMBiTxaQ9kYGzzhZRbK+xOo=" in b.head, "the handshake is the one of RFC 6455", b.head)
    ok(b.facts() == {"helper": 1, "port": h.port}, "it says what it is and where it listens")
    b.send(b"\xfdhello")
    ok(arrives(h.backpack) == b"\xfdhello", "before any radio was heard, the backpack's own address is tried")

    r = h.backpack
    h.radio(b"\xea\x18not MAVLink", r)
    ok(b.frame(0.4) is None, "something else on that port is no radio")
    h.radio(V2, r)
    ok(b.facts() == {"radio": "127.0.0.1:%d" % r.getsockname()[1]}, "the radio's address is told")
    ok(b.frame() == (2, V2), "and its first message is not lost")
    for size in (1, 125, 126, 280, 1472, 9000):
        data = bytes(i * 7 & 255 for i in range(size))
        h.radio(data, r)
        got = b.frame()
        b.send(data)
        back = arrives(r)
        ok(got == (2, data) and back == data, f"{size} bytes, both ways", (got and len(got[1]), back and len(back)))
    for i in range(300):
        h.radio(b"\xfd%03d" % i, r)
        if i % 20 == 0:
            time.sleep(0.002)
    ok([b.frame()[1] for _ in range(300)] == [b"\xfd%03d" % i for i in range(300)], "300 messages in a row, in order")

    b.send(b"in ", 2, last=False); b.send(b"now?", 9); b.send(b"three ", 0, last=False); b.send(b"parts", 0)
    ok(b.frame() == (10, b"now?"), "a ping is answered, in the middle of a message too")
    ok(arrives(r) == b"in three parts", "a message in parts arrives as one")
    whole = Browser.__new__(Browser)
    sent = []
    whole.s = type("s", (), {"sendall": staticmethod(sent.append)})
    whole.send(b"one"); whole.send(b"two" * 100); whole.send(b"three")
    for at in range(0, len(b"".join(sent)), 50):
        b.s.sendall(b"".join(sent)[at:at + 50]); time.sleep(0.005)
    ok([arrives(r) for _ in range(3)] == [b"one", b"two" * 100, b"three"], "frames cut anywhere on their way are put together")

    b.send(struct.pack("!H", 1000), 8)
    ok(b.closed() == 1000, "a page that says goodbye is answered")
    b = Browser(h.page_port)
    ok(b.facts() == {"helper": 1, "port": h.port}, "and the next one can come at once")
    for what, args in (("a message without a mask", dict(data=b"x", masked=False)), ("a huge one", dict(data=b"", size=70000))):
        b.send(**args)
        ok(b.closed() == "cut", what + " ends the connection")
        b = Browser(h.page_port)
        b.facts()
    for _ in range(9):
        with contextlib.suppress(OSError):
            b.send(b"x" * 9000, 0, last=False)
    ok(b.closed() == "cut", "so does one that never ends")


def who():
    print("who is let in")
    h = Helper("--site", SITE + "/")
    for origin, wanted in ((SITE, True), ("http://localhost:8080", True), ("http://127.0.0.1:5173", True), ("http://[::1]:8080", True),
                           ("https://evil.example", False), ("https://fly.example.org.evil.example", False), ("http://fly.example.org", False),
                           ("https://localhost.evil.example", False), ("null", False), ("", False), (None, False), ("http://[::1", False)):
        b = Browser(h.page_port, origin)
        got = b.facts() if wanted else b.closed()
        ok(got == ({"helper": 1, "port": h.port} if wanted else 4003) or (origin == "http://[::1" and got == "cut"), f"{'yes' if wanted else 'no '}  {origin}", got)
        b.close()
    ok(any("evil.example" in x for x in h.said), "a refusal is written down", h.said)
    h = Helper()
    ok(Browser(h.page_port, None).closed() == 4003 and Browser(h.page_port, "").closed() == 4003, "no site set does not mean that anybody may")
    ok(Browser(h.page_port, SITE).closed() == 4003, "and another site is another site")
    s = socket.create_connection(("127.0.0.1", h.page_port), 3)
    s.sendall(b"GET / HTTP/1.1\r\nHost: x\r\nOrigin: https://evil.example\r\n\r\n")
    text = b""
    while True:
        more = s.recv(4096)
        if not more:
            break
        text += more
    ok(text.startswith(b"HTTP/1.1 200 OK\r\n") and text.endswith(b"Go back to the page.\n"), "an ordinary request learns that it is running, no more", text)
    s = socket.create_connection(("127.0.0.1", h.page_port), 3)
    s.sendall(b"\x16\x03\x01 not http at all\r\n\r\n"); s.close()
    b = Browser(h.page_port)
    ok(b.facts() == {"helper": 1, "port": h.port}, "nonsense does it no harm")


def one_at_a_time():
    print("one page, one radio")
    h = Helper()
    a = Browser(h.page_port); a.facts()
    b = Browser(h.page_port)
    ok(b.closed() == 4000, "a second page is told that the radio is taken")
    r = udp()
    h.radio(V1, r)
    a.facts()
    ok(a.frame() == (2, V1), "and the first one goes on")
    c = []
    t = threading.Thread(target=lambda: c.append(Browser(h.page_port).facts()))
    t.start(); time.sleep(0.4); a.close(); t.join()
    ok(c == [{"helper": 1, "port": h.port}], "a page that is reloaded gets it back", c)

    h = Helper()
    b = Browser(h.page_port); b.facts()
    first, second, far = udp(), udp(), None
    h.radio(V2, first); b.facts(); b.frame()
    h.radio(V1, second)
    ok(b.frame(0.4) is None, "a second radio is not listened to")
    b.send(b"\xfdto you")
    ok(arrives(first) == b"\xfdto you", "and nothing is sent to it")
    h.later += 4
    h.radio(V1, second)
    ok(b.facts() == {"radio": "127.0.0.1:%d" % second.getsockname()[1]} and b.frame() == (2, V1),
       "the same device on another port is taken after 3 s of silence")
    with contextlib.suppress(OSError):
        far = udp("127.0.0.2")
    if far is None:       # a Mac has only 127.0.0.1: use its own address on the network
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        with contextlib.suppress(OSError):
            probe.connect(("192.0.2.1", 9))
            far = udp(probe.getsockname()[0])
    if far is None:
        print("  --   another device: left out, this computer has only one address")
    else:
        there = (far.getsockname()[0], h.port)
        h.later += 25
        far.sendto(V2, there)
        ok(b.frame(0.4) is None, "another device has to wait longer: it may be another drone")
        b.send(b"\xfdstill you")
        ok(arrives(second) == b"\xfdstill you", "and the silent one is still spoken to")
        h.later += 10
        far.sendto(V2, there)
        ok(b.facts() == {"radio": "%s:%d" % far.getsockname()} and b.frame() == (2, V2), "but not for ever")


def port():
    print("the radio's port")
    h = Helper()
    other = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    other.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)       # as the backend does it
    other.bind(("0.0.0.0", h.port))
    ok(Browser(h.page_port).closed() == 4001, "if another program has it, the page is told", h.said)
    other.close()
    b = Browser(h.page_port)
    ok(b.facts() == {"helper": 1, "port": h.port}, "and it is taken as soon as it is free")
    b.close(); time.sleep(0.2)
    other = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        other.bind(("0.0.0.0", h.port)); free = True
    except OSError:
        free = False
    ok(free, "without a page it is left to others")
    other.close()

    # what Windows does when nobody is at the address that was sent to
    h = Helper()
    real, fails = h.m.socket.socket, [2]

    class Windows(real):
        def recvfrom(self, n):
            data = super().recvfrom(n)
            if fails[0]:
                fails[0] -= 1
                raise ConnectionResetError(10054, "forcibly closed")
            return data
    h.m.socket = type("socket", (), {**{k: getattr(socket, k) for k in dir(socket)}, "socket": Windows})
    b = Browser(h.page_port); b.facts()
    r = udp()
    for _ in range(3):
        h.radio(V2, r)
    ok(b.facts() == {"radio": "127.0.0.1:%d" % r.getsockname()[1]} and fails == [0], "Windows' complaint about an address where nobody is does no harm")

    class NoNetwork(real):
        def sendto(self, *a):
            raise OSError(65, "No route to host")
    h = Helper()
    h.m.socket = type("socket", (), {**{k: getattr(socket, k) for k in dir(socket)}, "socket": NoNetwork})
    b = Browser(h.page_port); b.facts()
    b.send(b"\xfdhello")
    h.radio(V2, r)
    ok("radio" in (b.facts() or {}), "neither does having no network at the moment")


def as_a_user():
    print("started as a user starts it")
    with contextlib.suppress(OSError):
        socket.create_connection(("127.0.0.1", 14559), 0.3).close()
        print("  --   left out: a helper is running on this computer")
        return
    env = dict(os.environ, PYTHONUNBUFFERED="1")
    windows = os.name == "nt"

    def run(*args):
        p = subprocess.Popen([sys.executable, str(HELPER), "--port", str(free_port(socket.SOCK_DGRAM)), *args],
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env,
                             # this test may run in the background, where Ctrl+C is ignored
                             preexec_fn=None if windows else lambda: signal.signal(signal.SIGINT, signal.SIG_DFL))
        atexit.register(p.kill)
        return p

    p = run("--site", SITE)
    first = p.stdout.readline()
    ok(SITE in first, "it says which page to go back to", first)
    b = Browser(14559, SITE)
    ok((b.facts() or {}).get("helper") == 1, "and is there for it")
    q = run()
    out = q.communicate(timeout=5)[0]
    ok("running already" in out and "Traceback" not in out and q.returncode == 1, "a second one says that it is not needed", out)
    if not windows:                      # there is no way to press it for another program
        p.send_signal(signal.SIGINT)
        out = p.communicate(timeout=5)[0]
        ok("Traceback" not in out and p.returncode == 0, "Ctrl+C ends it quietly", (p.returncode, out))
        p = run("--site", SITE)
        ok(SITE in p.stdout.readline(), "and it can be started again at once")
        b = Browser(14559, SITE); b.facts()
    p.kill(); p.communicate()            # its window is closed, in the middle of a connection
    p = run("--site", SITE)
    ok(SITE in p.stdout.readline(), "after its window was closed, too")
    ok((Browser(14559, SITE).facts() or {}).get("helper") == 1, "and is there again")
    p.kill(); p.communicate()
    if windows:                          # start.sh is not for Windows
        return

    starter = subprocess.Popen([sys.executable, "-c", "import subprocess, sys, time\n"
                                f"p = subprocess.Popen([sys.executable, {str(HELPER)!r}, '--with-parent'], stdout=subprocess.DEVNULL)\n"
                                "print(p.pid, flush=True); time.sleep(60)"], stdout=subprocess.PIPE, text=True)
    pid = int(starter.stdout.readline())
    time.sleep(0.7)
    starter.kill(); starter.wait()
    for _ in range(30):
        time.sleep(0.1)
        try:
            os.kill(pid, 0)
        except OSError:
            break
    else:
        os.kill(pid, signal.SIGKILL)
        ok(False, "start.sh takes it along when it ends")
        return
    ok(True, "start.sh takes it along when it ends")


if __name__ == "__main__":
    print(f"Python {sys.version.split()[0]}")
    for part in (through, who, one_at_a_time, port, as_a_user):
        part()
    print(f"\n{'all passed' if not bad else f'{len(bad)} FAILED: ' + '; '.join(bad)}")
    sys.exit(bool(bad))
