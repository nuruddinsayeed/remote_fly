#!/usr/bin/env python3
"""The radio helper of RemoteFly Mission Control.

An ELRS backpack sends the drone's data over Wi-Fi as UDP, which a web page
cannot receive. This program passes it on to the page in your browser, and the
page's messages back to the radio. Start it and leave it running:

    Windows       double-click it, or    py remotefly_radio.py
    Mac, Linux    python3 remotefly_radio.py

It needs Python 3.8 or newer and nothing else. It does not touch your files
and does not use the internet:

  * Only the website it was downloaded from can use it, or a page that is
    served by this computer.
  * It sends to the radio that is talking to it and to nobody else. Until one
    does, it tries the address an ELRS backpack has in its own Wi-Fi.
  * It takes the radio's UDP port only while the page is connected, so that
    QGroundControl and others can have it the rest of the time.
"""
import argparse
import base64
import hashlib
import json
import os
import select
import socket
import struct
import sys
import threading
import time
from urllib.parse import urlsplit

SITE = ""                         # the page writes its address here when you download this
VERSION = 1                       # of what this and the page say to each other
PAGE_PORT = 14559                 # where the page finds this, on this computer only
RADIO_PORT = 14550                # UDP: where a radio expects the ground station
BACKPACK = ("10.0.0.1", 14555)    # an ELRS backpack in its own Wi-Fi

# Why the page is sent away: a code it can explain in its own language.
RADIO_TAKEN, PORT_TAKEN, OTHER_SITE = 4000, 4001, 4003

TEXT, BINARY, CLOSE, PING, PONG = 1, 2, 8, 9, 10      # the kinds of WebSocket frame

one_page = threading.Lock()       # held by the page that is using the radio


def say(text):
    print(time.strftime("%H:%M:%S  ") + text, flush=True)


# ------------- the page's side: a WebSocket (RFC 6455), as far as it is needed

class Gone(Exception):
    """The page has closed the connection, or sends what no browser would."""


class Page:
    def __init__(self, conn):
        self.conn = conn
        self.received = b""       # bytes that are not a whole frame yet
        self.message = b""        # frames that are not a whole message yet

    def send(self, data, kind=BINARY):
        size = len(data)
        head = struct.pack("!BB", 0x80 | kind, size) if size < 126 else struct.pack("!BBH", 0x80 | kind, 126, size)
        self.conn.sendall(head + data)

    def tell(self, **facts):
        self.send(json.dumps(facts).encode(), TEXT)

    def send_away(self, code):
        """Close the connection, and wait until the page has heard why."""
        self.send(struct.pack("!H", code), CLOSE)
        self.conn.settimeout(2)
        while self.conn.recv(4096):
            pass

    def read(self):
        """The messages that have arrived in full."""
        data = self.conn.recv(65536)
        if not data:
            raise Gone
        self.received += data
        messages = []
        while True:
            frame = self._frame()
            if frame is None:
                return messages
            last, kind, data = frame
            if kind == CLOSE:
                self.send(data[:2], CLOSE)
                raise Gone
            if kind == PING:
                self.send(data, PONG)
            elif kind != PONG:
                self.message += data
                if len(self.message) > 65535:
                    raise Gone
                if last:
                    messages.append(self.message)
                    self.message = b""

    def _frame(self):
        """The next whole frame as (last of its message, kind, data), or None."""
        got = self.received
        if len(got) < 2:
            return None
        size, at = got[1] & 0x7F, 2
        if size == 127 or not got[1] & 0x80:      # far too large, or not from a browser
            raise Gone
        if size == 126:
            if len(got) < 4:
                return None
            size, at = struct.unpack("!H", got[2:4])[0], 4
        end = at + 4 + size
        if len(got) < end:
            return None
        self.received = got[end:]
        mask = got[at:at + 4]
        data = bytes(b ^ mask[i % 4] for i, b in enumerate(got[at + 4:end]))
        return bool(got[0] & 0x80), got[0] & 0x0F, data


def request(conn):
    """The headers of what a browser asks for."""
    data = b""
    while b"\r\n\r\n" not in data:
        more = conn.recv(4096)
        if not more or len(data) > 100000:
            raise Gone
        data += more
    lines = data.split(b"\r\n\r\n")[0].decode("latin-1").split("\r\n")[1:]
    return {name.strip().lower(): value.strip() for name, _, value in (line.partition(":") for line in lines)}


