"""A flight controller's Bluetooth module near the simulated phone, for app.js.
Google's Bumble plays the module, and the phone's own Bluetooth finds it.

    python3 bluetooth.py '{"name": "HC-05", "address": "AA:…", "classic": true, "udp": 14657}'

  classic  true: the older kind, with a serial port
  pin      … that wants to be paired first, with this number
  low      the newer kind: [service, {characteristic: what it can do}], as in
           ../fake_bluetooth.mjs
  hidden   true: … and it does not say which service it has
  kind     what it says it is, as a "class of device"
  serial   false: it has no serial port
  mute     true: nothing passes through
  keys     a file for the pairings

fake_fc.py on this UDP port is the board behind it. The module is out of reach
when this program ends. Needs: pip install bumble grpcio protobuf
"""
import asyncio
import json
import sys

from bumble import hci, rfcomm
from bumble.core import UUID, AdvertisingData, PhysicalTransport
from bumble.device import Device, DeviceConfiguration
from bumble.gatt import Characteristic, CharacteristicValue, Service
from bumble.host import Host
from bumble.pairing import PairingConfig, PairingDelegate
from bumble.transport import android_netsim

SERIAL_PORT = UUID.from_16_bits(0x1101, "SerialPort")
UNKNOWN = 0x1F00                          # what modules usually say they are
CAN = {"read": Characteristic.Properties.READ, "write": Characteristic.Properties.WRITE,
       "writeWithoutResponse": Characteristic.Properties.WRITE_WITHOUT_RESPONSE, "notify": Characteristic.Properties.NOTIFY}


class Board(asyncio.DatagramProtocol):
    """The pretend flight controller, on UDP."""

    def __init__(self, mute):
        self.mute, self.at, self.air, self.to_phone = mute, None, None, lambda data: None

    def connection_made(self, transport):
        self.air = transport

    def datagram_received(self, data, at):
        self.at = at
        if not self.mute:
            self.to_phone(data)

    def heard(self, data):
        if self.at and not self.mute:
            self.air.sendto(data, self.at)


class WithPin(PairingDelegate):
    def __init__(self, pin):
        super().__init__(PairingDelegate.KEYBOARD_INPUT_ONLY)
        self.pin = pin

    async def get_string(self, max_length):
        return self.pin


def classic(device, board, about):
    """The older kind: a serial port that says so."""
    if about.get("serial", True):
        def opened(line):
            print("connected", flush=True)
            line.sink = board.heard
            board.to_phone = line.write

        channel = rfcomm.Server(device).listen(opened)
        device.sdp_service_records = {0x00010001: rfcomm.make_service_sdp_records(0x00010001, channel, SERIAL_PORT)}


def low(device, board, about):
    """The newer kind. Returns what it says about itself."""
    service, characteristics = about["low"]
    ends = {}

    def one(uuid, can):
        mine = Characteristic(UUID(uuid), sum((p for name, p in CAN.items() if name in can.split()), Characteristic.Properties(0)),
                              Characteristic.READABLE | Characteristic.WRITEABLE,
                              CharacteristicValue(read=lambda _: b"", write=lambda _, data: ">" in can and board.heard(data)))
        if "<" in can:
            ends["from"] = mine
        return mine

    device.add_service(Service(UUID(service), [one(*c) for c in characteristics.items()]))
    said = asyncio.Queue()

    async def say():
        while True:
            data = await said.get()
            links = [c for c in device.connections.values() if c.transport == PhysicalTransport.LE]
            for link in links:
                for i in range(0, len(data), link.att_mtu - 3):
                    await device.notify_subscriber(link, ends["from"], data[i:i + link.att_mtu - 3])

    device.on("connection", lambda link: print("connected", flush=True))
    board.to_phone = said.put_nowait
    asyncio.get_running_loop().create_task(say())
    says = [(AdvertisingData.FLAGS, bytes([6]))]
    if not about.get("hidden"):
        uuid = UUID(service)
        long = AdvertisingData.INCOMPLETE_LIST_OF_128_BIT_SERVICE_CLASS_UUIDS
        says.append((long if len(uuid.uuid_bytes) == 16 else AdvertisingData.INCOMPLETE_LIST_OF_16_BIT_SERVICE_CLASS_UUIDS, uuid.uuid_bytes))
    return bytes(AdvertisingData(says))


async def main(about):
    # the simulated phone would give it another address each time
    chip = android_netsim.Chip
    android_netsim.Chip = lambda **what: chip(address=about["address"], **what)
    air = await android_netsim.open_android_netsim_transport(f"name={about['name']}")
    board = Board(about.get("mute", False))
    await asyncio.get_running_loop().create_datagram_endpoint(lambda: board, local_addr=("127.0.0.1", about["udp"]))
    device = Device(host=Host(air.source, air.sink), config=DeviceConfiguration(
        name=about["name"], address=hci.Address("F" + about["address"][1:]), class_of_device=about.get("kind", UNKNOWN),
        classic_enabled=bool(about.get("classic")), le_enabled=bool(about.get("low")),
        classic_ssp_enabled="pin" not in about, classic_sc_enabled=False,
        keystore=f"JsonKeyStore:{about['keys']}" if "keys" in about else None))
    delegate = WithPin(about["pin"]) if "pin" in about else PairingDelegate(PairingDelegate.NO_OUTPUT_NO_INPUT)
    if "pin" in about:                    # it lets nobody in without
        device.on("connection", lambda link: link.cancel_on_disconnection(link.authenticate()))
    device.pairing_config_factory = lambda link: PairingConfig(sc=True, mitm=False, bonding=True, delegate=delegate)
    if about.get("classic"):
        classic(device, board, about)
    says = low(device, board, about) if about.get("low") else None
    await device.power_on()
    if about.get("classic"):
        await device.set_discoverable(True)
        await device.set_connectable(True)
    if says:
        name = bytes(AdvertisingData([(AdvertisingData.COMPLETE_LOCAL_NAME, about["name"].encode())]))
        await device.start_advertising(advertising_data=says, scan_response_data=name, auto_restart=True)
    print("ready", flush=True)
    await air.source.terminated


asyncio.run(main(json.loads(sys.argv[1])))
