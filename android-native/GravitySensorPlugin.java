package com.rhythmai.smartschedule;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GravitySensor")
public class GravitySensorPlugin extends Plugin implements SensorEventListener {

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SensorManager sensorManager;
    private Sensor accelSensor;
    private boolean listening = false;
    private boolean wantsListening = false;
    private long lastEmitMs = 0L;
    private boolean hasReading = false;
    private float lastGx = 0f;
    private float lastGy = 9.8f;
    private float lastGz = 0f;

    private void ensureSensor() {
        if (sensorManager == null) {
            sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        }
        if (sensorManager != null && accelSensor == null) {
            // Prefer hardware accelerometer directly (always live on HyperOS/MIUI, provides both gravity tilt & shake)
            accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (accelSensor == null) {
                accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY);
            }
        }
    }

    private boolean registerSensorOnMain() {
        ensureSensor();
        if (sensorManager == null || accelSensor == null) {
            return false;
        }
        if (!listening) {
            lastEmitMs = 0L;
            try {
                listening = sensorManager.registerListener(
                    this,
                    accelSensor,
                    SensorManager.SENSOR_DELAY_GAME,
                    mainHandler
                );
            } catch (SecurityException ignored) {
                listening = sensorManager.registerListener(
                    this,
                    accelSensor,
                    SensorManager.SENSOR_DELAY_UI,
                    mainHandler
                );
            }
        }
        return listening;
    }

    private void unregisterSensorOnMain() {
        if (sensorManager != null && listening) {
            sensorManager.unregisterListener(this);
        }
        listening = false;
    }

    @PluginMethod
    public void start(PluginCall call) {
        mainHandler.post(() -> {
            wantsListening = true;
            boolean ok = registerSensorOnMain();
            JSObject ret = new JSObject();
            ret.put("started", ok);
            ret.put("hasReading", hasReading);
            if (hasReading) {
                ret.put("gx", lastGx);
                ret.put("gy", lastGy);
                ret.put("gz", lastGz);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        mainHandler.post(() -> {
            wantsListening = false;
            unregisterSensorOnMain();
            JSObject ret = new JSObject();
            ret.put("stopped", true);
            call.resolve(ret);
        });
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length < 3) return;
        lastGx = event.values[0];
        lastGy = event.values[1];
        lastGz = event.values[2];
        hasReading = true;

        long now = SystemClock.elapsedRealtime();
        // ~50 Hz for silky-smooth real-time liquid slosh
        if (lastEmitMs != 0L && now - lastEmitMs < 20L) return;
        lastEmitMs = now;

        JSObject data = new JSObject();
        data.put("gx", lastGx);
        data.put("gy", lastGy);
        data.put("gz", lastGz);
        notifyListeners("gravity", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        mainHandler.post(this::unregisterSensorOnMain);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        mainHandler.post(() -> {
            if (wantsListening) {
                registerSensorOnMain();
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            wantsListening = false;
            unregisterSensorOnMain();
        });
        super.handleOnDestroy();
    }
}
