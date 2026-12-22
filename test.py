import time
from collections import Counter
from pymavlink import mavutil

m = mavutil.mavlink_connection("udpin:0.0.0.0:14550")
m.wait_heartbeat()
print("Connected, measuring...")

SECS = 10
while True:
    count, size = Counter(), Counter()
    start = time.time()
    while time.time() - start < SECS:
        msg = m.recv_match(blocking=True, timeout=1)
        if msg and msg.get_type() != "BAD_DATA":
            count[msg.get_type()] += 1
            size[msg.get_type()] += len(msg.get_msgbuf())
    t = time.time() - start
    print(f"\nTOTAL {sum(size.values()) / t:.0f} B/s")
    for name, b in size.most_common():
        print(f"  {name:24s} {count[name] / t:5.1f} Hz {b / t:6.0f} B/s")
