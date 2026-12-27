package com.remotefly.missioncontrol;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.SystemClock;
import java.io.IOException;
import java.net.BindException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;

/**
 * The drone's radio: an ELRS backpack, or another Wi-Fi bridge, that sends
 * MAVLink as UDP. It keeps to the rules of radio/remotefly_radio.py, which
 * does this on a computer.
 *
 * The radio's Wi-Fi has no internet, so Android would send everything over the
 * mobile network. The port is therefore tied to the Wi-Fi, again for each one
 * the phone joins. Without a Wi-Fi (the phone may be the access point) it
 * answers whoever sends something, but never speaks first.
 */
final class RadioWire extends ConnectivityManager.NetworkCallback implements Wire {

    private static final InetSocketAddress BACKPACK = new InetSocketAddress("10.0.0.1", 14555); // in its own Wi-Fi
    private static final long SAME_RADIO_MS = 3_000; // silent for so long, before another port of it is listened to
    private static final long OTHER_RADIO_MS = 30_000; // and before another radio is

    private final int port;
    private final Listener to;
    private final ConnectivityManager networks;
    private final WifiManager.MulticastLock hearsAll;
    private final WifiManager.WifiLock staysAwake;
    private volatile DatagramSocket socket;
    private volatile Network wifi;
    private volatile InetSocketAddress radio; // whose messages are passed on
    private long heard; // when it last sent something
    private volatile boolean closed;

    /** Throws a BindException when another app has the port. */
    RadioWire(Context context, int port, Listener to) throws IOException {
        this.port = port;
        this.to = to;
        tie(null);
        networks = context.getSystemService(ConnectivityManager.class);
        WifiManager manager = context.getApplicationContext().getSystemService(WifiManager.class);
        // A backpack sends to everybody until somebody answers. Android leaves
        // that out, and lets the Wi-Fi doze, unless it is told not to.
        hearsAll = manager.createMulticastLock("radio");
        hearsAll.acquire();
        staysAwake = manager.createWifiLock(
            Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF,
            "radio"
        );
        staysAwake.acquire();
        new Thread(this::listen, "radio").start();
        networks.registerNetworkCallback(
            new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(),
            this
        );
    }

    /** Take the port, in this Wi-Fi or in none. */
    private synchronized void tie(Network network) throws IOException {
        if (closed) return;
        if (socket != null) socket.close();
        DatagramSocket next = take(port);
        try {
            if (network != null) network.bindSocket(next);
            wifi = network;
        } catch (IOException e) {
            wifi = null; // it has gone again
        }
        radio = null;
        socket = next;
    }

    /** A port that was given up just now, by the wire before or in the Wi-Fi before, takes a moment to be free. */
    private static DatagramSocket take(int port) throws IOException {
        for (int tries = 0; ; tries++) {
            try {
                return new DatagramSocket(port);
            } catch (BindException e) {
                if (tries == 10) throw e;
                SystemClock.sleep(50);
            }
        }
    }

    private void change(Network network) {
        try {
            tie(network);
        } catch (IOException e) { // another app was quicker
            close();
            to.onEnd();
        }
    }

    @Override
    public void onAvailable(Network network) {
        change(network);
    }

    @Override
    public void onLost(Network network) {
        if (network.equals(wifi)) change(null);
    }

    private void listen() {
        byte[] data = new byte[65535];
        while (!closed) {
            DatagramPacket packet = new DatagramPacket(data, data.length);
            try {
                socket.receive(packet);
            } catch (IOException e) {
                SystemClock.sleep(20); // closed, or being exchanged for one in another Wi-Fi
                continue;
            }
            InetSocketAddress from = (InetSocketAddress) packet.getSocketAddress();
            if (listensTo(from, data, packet.getLength())) to.onBytes(data, packet.getLength());
        }
    }

    /** One radio at a time, so that two drones are never mixed up. */
    private boolean listensTo(InetSocketAddress from, byte[] data, int length) {
        long now = SystemClock.elapsedRealtime();
        InetSocketAddress last = radio;
        if (!from.equals(last)) {
            boolean mavlink = length > 0 && (data[0] == (byte) 0xFD || data[0] == (byte) 0xFE);
            boolean free = last == null || now - heard > (from.getAddress().equals(last.getAddress()) ? SAME_RADIO_MS : OTHER_RADIO_MS);
            if (!mavlink || !free) return false;
            radio = from;
            to.onRadio(from.getAddress().getHostAddress() + ":" + from.getPort());
        }
        heard = now;
        return true;
    }

    @Override
    public void write(byte[] data) {
        InetSocketAddress at = radio;
        if (at == null && wifi != null) at = BACKPACK;
        if (at == null) return;
        try {
            socket.send(new DatagramPacket(data, data.length, at));
        } catch (IOException e) {
            // no network at the moment
        }
    }

    @Override
    public synchronized void close() {
        if (closed) return;
        closed = true;
        socket.close();
        networks.unregisterNetworkCallback(this);
        hearsAll.release();
        staysAwake.release();
    }
}
