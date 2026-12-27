package com.remotefly.missioncontrol;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.app.UiModeManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.hoho.android.usbserial.driver.UsbSerialDriver;
import com.hoho.android.usbserial.driver.UsbSerialProber;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.BindException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * What the pages cannot do in a web view: use the USB cable and the radio, and
 * save a file. The pages' half is frontend/src/lib/shell.web.js.
 *
 * A connection to the drone (Wire) gets its number from the page. What it has
 * to say goes there as the event "wire", with that number as `id` and one of
 *
 *   data    bytes from the drone, as Base64
 *   radio   the address the radio's messages come from
 *   end     true: it ended by itself
 *
 * The other events are "plugged", when Android has opened the app for a board
 * that was plugged in, and "back", for Android's back button or gesture.
 */
@CapacitorPlugin(
    name = "Drone",
    permissions = @Permission(alias = DronePlugin.NETWORK, strings = Manifest.permission.ACCESS_LOCAL_NETWORK)
)
public class DronePlugin extends Plugin {

    static final String NETWORK = "network";
    private static final int GATHER_MS = 15;

    private final Map<Integer, Wire> wires = new ConcurrentHashMap<>();
    private final ScheduledExecutorService soon = new ScheduledThreadPoolExecutor(1, new ThreadPoolExecutor.DiscardPolicy());
    private UsbManager usb;
    private volatile PluginCall asking; // allowUsb, until the user has answered
    private OutputStream file; // the one being saved

