package com.rhythmai.smartschedule;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GravitySensor")
public class GravitySensorPlugin extends Plugin implements SensorEventListener {

    private SensorManager sensorManager;
    private Sensor gravitySensor;
    private boolean listening = false;
    private boolean wantsListening = false;
    private long lastEmitMs = 0L;

    private void ensureSensor() {
        if (sensorManager == null) {
            sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        }
        if (sensorManager != null && gravitySensor == null) {
            gravitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY);
            if (gravitySensor == null) {
                gravitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            }
        }
    }

    private boolean registerSensorLocked() {
        ensureSensor();
        if (sensorManager == null || gravitySensor == null) {
            return false;
        }
        if (!listening) {
            listening = sensorManager.registerListener(this, gravitySensor, SensorManager.SENSOR_DELAY_GAME);
        }
        return listening;
    }

    private void unregisterSensorLocked() {
        if (sensorManager != null && listening) {
            sensorManager.unregisterListener(this);
        }
        listening = false;
    }

    @PluginMethod
    public void start(PluginCall call) {
        wantsListening = true;
        boolean ok = registerSensorLocked();
        JSObject ret = new JSObject();
        ret.put("started", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        wantsListening = false;
        unregisterSensorLocked();
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length < 3) return;
        long now = SystemClock.elapsedRealtime();
        // ~50 Hz for silky-smooth real-time gravity liquid slosh while saving battery on pause
        if (lastEmitMs != 0L && now - lastEmitMs < 20L) return;
        lastEmitMs = now;

        JSObject data = new JSObject();
        data.put("gx", event.values[0]);
        data.put("gy", event.values[1]);
        data.put("gz", event.values[2]);
        notifyListeners("gravity", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No-op
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        unregisterSensorLocked();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        if (wantsListening) {
            registerSensorLocked();
        }
    }

    @Override
    protected void handleOnDestroy() {
        wantsListening = false;
        unregisterSensorLocked();
        super.handleOnDestroy();
    }
}