def welcome(origin, site):
    """Whether a page from this address may use the radio. The browser fills
    the address in, so no website can pretend to be another one."""
    if site and origin == site:
        return True
    return urlsplit(origin).hostname in ("localhost", "127.0.0.1", "::1")


def answer(conn, args):
    """Somebody on this computer has connected."""
    with conn:
        try:
            conn.settimeout(5)
            conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            headers = request(conn)
            if headers.get("upgrade", "").lower() != "websocket":     # is this running at all?
                text = b"The radio helper is running. Go back to the page.\n"
                conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n"
                             b"Content-Length: %d\r\n\r\n" % len(text) + text)
                return
            key = headers.get("sec-websocket-key", "") + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
            conn.sendall(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                         b"Sec-WebSocket-Accept: " + base64.b64encode(hashlib.sha1(key.encode()).digest()) + b"\r\n\r\n")
            page = Page(conn)
            origin = headers.get("origin", "")
            if not welcome(origin, args.site):
                say("refused a page from %a: this helper was not downloaded there" % origin)
                page.send_away(OTHER_SITE)
            elif not one_page.acquire(timeout=1):      # a page that was reloaded is gone by then
                page.send_away(RADIO_TAKEN)
            else:
                try:
                    pass_on(page, args.port)
                finally:
                    one_page.release()
        except (OSError, ValueError, Gone):
            pass


# ------------- the radio's side

def pass_on(page, port):
    """Everything from the radio to the page, and from the page to the radio,
    until the page goes away."""
    radio = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        if os.name == "nt":       # where two programs could have the port otherwise
            radio.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        radio.bind(("", port))
    except OSError:
        radio.close()
        say("another program is using UDP port %d. Close it and connect again." % port)
        page.send_away(PORT_TAKEN)
        return
    say("the page is connected. Waiting for the radio on UDP port %d" % port)
    peer, heard = None, 0         # the radio's address, and when it last sent something
    with radio:
        try:
            page.tell(helper=VERSION, port=port)
            while True:
                ready = select.select([page.conn, radio], [], [])[0]
                if radio in ready:
                    try:
                        data, sender = radio.recvfrom(65535)
                    except OSError:       # Windows: nobody was at the address this sent to
                        continue
                    now = time.monotonic()
                    if sender != peer and data[:1] in (b"\xfd", b"\xfe") and (       # MAVLink begins like this
                            peer is None or now - heard > (3 if sender[0] == peer[0] else 30)):
                        # One radio at a time, so that two drones are never mixed up.
                        peer = sender
                        say("the radio is there: %s:%d" % peer)
                        page.tell(radio="%s:%d" % peer)
                    if sender == peer:
                        heard = now
                        page.send(data)
                if page.conn in ready:
                    for data in page.read():
                        try:
                            # A backpack sends to everybody until somebody answers. Speaking
                            # first is quicker, and firewalls let the reply to that through.
                            radio.sendto(data, peer or BACKPACK)
                        except OSError:   # no network at the moment
                            pass
        finally:
            say("the page has gone")


def main():
    ap = argparse.ArgumentParser(description="Passes the drone's radio on to the RemoteFly page in your browser.")
    ap.add_argument("--port", type=int, default=RADIO_PORT, help="the UDP port the radio sends to (%(default)s)")
    ap.add_argument("--site", default=SITE, type=lambda s: s.lower().rstrip("/"),
                    help="the website that may use this, for example https://example.org")
    ap.add_argument("--with-parent", action="store_true", help="end when the program that started this one ends (not on Windows)")
    args = ap.parse_args()
    parent = os.getppid()
    try:
        server = socket.create_server(("127.0.0.1", PAGE_PORT))
    except OSError:
        print("The radio helper seems to be running already, in another window. This one is not needed.")
        if os.name == "nt":       # or the window would be gone before anybody has read this
            try:
                input("Press Enter to close it.")
            except EOFError:
                pass
        return 1
    server.settimeout(0.5)        # Windows notices Ctrl+C only between two waits
    if not args.with_parent:
        print("RemoteFly radio helper. Leave this window open and go back to the page%s.\n"
              "Ctrl+C, or closing the window, ends it." % (" at " + args.site if args.site else ""), flush=True)
    while not args.with_parent or os.getppid() == parent:
        try:
            conn = server.accept()[0]
        except socket.timeout:
            continue
        threading.Thread(target=answer, args=(conn, args), daemon=True).start()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
