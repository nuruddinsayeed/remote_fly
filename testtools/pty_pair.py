#!/usr/bin/env python3
"""A pair of serial ports wired to each other, with no hardware.

The dashboard's wired link has to be exercised without a flight controller on
the desk, and a pseudo-terminal is the closest thing to one: it is a real
character device that pyserial opens, configures and reads exactly as it would
/dev/cu.usbmodem*, so nothing on either side knows the difference.

A pty gives back one device path and one file descriptor, not two paths, so
this makes two of them and pumps bytes between them. The two printed paths are
the two ends of the cable.

    python3 -I pty_pair.py            # prints two device paths, then pumps
    python3 -I pty_pair.py --quiet    # just the paths, one per line
"""
import argparse
import os
import pty
import select
import sys
import termios
import tty


def make() -> tuple:
    master, slave = pty.openpty()
    tty.setraw(master, termios.TCSANOW)
    tty.setraw(slave, termios.TCSANOW)
    os.set_blocking(master, False)
    # The slave fd is kept open on purpose, and never read from. A pty whose
    # slave nobody holds open stops behaving like a wire: writes to it are
    # discarded or error, and the end that opens later finds nothing waiting.
    # Holding it makes the pair behave the way a cable does -- bytes pile up
    # to the buffer's limit and the rest fall on the floor, which is what
    # happens to a flight controller talking to a machine that is not
    # listening yet.
    return master, os.ttyname(slave), slave


def main(argv) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args(argv[1:])

    a_fd, a_path, _a_hold = make()
    b_fd, b_path, _b_hold = make()
    print(a_path, flush=True)
    print(b_path, flush=True)
    if not a.quiet:
        print(f"# wired together — open {a_path} on one side and {b_path} on "
              f"the other", file=sys.stderr, flush=True)

    pairs = {a_fd: b_fd, b_fd: a_fd}
    try:
        while True:
            r, _, _ = select.select([a_fd, b_fd], [], [], 1.0)
            for fd in r:
                try:
                    data = os.read(fd, 4096)
                except (BlockingIOError, OSError):
                    continue
                if not data:
                    continue
                try:
                    os.write(pairs[fd], data)
                except OSError:
                    pass
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