    @Override
    public void load() {
        usb = getContext().getSystemService(UsbManager.class);
        ContextCompat.registerReceiver(getContext(), usbAnswer, new IntentFilter(usbQuestion()), ContextCompat.RECEIVER_NOT_EXPORTED);
        getActivity()
            .getOnBackPressedDispatcher()
            .addCallback(
                getActivity(),
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        if (hasListeners("back")) notifyListeners("back", new JSObject());
                        else getActivity().moveTaskToBack(true);
                    }
                }
            );
    }

    /** A page has been loaded. It knows nothing of what the one before it had open. */
    @PluginMethod
    public void start(PluginCall call) {
        closeAll();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        closeAll();
        soon.shutdown();
        getContext().unregisterReceiver(usbAnswer);
    }

    private void closeAll() {
        for (Integer id : wires.keySet()) {
            Wire wire = wires.remove(id);
            if (wire != null) wire.close();
        }
    }

    // ------------- the wires

    private interface Opening {
        Wire open(Wire.Listener to) throws IOException;
    }

    private void open(PluginCall call, Opening opening) {
        int id = call.getInt("id", 0);
        try {
            wires.put(id, opening.open(new ToPage(id)));
            call.resolve();
        } catch (BindException e) {
            call.reject(e.getMessage(), "TAKEN");
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        Wire wire = wires.get(call.getInt("id", 0));
        if (wire != null) wire.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
        call.resolve();
    }

    @PluginMethod
    public void close(PluginCall call) {
        Wire wire = wires.remove(call.getInt("id", 0));
        if (wire != null) wire.close();
        call.resolve();
    }

    /**
     * One wire's way to the page. What arrives is gathered for a moment first:
     * a page that is woken for every few bytes gets nothing else done.
     */
    private final class ToPage implements Wire.Listener {

        private final int id;
        private final ByteArrayOutputStream waiting = new ByteArrayOutputStream();

        ToPage(int id) {
            this.id = id;
        }

        @Override
        public synchronized void onBytes(byte[] data, int length) {
            if (waiting.size() == 0) soon.schedule(this::pass, GATHER_MS, TimeUnit.MILLISECONDS);
            waiting.write(data, 0, length);
        }

        private synchronized void pass() {
            if (waiting.size() == 0) return;
            tell("data", Base64.encodeToString(waiting.toByteArray(), Base64.NO_WRAP));
            waiting.reset();
        }

        @Override
        public void onRadio(String address) {
            tell("radio", address);
        }

        @Override
        public void onEnd() {
            pass();
            wires.remove(id);
            tell("end", true);
        }

        private void tell(String what, Object value) {
            JSObject said = new JSObject();
            said.put("id", id);
            said.put(what, value);
            notifyListeners("wire", said);
        }
    }

    // ------------- the USB cable

    /** The serial ports that are plugged in: flight controllers and adapters. */
    @PluginMethod
    public void usbPorts(PluginCall call) {
        JSArray ports = new JSArray();
        for (UsbSerialDriver driver : UsbSerialProber.getDefaultProber().findAllDrivers(usb)) {
            UsbDevice device = driver.getDevice();
            for (int number = 0; number < driver.getPorts().size(); number++) {
                JSObject port = new JSObject();
                port.put("device", device.getDeviceName()); // another one each time it is plugged in
                port.put("port", number);
                port.put("vendor", device.getVendorId());
                port.put("product", device.getProductId());
                port.put("name", device.getProductName());
                port.put("allowed", usb.hasPermission(device));
                ports.put(port);
            }
        }
        JSObject answer = new JSObject();
        answer.put("ports", ports);
        call.resolve(answer);
    }

    /** Let Android ask the user whether the app may use a device. Answers { allowed }. */
    @PluginMethod
    public void allowUsb(PluginCall call) {
        UsbDevice device = usb.getDeviceList().get(call.getString("device"));
        if (device == null || usb.hasPermission(device)) {
            allowed(call, device != null);
            return;
        }
        if (asking != null) allowed(asking, false);
        asking = call;
        Intent answer = new Intent(usbQuestion()).setPackage(getContext().getPackageName());
        int filledInByAndroid = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        usb.requestPermission(device, PendingIntent.getBroadcast(getContext(), 0, answer, filledInByAndroid));
    }

    private final BroadcastReceiver usbAnswer = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (asking != null) allowed(asking, intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false));
            asking = null;
        }
    };

    private String usbQuestion() {
        return getContext().getPackageName() + ".USB_ANSWER";
    }

    private static void allowed(PluginCall call, boolean yes) {
        JSObject answer = new JSObject();
        answer.put("allowed", yes);
        call.resolve(answer);
    }

    @PluginMethod
    public void openUsb(PluginCall call) {
        UsbDevice device = usb.getDeviceList().get(call.getString("device"));
        if (device == null) {
            call.reject("it is not plugged in any more");
            return;
        }
        open(call, (to) -> new UsbWire(usb, device, call.getInt("port", 0), call.getInt("baud", 115200), to));
    }

    /**
     * Android opens the app when a board is plugged in, if the user lets it
     * (res/xml/device_filter.xml), and the app may use that board then.
     */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(intent.getAction())) return;
        UsbDevice device = IntentCompat.getParcelableExtra(intent, UsbManager.EXTRA_DEVICE, UsbDevice.class);
        if (device == null) return;
        JSObject plugged = new JSObject();
        plugged.put("device", device.getDeviceName());
        notifyListeners("plugged", plugged, true); // kept until the page is there
    }

    // ------------- the radio

    /** Listens on the UDP port that the page names. Android 17 asks the user first. */
    @PluginMethod
    public void openRadio(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 37 && getPermissionState(NETWORK) != PermissionState.GRANTED) {
            requestPermissionForAlias(NETWORK, call, "networkAnswer");
        } else {
            openRadioNow(call);
        }
    }

    @PermissionCallback
    private void networkAnswer(PluginCall call) {
        if (getPermissionState(NETWORK) == PermissionState.GRANTED) execute(() -> openRadioNow(call));
        else call.reject("the user did not allow it", "DENIED");
    }

    private void openRadioNow(PluginCall call) {
        open(call, (to) -> new RadioWire(getContext(), call.getInt("port", 0), to));
    }

    /** Where the phone's Wi-Fi is chosen. */
    @PluginMethod
    public void wifiSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Build.VERSION.SDK_INT >= 29 ? Settings.Panel.ACTION_WIFI : Settings.ACTION_WIFI_SETTINGS));
        } catch (ActivityNotFoundException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
        call.resolve();
    }

    // ------------- saving a file
    //
    // In pieces, because a flight log can be larger than all the memory an app gets.

    /** Let the user choose where. Answers { created }: false if they thought better of it. */
    @PluginMethod
    public void createFile(PluginCall call) {
        Intent choose = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream") // for any other type Android may change the name's ending
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        try {
            startActivityForResult(call, choose, "fileChosen");
        } catch (ActivityNotFoundException e) {
            call.reject(e.getMessage());
        }
    }

    @ActivityCallback
    private void fileChosen(PluginCall call, ActivityResult result) {
        Uri place = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        try {
            file = place == null ? null : getContext().getContentResolver().openOutputStream(place, "wt");
            JSObject answer = new JSObject();
            answer.put("created", file != null);
            call.resolve(answer);
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        try {
            file.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void closeFile(PluginCall call) {
        try {
            file.close();
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage());
        }
        file = null;
    }

    // ------------- the phone itself

    /** Keep the screen on: with it off, Android soon stops the connection. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    /** Give Android's bars, and the picture it shows while the app starts, the
        colours of the page: "dark", "light", or none to follow the phone. */
    @PluginMethod
    public void look(PluginCall call) {
        String theme = call.getString("theme", "");
        boolean dark = "dark".equals(theme);
        boolean light = "light".equals(theme);
        getActivity().runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 31) {
                getContext()
                    .getSystemService(UiModeManager.class)
                    .setApplicationNightMode(
                        dark ? UiModeManager.MODE_NIGHT_YES : light ? UiModeManager.MODE_NIGHT_NO : UiModeManager.MODE_NIGHT_AUTO
                    );
            } else {
                getActivity()
                    .getDelegate()
                    .setLocalNightMode(
                        dark
                            ? AppCompatDelegate.MODE_NIGHT_YES
                            : light
                                ? AppCompatDelegate.MODE_NIGHT_NO
                                : AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                    );
            }
        });
        call.resolve();
    }

    /** Back to the home screen. The app stays as it is. */
    @PluginMethod
    public void leave(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }
}
