package com.kodasystem.kodaplaymobile;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidMediaLibraryPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
