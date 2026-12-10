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
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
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

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * What the web app can't do on its own inside the Android app:
 *  - print raw ESC/POS bytes to a paired Bluetooth (classic, SPP) thermal printer
 *  - print to a network thermal printer (TCP port 9100)
 *  - open WhatsApp / SMS / other apps for a link
 *  - move backup copies older versions left in public Documents into private storage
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
        if (host == null || host.isEmpty()) { call.reject("No printer address"); return; }
        // Raw printing ports only (9100 and the next few for multi-port print servers), so
        // this can't be used to send bytes to other services on the network
        if (port < 9100 || port > 9109) { call.reject("Printer port must be between 9100 and 9109"); return; }
        final byte[] data = decode(call);
        if (data == null) return;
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
        // Same schemes as the Windows app (electron/main.cjs openExternal): web links
        // (wa.me), SMS, phone and email. Never intent:, content:, file: or app schemes.
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(java.util.Locale.ROOT);
        if (!scheme.equals("https") && !scheme.equals("sms") && !scheme.equals("tel") && !scheme.equals("mailto")) {
            call.reject("This link can't be opened");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject(url.startsWith("https://wa.me") ? "WhatsApp is not installed" : "No app on this phone can open this");
        }
    }

    // ── Old backup copies in public Documents ──

    /** Same naming as src/platform/backupFiles.ts (BACKUP_FILE) */
    private static final Pattern BACKUP_NAME = Pattern.compile("^restropos-backup-[a-z0-9-]+-\\d{4}-\\d{2}-\\d{2}\\.json$");
    /** Same folder name as BACKUP_DIR in src/platform/native.ts (Capacitor's Directory.Data is getFilesDir()) */
    private static final String BACKUP_DIR = "RestroPOS Backups";

    /**
     * Versions up to 0.2.0 kept daily copies in Documents/RestroPOS Backups, where other
     * apps can read them (bills, customers' phone numbers). Moves the ones this app can
     * reach into its private backup folder, then removes the public folder.
     * Resolves { moved, left }: left is "none" (folder gone), "some" (the folder is still
     * there, e.g. files from before a reinstall, which Android hides from the app) or
     * "unknown" (this Android version doesn't let the app look).
     */
    @PluginMethod
    public void moveOldBackups(PluginCall call) {
        new Thread(() -> {
            JSObject result = new JSObject();
            int moved = 0;
            String left;
            try {
                File oldDir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), BACKUP_DIR);
                // Android 11+: the app may move and delete files it created, with no permission.
                // Android 10 and older: only with the storage permission granted to versions up
                // to 0.2.0, which an update keeps. Never asked for again.
                boolean canLook = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    || getContext().checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
                if (!canLook) {
                    left = "unknown";
                } else {
                    File newDir = new File(getContext().getFilesDir(), BACKUP_DIR);
                    File[] files = oldDir.listFiles();
                    if (files != null) {
                        for (File f : files) {
                            if (!f.isFile() || !BACKUP_NAME.matcher(f.getName()).matches()) continue;
                            File dest = new File(newDir, f.getName());
                            // A private copy with the same name is the same day's newer copy: keep it
                            if (!dest.exists()) {
                                if (!newDir.isDirectory() && !newDir.mkdirs()) throw new Exception("Could not create the backup folder");
                                copy(f, dest);
                            }
                            if (f.delete()) moved++;
                        }
                    }
                    if (!oldDir.exists() || oldDir.delete()) {
                        // Android 10 hides public folders from apps (scoped storage): "gone" may only mean "can't see it"
                        left = Build.VERSION.SDK_INT == Build.VERSION_CODES.Q && files == null ? "unknown" : "none";
                    } else {
                        left = "some";
                    }
                }
            } catch (Exception e) {
                left = "some";
            }
            result.put("moved", moved);
            result.put("left", left);
            call.resolve(result);
        }).start();
    }

    /** Copies a file, removing a half-written copy if it fails, so nothing is deleted unless the copy is whole */
    private static void copy(File from, File to) throws Exception {
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            to.delete();
            throw e;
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
