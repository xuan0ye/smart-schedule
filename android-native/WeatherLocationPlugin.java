package com.rhythmai.smartschedule;

import android.Manifest;
import android.content.Context;
import android.location.LocationManager;
import android.os.Handler;
import android.os.Looper;

import androidx.core.location.LocationManagerCompat;
import androidx.core.os.CancellationSignal;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "WeatherLocation",
    permissions = @Permission(alias = "approximate", strings = Manifest.permission.ACCESS_COARSE_LOCATION)
)
public class WeatherLocationPlugin extends Plugin {

    @PluginMethod
    public void getApproximateLocation(PluginCall call) {
        switch (getPermissionState("approximate")) {
            case GRANTED:
                readNetworkLocation(call);
                break;
            case PROMPT:
                requestPermissionForAlias("approximate", call, "locationPermissionResult");
                break;
            default:
                call.resolve();
        }
    }

    @PermissionCallback
    private void locationPermissionResult(PluginCall call) {
        if (getPermissionState("approximate") == PermissionState.GRANTED) {
            readNetworkLocation(call);
        } else {
            call.resolve();
        }
    }

    private void readNetworkLocation(PluginCall call) {
        LocationManager manager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        Handler main = new Handler(Looper.getMainLooper());

        main.post(() -> {
            if (manager == null || !manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                call.resolve();
                return;
            }

            CancellationSignal cancellation = new CancellationSignal();
            Runnable timeout = () -> {
                cancellation.cancel();
                call.resolve();
            };

            try {
                LocationManagerCompat.getCurrentLocation(
                    manager,
                    LocationManager.NETWORK_PROVIDER,
                    cancellation,
                    command -> main.post(command),
                    location -> {
                        if (cancellation.isCanceled()) return;
                        main.removeCallbacks(timeout);
                        if (location == null) {
                            call.resolve();
                            return;
                        }

                        JSObject result = new JSObject();
                        result.put("lat", location.getLatitude());
                        result.put("lon", location.getLongitude());
                        call.resolve(result);
                    }
                );
                main.postDelayed(timeout, 5000);
            } catch (IllegalArgumentException | SecurityException exception) {
                call.resolve();
            }
        });
    }
}
