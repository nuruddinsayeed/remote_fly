package com.remotefly.missioncontrol;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.ParcelUuid;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Looks for Bluetooth devices: at once those that are paired, then whatever is
 * nearby, with both kinds of Bluetooth. A device is told again when there is
 * more to say about it.
 */
@SuppressLint("MissingPermission")
final class BluetoothSearch {

    /** What is known about a device. */
    static final class Device {

        final BluetoothDevice device;
        String name;
        boolean paired;
        boolean classic; // which kinds of Bluetooth it was seen with
        boolean low;
        boolean serial; // it says that it has a serial port
        private String told;

        private Device(BluetoothDevice device) {
            this.device = device;
        }

        /** Whether it may be a module: a loudspeaker says what it is, most modules do not. */
        boolean isLikely() {
            return serial || (name != null && BOARDS.matcher(name).find()) || (classic && device.getUuids() == null && !isEveryday());
        }

        /** A headset, a keyboard and so on, and it has no serial port. That much is known of those that are paired. */
        private boolean isSomethingElse() {
            return classic && device.getUuids() != null && !serial && isEveryday();
        }

        private boolean isEveryday() {
            BluetoothClass kind = device.getBluetoothClass();
            return kind != null && EVERYDAY.contains(kind.getMajorDeviceClass());
        }
    }

    interface Listener {
        void onDevice(Device device);
    }

    /** Names that boards and modules come with. */
    private static final Pattern BOARDS = Pattern.compile(
        "micoair|speedybee|blueberry|drone|mavlink|esp32|^(hc|hm|jdy|mlt|bt)-?\\d|^hmsoft",
        Pattern.CASE_INSENSITIVE
    );
    private static final List<Integer> EVERYDAY = Arrays.asList(
        BluetoothClass.Device.Major.AUDIO_VIDEO,
        BluetoothClass.Device.Major.HEALTH,
        BluetoothClass.Device.Major.IMAGING,
        BluetoothClass.Device.Major.NETWORKING,
        BluetoothClass.Device.Major.PERIPHERAL,
        BluetoothClass.Device.Major.PHONE,
        BluetoothClass.Device.Major.WEARABLE
    );

    private final Context context;
    private final BluetoothAdapter adapter;
    private final Listener to;
    private final Map<String, Device> devices = new HashMap<>(); // kept, to connect to them again
    private List<UUID> services;
    private boolean nearby;
    private boolean running;

    BluetoothSearch(Context context, BluetoothAdapter adapter, Listener to) {
        this.context = context;
        this.adapter = adapter;
        this.to = to;
    }

    /** `services` are those a serial port may be in. Without `nearby` it is only about the paired ones. */
    synchronized void start(List<UUID> services, boolean nearby) {
        stop();
        this.services = services;
        this.nearby = nearby;
        for (Device it : devices.values()) it.told = null;
        resume();
    }

    synchronized void resume() {
        if (running || services == null) return;
        running = true;
        IntentFilter news = new IntentFilter(BluetoothDevice.ACTION_FOUND);
        news.addAction(BluetoothDevice.ACTION_NAME_CHANGED);
        news.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        ContextCompat.registerReceiver(context, classic, news, ContextCompat.RECEIVER_EXPORTED); // it is Android's Bluetooth that sends them
        try {
            for (BluetoothDevice device : adapter.getBondedDevices()) {
                boolean older = device.getType() != BluetoothDevice.DEVICE_TYPE_LE;
                boolean newer = device.getType() != BluetoothDevice.DEVICE_TYPE_CLASSIC;
                // The newer ones make themselves known when they are there: no need to list every watch.
                if (older || !nearby) seen(device, device.getName(), older, newer, null);
            }
            if (!nearby) return;
            adapter.startDiscovery();
            ScanSettings fast = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
            adapter.getBluetoothLeScanner().startScan(null, fast, low);
        } catch (RuntimeException e) {
            // Bluetooth is just being switched off
        }
    }

    /** For as long as nobody sees it. */
    synchronized void pause() {
        if (!running) return;
        running = false;
        context.unregisterReceiver(classic);
        try {
            adapter.cancelDiscovery();
            adapter.getBluetoothLeScanner().stopScan(low);
        } catch (RuntimeException e) {
            // it has been switched off
        }
    }

    synchronized void stop() {
        pause();
        services = null;
    }

    /** One of those that were found. Android knows how to reach it, which its address alone does not say. */
    synchronized BluetoothDevice get(String address) {
        Device known = devices.get(address);
        return known != null ? known.device : adapter.getRemoteDevice(address);
    }

    private final BroadcastReceiver classic = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(intent.getAction())) {
                again();
                return;
            }
            BluetoothDevice device = IntentCompat.getParcelableExtra(intent, BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class);
            if (device == null || device.getType() == BluetoothDevice.DEVICE_TYPE_LE) return;
            String name = intent.getStringExtra(BluetoothDevice.EXTRA_NAME);
            seen(device, name != null ? name : device.getName(), true, false, null);
        }
    };

    private final ScanCallback low = new ScanCallback() {
        @Override
        public void onScanResult(int why, ScanResult result) {
            if (!result.isConnectable()) return;
            ScanRecord says = result.getScanRecord();
            String name = says == null ? null : says.getDeviceName();
            seen(result.getDevice(), name != null ? name : result.getDevice().getName(), false, true, says == null ? null : says.getServiceUuids());
        }
    };

    /** It looks for about twelve seconds at a time. */
    private synchronized void again() {
        if (running && nearby) adapter.startDiscovery();
    }

    private boolean isSerial(List<ParcelUuid> offers) {
        if (offers == null) return false;
        return offers.stream().map(ParcelUuid::getUuid).anyMatch((it) -> it.equals(ClassicLink.SERIAL_PORT) || services.contains(it));
    }

    private synchronized void seen(BluetoothDevice device, String name, boolean classic, boolean low, List<ParcelUuid> offers) {
        if (!running) return;
        Device it = devices.computeIfAbsent(device.getAddress(), (address) -> new Device(device));
        if (name != null && !name.isEmpty()) it.name = name;
        it.paired = device.getBondState() == BluetoothDevice.BOND_BONDED;
        it.classic |= classic;
        it.low |= low;
        ParcelUuid[] has = device.getUuids();
        it.serial |= isSerial(offers) || (has != null && isSerial(Arrays.asList(has)));
        if (it.isSomethingElse()) return;
        if (it.name == null) {
            if (!it.serial) return; // one of the many things that say nothing about themselves
            it.name = device.getAddress();
        }
        String news = it.name + it.paired + it.isLikely() + it.classic + it.low;
        if (news.equals(it.told)) return;
        it.told = news;
        to.onDevice(it);
    }
}
