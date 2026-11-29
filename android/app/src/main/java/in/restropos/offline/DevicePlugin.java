package in.restropos.offline;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Set;
import java.util.UUID;

/**
 * What the web app can't do on its own inside the Android app:
 *  - print raw ESC/POS bytes to a paired Bluetooth (classic, SPP) thermal printer
 *  - print to a network thermal printer (TCP port 9100)
 *  - open WhatsApp / SMS / other apps for a link
 *
 * Called from src/platform/native.ts as the "RestroDevice" plugin.
 */
@CapacitorPlugin(
    name = "RestroDevice",
    permissions = { @Permission(strings = { Manifest.permission.BLUETOOTH_CONNECT }, alias = "bluetooth") }
)
public class DevicePlugin extends Plugin {

    /** Standard Serial Port Profile id used by Bluetooth thermal printers */
    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    // ── Bluetooth ──

    private boolean needsBluetoothPermission() {
        // Android 12+ asks the user; older versions grant it at install
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && getPermissionState("bluetooth") != PermissionState.GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    @PluginMethod
    public void listPairedPrinters(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "afterBluetoothPermission");
            return;
        }
        listPaired(call);
    }

    @PluginMethod
    public void printBluetooth(PluginCall call) {
        if (needsBluetoothPermission()) {
            requestPermissionForAlias("bluetooth", call, "afterBluetoothPermission");
            return;
        }
        sendBluetooth(call);
    }

    @PermissionCallback
    private void afterBluetoothPermission(PluginCall call) {
        if (getPermissionState("bluetooth") != PermissionState.GRANTED) {
            call.reject("Bluetooth permission was not given. Allow \"Nearby devices\" for RestroPOS in Android settings.");
            return;
        }
        if ("printBluetooth".equals(call.getMethodName())) sendBluetooth(call);
        else listPaired(call);
    }

    @SuppressLint("MissingPermission")
    private void listPaired(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null) { call.reject("This device has no Bluetooth"); return; }
        if (!adapter.isEnabled()) { call.reject("Bluetooth is off. Turn it on and try again."); return; }
        JSArray list = new JSArray();
        Set<BluetoothDevice> devices = adapter.getBondedDevices();
        if (devices != null) {
            for (BluetoothDevice d : devices) {
                JSObject o = new JSObject();
                o.put("name", d.getName() == null ? d.getAddress() : d.getName());
                o.put("address", d.getAddress());
                list.put(o);
            }
        }
        JSObject result = new JSObject();
        result.put("printers", list);
        call.resolve(result);
    }

    @SuppressLint("MissingPermission")
    private void sendBluetooth(PluginCall call) {
        final String address = call.getString("address");
        final byte[] data = decode(call);
        if (address == null || data == null) return;
        final BluetoothAdapter adapter = adapter();
        if (adapter == null) { call.reject("This device has no Bluetooth"); return; }
        if (!adapter.isEnabled()) { call.reject("Bluetooth is off. Turn it on and try again."); return; }

        new Thread(() -> {
            BluetoothSocket socket = null;
            try {
                adapter.cancelDiscovery(); // discovery makes connections slow and flaky
                BluetoothDevice device = adapter.getRemoteDevice(address);
                try {
                    socket = device.createRfcommSocketToServiceRecord(SPP);
                    socket.connect();
                } catch (Exception secureFailed) {
                    // Many cheap printers only accept an insecure RFCOMM connection
                    if (socket != null) try { socket.close(); } catch (Exception ignored) {}
                    socket = device.createInsecureRfcommSocketToServiceRecord(SPP);
                    socket.connect();
                }
                OutputStream out = socket.getOutputStream();
                write(out, data);
                Thread.sleep(300); // let the printer take the last bytes before closing
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not print on the Bluetooth printer. Is it switched on and paired? (" + e.getMessage() + ")");
            } finally {
                if (socket != null) try { socket.close(); } catch (Exception ignored) {}
            }
        }).start();
    }

    // ── Network printer (Wi-Fi / LAN, raw TCP 9100) ──

    @PluginMethod
    public void printNetwork(PluginCall call) {
        final String host = call.getString("host");
        final int port = call.getInt("port", 9100);
        final byte[] data = decode(call);
        if (host == null || data == null) return;
        new Thread(() -> {
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress(host, port), 5000);
                write(socket.getOutputStream(), data);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not reach the printer at " + host + ":" + port + ". Is it on the same Wi-Fi? (" + e.getMessage() + ")");
            }
        }).start();
    }

    // ── Links (WhatsApp, SMS, phone) ──

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        if (url == null) { call.reject("No link"); return; }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject(url.startsWith("https://wa.me") ? "WhatsApp is not installed" : "No app on this phone can open this");
        }
    }

    // ── helpers ──

    private byte[] decode(PluginCall call) {
        String b64 = call.getString("data");
        if (b64 == null) { call.reject("Nothing to print"); return null; }
        try {
            return Base64.decode(b64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Print data is damaged");
            return null;
        }
    }

    /** Small chunks: some Bluetooth printers drop data when sent too much at once */
    private static void write(OutputStream out, byte[] data) throws Exception {
        final int chunk = 512;
        for (int i = 0; i < data.length; i += chunk) {
            out.write(data, i, Math.min(chunk, data.length - i));
            out.flush();
            Thread.sleep(20);
        }
    }
}
