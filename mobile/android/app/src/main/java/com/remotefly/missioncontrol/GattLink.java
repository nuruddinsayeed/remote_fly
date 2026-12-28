package com.remotefly.missioncontrol;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import android.os.SystemClock;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;

/**
 * The newer kind, Bluetooth Low Energy. It does not know serial ports: whoever
 * makes a module builds one from two "characteristics", one for each direction,
 * in a "service" with a number of their choice.
 *
 * Android does one thing at a time. Each step is asked for, and the next one
 * only when Android has said how it went.
 *
 * Some of what is used here is old. The new functions do the same but are only
 * in newer Androids, and this way all of them take the same path.
 */
@SuppressLint("MissingPermission")
@SuppressWarnings("deprecation")
final class GattLink extends BluetoothGattCallback implements BluetoothWire.Link {

    private static final UUID SWITCH = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"); // of what the module says
    private static final int SPEAKS = BluetoothGattCharacteristic.PROPERTY_NOTIFY | BluetoothGattCharacteristic.PROPERTY_INDICATE;
    private static final int LISTENS = BluetoothGattCharacteristic.PROPERTY_WRITE | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE;
    private static final int PIECE = 20; // bytes that every module takes at once
    private static final int MOST = 517; // bytes that a module may send at once
    private static final long STEP_MS = 5_000;
    private static final long PAIR_MS = 40_000; // the user may be asked first

    private enum Step { CONNECT, MOST, SERVICES, SWITCH_ON, WRITE }

    private final Context context;
    private final BluetoothDevice device;
    private final List<UUID> services;
    private final long end;
    private final boolean fast;
    private final BluetoothWire wire;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic from;
    private BluetoothGattCharacteristic to;
    private Step asked;
    private int answer; // to that step; 0 means that it is done
    private boolean ready;
    private boolean over;

    /** `end` is when the module must have answered. `fast` asks it for longer
        messages, which an odd one may not cope with. */
    GattLink(Context context, BluetoothDevice device, List<UUID> services, long end, boolean fast, BluetoothWire wire) {
        this.context = context;
        this.device = device;
        this.services = services;
        this.end = end;
        this.fast = fast;
        this.wire = wire;
    }

    @Override
    public void connect() throws IOException {
        long left = Math.max(1, end - SystemClock.elapsedRealtime());
        must(Step.CONNECT, () -> (gatt = device.connectGatt(context, false, this, BluetoothDevice.TRANSPORT_LE)) != null, left);
        gatt.requestConnectionPriority(BluetoothGatt.CONNECTION_PRIORITY_HIGH);
        if (fast) ask(Step.MOST, () -> gatt.requestMtu(MOST), STEP_MS); // most of the old ones say no, and that is fine
        must(Step.SERVICES, gatt::discoverServices, 2 * STEP_MS);
        findEnds();
        gatt.setCharacteristicNotification(from, true);
        BluetoothGattDescriptor on = from.getDescriptor(SWITCH);
        if (on != null) {
            boolean notifies = (from.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0;
            on.setValue(notifies ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
            must(Step.SWITCH_ON, () -> gatt.writeDescriptor(on), PAIR_MS);
        }
        synchronized (this) {
            if (over) throw new IOException("lost");
            ready = true;
        }
    }

    // ------------- the two ends of the serial port, which are one and the same in some modules

    private void findEnds() throws IOException {
        List<BluetoothGattService> all = new ArrayList<>();
        for (UUID known : services) {
            for (BluetoothGattService s : gatt.getServices()) if (s.getUuid().equals(known)) all.add(s);
        }
        for (BluetoothGattService s : gatt.getServices()) if (!all.contains(s) && !isStandard(s.getUuid())) all.add(s);
        for (BluetoothGattService s : all) {
            from = pick(s.getCharacteristics(), SPEAKS, LISTENS);
            to = pick(s.getCharacteristics(), LISTENS, SPEAKS);
            if (from != null && to != null) return;
        }
        throw new BluetoothWire.NoPort();
    }

    /** The first of them that can do this and nothing else, or else the first that can. */
    private static BluetoothGattCharacteristic pick(List<BluetoothGattCharacteristic> all, int can, int other) {
        BluetoothGattCharacteristic first = null;
        for (BluetoothGattCharacteristic c : all) {
            if ((c.getProperties() & can) == 0) continue;
            if ((c.getProperties() & other) == 0) return c;
            if (first == null) first = c;
        }
        return first;
    }

    /** 0x1800 to 0x18FF: the battery's level, the maker's name and the like. */
    private static boolean isStandard(UUID service) {
        return service.toString().matches("000018..-0000-1000-8000-00805f9b34fb");
    }

    // ------------- step by step

    private void must(Step step, BooleanSupplier start, long ms) throws IOException {
        int said = ask(step, start, ms);
        if (said != 0) throw new IOException(step + ": " + said);
    }

    /** Start a step and wait for the answer. */
    private synchronized int ask(Step step, BooleanSupplier start, long ms) throws IOException {
        if (over) throw new IOException("lost");
        asked = step;
        if (!start.getAsBoolean()) return -1;
        long until = SystemClock.elapsedRealtime() + ms;
        while (asked == step && !over) {
            long left = until - SystemClock.elapsedRealtime();
            if (left <= 0) throw new IOException(step + ": no answer");
            try {
                wait(left);
            } catch (InterruptedException e) {
                throw new IOException(e);
            }
        }
        if (over) throw new IOException("lost");
        return answer;
    }

    private synchronized void answered(Step step, int status) {
        if (asked != step) return;
        asked = null;
        answer = status;
        notifyAll();
    }

    @Override
    public void onConnectionStateChange(BluetoothGatt gatt, int status, int state) {
        if (state == BluetoothProfile.STATE_CONNECTED) answered(Step.CONNECT, status);
        if (state != BluetoothProfile.STATE_DISCONNECTED) return;
        boolean lost;
        synchronized (this) {
            lost = ready && !over;
            over = true;
            notifyAll();
        }
        if (lost) wire.ended(this);
    }

    @Override
    public void onMtuChanged(BluetoothGatt gatt, int most, int status) {
        answered(Step.MOST, status);
    }

    @Override
    public void onServicesDiscovered(BluetoothGatt gatt, int status) {
        answered(Step.SERVICES, status);
    }

    @Override
    public void onDescriptorWrite(BluetoothGatt gatt, BluetoothGattDescriptor descriptor, int status) {
        answered(Step.SWITCH_ON, status);
    }

    @Override
    public void onCharacteristicWrite(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
        answered(Step.WRITE, status);
    }

    @Override
    public void onCharacteristicChanged(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic) {
        byte[] data = characteristic.getValue();
        if (data != null) wire.heard(data, data.length);
    }

    // ------------- in use

    @Override
    public void send(byte[] data) throws IOException {
        for (int at = 0; at < data.length; at += PIECE) {
            to.setValue(Arrays.copyOfRange(data, at, Math.min(data.length, at + PIECE)));
            must(Step.WRITE, () -> gatt.writeCharacteristic(to), STEP_MS);
        }
    }

    @Override
    public void close() {
        BluetoothGatt last;
        synchronized (this) {
            over = true;
            notifyAll();
            last = gatt;
        }
        if (last == null) return;
        last.disconnect();
        last.close();
    }
}
