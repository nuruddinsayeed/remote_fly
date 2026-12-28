package com.remotefly.missioncontrol;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.content.Context;
import android.os.SystemClock;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * The Bluetooth module of a flight controller. There are two kinds of
 * Bluetooth, and a module has one of them or both: ClassicLink and GattLink.
 */
@SuppressLint("MissingPermission") // DronePlugin has asked for it
final class BluetoothWire implements Wire {

    /** One attempt to connect over one kind of Bluetooth, and the connection it leads to. */
    interface Link {
        /** Returns once bytes can go both ways. */
        void connect() throws IOException;

        /** Returns once they are on their way. */
        void send(byte[] data) throws IOException;

        /** Also ends connect(). */
        void close();
    }

    /** The module answers, but is not one. */
    static final class NoPort extends IOException {

        NoPort() {
            super("it has no serial port that RemoteFly knows"); // the page has this in German, too
        }
    }

    private static final String NO_ANSWER = "it does not answer"; // and this
    private static final int CLASSIC_TRIES = 4; // it misses some calls, above all with a radio beside it
    private static final int LOW_TRIES = 3; // the first one often fails
    private static final long LOW_MS = 15_000; // for all of them
    private static final long PAUSE_MS = 300;
    private static final long STALE_MS = 3_000;

    private final Context context;
    private final BluetoothDevice device;
    private final boolean classic;
    private final boolean low;
    private final List<UUID> services;
    private final Listener to;
    private final ThreadPoolExecutor writer = new ThreadPoolExecutor(
        1,
        1,
        0,
        TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(256),
        new ThreadPoolExecutor.DiscardOldestPolicy()
    );
    private Link link;
    private volatile boolean connected;
    private boolean closed;

    /** `classic` and `low` say which kinds to try, `services` where a serial port may be in the newer one. */
    BluetoothWire(Context context, BluetoothDevice device, boolean classic, boolean low, List<UUID> services, Listener to) {
        this.context = context;
        this.device = device;
        this.classic = classic;
        this.low = low;
        this.services = services;
        this.to = to;
    }

    /** Takes seconds, or as long as the user needs to pair. Returns whether it is the newer kind that worked. */
    boolean connect() throws IOException {
        boolean paired = device.getBondState() == BluetoothDevice.BOND_BONDED;
        IOException why = null;
        // The newer kind needs no pairing, so a module that is paired is likely to be an older one.
        for (boolean newer : new boolean[] { !paired, paired }) {
            if (newer ? !low : !classic) continue;
            long end = SystemClock.elapsedRealtime() + LOW_MS;
            for (int tries = 0; tries < (newer ? LOW_TRIES : CLASSIC_TRIES); tries++) {
                if (tries > 0) SystemClock.sleep(PAUSE_MS);
                if (newer && SystemClock.elapsedRealtime() > end) break;
                boolean last = tries == LOW_TRIES - 1;
                // Some modules want to be paired and others do not. Nobody is asked twice to pair one.
                boolean pair = paired ? tries % 2 == 0 : tries == 1;
                Link next;
                try {
                    next = newer
                        ? new GattLink(context, device, services, end, !last, this)
                        : new ClassicLink(device, pair, this);
                } catch (IOException e) {
                    why = new IOException(NO_ANSWER, e); // Bluetooth is off, or just starting again
                    continue;
                }
                use(next);
                try {
                    next.connect();
                    connected = true;
                    return newer;
                } catch (NoPort e) {
                    next.close();
                    why = e;
                    break;
                } catch (IOException e) {
                    next.close();
                    why = new IOException(NO_ANSWER, e);
                }
            }
        }
        throw why == null ? new IOException(NO_ANSWER) : why;
    }

    private synchronized void use(Link next) throws IOException {
        link = next;
        if (!closed) return;
        next.close();
        throw new IOException(NO_ANSWER);
    }

    void heard(byte[] data, int length) {
        to.onBytes(data, length);
    }

    /** Bluetooth has been switched off, which Android does not tell every connection. */
    void switchedOff() {
        Link last;
        synchronized (this) {
            last = link;
        }
        if (connected) ended(last);
    }

    /** What was connected has ended by itself. */
    void ended(Link which) {
        synchronized (this) {
            if (closed || link != which) return;
        }
        close();
        to.onEnd();
    }

    /** No command may reach the drone when nobody expects it any more: one that
        has waited for too long is left out. */
    @Override
    public void write(byte[] data) {
        long asked = SystemClock.elapsedRealtime();
        writer.execute(() -> {
            Link at;
            synchronized (this) {
                at = link;
            }
            if (at == null || SystemClock.elapsedRealtime() - asked > STALE_MS) return;
            try {
                at.send(data);
            } catch (IOException | RuntimeException e) {
                // the module has gone, which is noticed by whoever listens to it
            }
        });
    }

    @Override
    public void close() {
        Link last;
        synchronized (this) {
            if (closed) return;
            closed = true;
            last = link;
        }
        writer.shutdownNow();
        if (last != null) last.close();
    }
}
