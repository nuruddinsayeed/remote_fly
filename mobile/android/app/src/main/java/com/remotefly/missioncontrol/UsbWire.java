package com.remotefly.missioncontrol;

import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbManager;
import android.os.Process;
import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialPort;
import com.hoho.android.usbserial.driver.UsbSerialProber;
import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * One serial port of a flight controller, or of a serial adapter, on the USB
 * cable. Android has no driver for them, so the app brings its own: a library
 * that knows the ports of all flight controllers and the usual adapter chips.
 */
final class UsbWire implements Wire {

    private static final int PIECE = 4096;
    private static final int PIECES = 4; // asked for ahead, so that nothing is lost while one is passed on
    private static final int WRITE_MS = 500; // a board has a second port that nobody may be reading

    private final UsbSerialPort port;
    private final Listener to;
    private final ThreadPoolExecutor writer = new ThreadPoolExecutor(
        1,
        1,
        0,
        TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(256),
        new ThreadPoolExecutor.DiscardOldestPolicy()
    );
    private volatile boolean closed;

    /** The app must have the user's permission for the device. */
    UsbWire(UsbManager usb, UsbDevice device, int number, int baud, Listener to) throws IOException {
        this.to = to;
        UsbSerialDriver driver = UsbSerialProber.getDefaultProber().probeDevice(device);
        if (driver == null || number >= driver.getPorts().size()) throw new IOException("there is no such port");
        UsbDeviceConnection connection = usb.openDevice(device);
        if (connection == null) throw new IOException("Android does not open it");
        port = driver.getPorts().get(number);
        port.setReadQueue(PIECES, PIECE);
        port.open(connection);
        try {
            port.setParameters(baud, UsbSerialPort.DATABITS_8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE);
            // Somebody is here: a computer says it too, and some boards wait for it.
            port.setDTR(true);
            port.setRTS(true);
        } catch (UnsupportedOperationException e) {
            // a port without these lines
        } catch (IOException e) {
            port.close();
            throw e;
        }
        new Thread(this::read, "usb").start();
    }

    private void read() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        byte[] data = new byte[PIECE];
        try {
            while (!closed) {
                int length = port.read(data, 0);
                if (length > 0) to.onBytes(data, length);
            }
        } catch (IOException | RuntimeException e) {
            // unplugged, or closed here
        }
        if (closed) return;
        close();
        to.onEnd();
    }

    @Override
    public void write(byte[] data) {
        if (closed) return;
        writer.execute(() -> {
            try {
                port.write(data, WRITE_MS);
            } catch (IOException | RuntimeException e) {
                // nobody reads there, or the board has gone, which the reader notices
            }
        });
    }

    @Override
    public synchronized void close() {
        if (closed) return;
        closed = true;
        writer.shutdownNow();
        try {
            // The port can only be opened again once nothing is on its way any more.
            writer.awaitTermination(2 * WRITE_MS, TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        try {
            port.close();
        } catch (IOException e) {
            // it has gone already
        }
    }
}
