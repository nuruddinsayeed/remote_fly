package com.remotefly.missioncontrol;

import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.SystemClock;
import java.io.IOException;

/**
 * A USB device that is spoken to by control transfers alone: the chip of a
 * flight controller in DFU mode. What they mean is known to the page.
 */
final class UsbControl {

    private static final int ANSWER_MS = 15000; // a chip may be silent for as long as it erases
    private static final int NOTICE_MS = 100; // until Android has noticed that a device has gone

    private final UsbManager usb;
    private final UsbDevice device;
    private final UsbDeviceConnection connection;
    private UsbInterface used;

    /** The app must have the user's permission for the device. */
    UsbControl(UsbManager usb, UsbDevice device) throws IOException {
        this.usb = usb;
        this.device = device;
        connection = usb.openDevice(device);
        if (connection == null) throw new IOException("Android does not open it");
    }

    /** Use one of its interfaces, in one of its alternate settings. */
    void use(int number, int alternate) throws IOException {
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface it = device.getInterface(i);
            if (it.getId() != number || it.getAlternateSetting() != alternate) continue;
            if (!connection.claimInterface(it, true) || !connection.setInterface(it)) throw new IOException("Android does not let the app use it");
            used = it;
            return;
        }
        throw new IOException("there is no such interface");
    }

    /**
     * One control transfer. Whether `data` is sent or filled depends on the
     * type, as in USB itself. Returns how many bytes that were, or -1 when the
     * device has refused it.
     */
    int transfer(int type, int request, int value, int index, byte[] data) throws IOException {
        int length = connection.controlTransfer(type, request, value, index, data, data.length, ANSWER_MS);
        if (length >= 0) return length;
        SystemClock.sleep(NOTICE_MS);
        if (!usb.getDeviceList().containsKey(device.getDeviceName())) throw new IOException("it is not plugged in any more");
        return -1;
    }

    void close() {
        if (used != null) connection.releaseInterface(used);
        connection.close();
    }
}
