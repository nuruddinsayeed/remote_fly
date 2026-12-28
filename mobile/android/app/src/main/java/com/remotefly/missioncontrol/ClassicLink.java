package com.remotefly.missioncontrol;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;

/** The older kind of Bluetooth, "classic". It knows serial ports. */
@SuppressLint("MissingPermission")
final class ClassicLink implements BluetoothWire.Link {

    static final UUID SERIAL_PORT = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");
    private static final int PIECE = 4096;

    private final BluetoothSocket socket;
    private final BluetoothWire wire;

    /** `pair`: have Android pair the two first if they are not. Some modules want that, and a PIN. */
    ClassicLink(BluetoothDevice device, boolean pair, BluetoothWire wire) throws IOException {
        this.wire = wire;
        socket = pair ? device.createRfcommSocketToServiceRecord(SERIAL_PORT) : device.createInsecureRfcommSocketToServiceRecord(SERIAL_PORT);
    }

    @Override
    public void connect() throws IOException {
        socket.connect();
        new Thread(this::read, "bluetooth").start();
    }

    private void read() {
        byte[] data = new byte[PIECE];
        try {
            InputStream in = socket.getInputStream();
            for (int length = in.read(data); length >= 0; length = in.read(data)) wire.heard(data, length);
        } catch (IOException e) {
            // out of reach, or closed here
        }
        wire.ended(this);
    }

    @Override
    public void send(byte[] data) throws IOException {
        socket.getOutputStream().write(data);
    }

    @Override
    public void close() {
        try {
            socket.close();
        } catch (IOException e) {
            // it has gone already
        }
    }
}
