package in.restropos.offline;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App-specific native features (printers, links): see DevicePlugin
        registerPlugin(DevicePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
