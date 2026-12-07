package com.rhythmai.smartschedule;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;

@CapacitorPlugin(
    name = "VoiceInput",
    permissions = @Permission(alias = "microphone", strings = Manifest.permission.RECORD_AUDIO)
)
public class VoiceInputPlugin extends Plugin {

    private SpeechRecognizer recognizer;
    private MediaRecorder recorder;
    private long recordStartedAt;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean isListening = false;

    private boolean hasRecordAudioPermission() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void getMicStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("permissionGranted", hasRecordAudioPermission());
        result.put("speechServiceAvailable", SpeechRecognizer.isRecognitionAvailable(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean available = SpeechRecognizer.isRecognitionAvailable(getContext());
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (!hasRecordAudioPermission()) {
            requestPermissionForAlias("microphone", call, "micPermissionResult");
            return;
        }
        beginListeningOnMain(call);
    }

    @PermissionCallback
    private void micPermissionResult(PluginCall call) {
        if (hasRecordAudioPermission()) {
            beginListeningOnMain(call);
        } else {
            call.reject("未获得麦克风权限，请在手机设置中开启录音权限");
        }
    }

    private void beginListeningOnMain(PluginCall call) {
        String lang = call.getString("lang", "zh-CN");
        mainHandler.post(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("当前系统未启用内置语音识别服务，请使用输入法语音或系统语音设置");
                return;
            }

            if (recorder != null) {
                call.reject("麦克风正在录音，请稍后重试");
                return;
            }

            try {
                destroyRecognizerLocked();
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                SpeechRecognizer session = recognizer;
                session.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {
                        if (recognizer != session) return;
                        JSObject ev = new JSObject();
                        ev.put("state", "ready");
                        notifyListeners("voiceState", ev);
                    }
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {
                        if (recognizer != session) return;
                        JSObject ev = new JSObject();
                        ev.put("state", "processing");
                        notifyListeners("voiceState", ev);
                    }
                    @Override public void onError(int error) {
                        if (recognizer != session) return;
                        isListening = false;
                        JSObject ev = new JSObject();
                        boolean granted = hasRecordAudioPermission();
                        boolean permissionErrorWithGrant =
                            error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS && granted;
                        boolean serviceRejected = permissionErrorWithGrant
                            || error == SpeechRecognizer.ERROR_CLIENT
                            || error == SpeechRecognizer.ERROR_SERVER
                            || error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                            || error >= 10;
                        ev.put("code", error);
                        ev.put("permissionGranted", granted);
                        ev.put("serviceRejected", serviceRejected);
                        ev.put("message", permissionErrorWithGrant
                            ? "系统后台语音服务未向第三方开放（本应用麦克风权限已开启）"
                            : mapError(error));
                        notifyListeners("voiceError", ev);
                    }
                    @Override public void onResults(Bundle results) {
                        if (recognizer != session) return;
                        isListening = false;
                        ArrayList<String> matches = results != null
                            ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                        JSObject ev = new JSObject();
                        ev.put("text", text);
                        ev.put("isFinal", true);
                        notifyListeners("voiceResult", ev);
                    }
                    @Override public void onPartialResults(Bundle partialResults) {
                        if (recognizer != session) return;
                        ArrayList<String> matches = partialResults != null
                            ? partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            : null;
                        if (matches != null && !matches.isEmpty()) {
                            JSObject ev = new JSObject();
                            ev.put("text", matches.get(0));
                            ev.put("isFinal", false);
                            notifyListeners("voiceResult", ev);
                        }
                    }
                    @Override public void onEvent(int eventType, Bundle params) {}
                });

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);

                isListening = true;
                recognizer.startListening(intent);

                JSObject ret = new JSObject();
                ret.put("started", true);
                call.resolve(ret);
            } catch (Exception e) {
                destroyRecognizerLocked();
                call.reject("启动语音识别失败：" + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopListening(PluginCall call) {
        mainHandler.post(() -> {
            if (recognizer != null && isListening) {
                try {
                    recognizer.stopListening();
                } catch (Exception ignored) {
                }
            }
            JSObject ret = new JSObject();
            ret.put("stopped", true);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void cancelListening(PluginCall call) {
        mainHandler.post(() -> {
            destroyRecognizerLocked();
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
        });
    }

    private File audioFile() {
        return new File(getContext().getCacheDir(), "voice_note.m4a");
    }

    @PluginMethod
    public void startAudioRecord(PluginCall call) {
        if (!hasRecordAudioPermission()) {
            requestPermissionForAlias("microphone", call, "recordPermissionResult");
            return;
        }
        beginAudioRecord(call);
    }

    @PermissionCallback
    private void recordPermissionResult(PluginCall call) {
        if (hasRecordAudioPermission()) {
            beginAudioRecord(call);
        } else {
            call.reject("请在手机设置中允许使用麦克风");
        }
    }

    @SuppressWarnings("deprecation")
    private void beginAudioRecord(PluginCall call) {
        mainHandler.post(() -> {
            if (recorder != null || isListening) {
                call.reject("麦克风正在使用，请稍后重试");
                return;
            }

            File file = audioFile();
            file.delete();
            try {
                recorder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? new MediaRecorder(getContext())
                    : new MediaRecorder();
                recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
                recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                recorder.setAudioSamplingRate(16000);
                recorder.setAudioChannels(1);
                recorder.setAudioEncodingBitRate(32000);
                recorder.setOutputFile(file.getAbsolutePath());
                recorder.prepare();
                recorder.start();
                recordStartedAt = SystemClock.elapsedRealtime();
                JSObject result = new JSObject();
                result.put("started", true);
                call.resolve(result);
            } catch (Exception e) {
                releaseRecorder(false);
                file.delete();
                if (e instanceof SecurityException) {
                    call.reject("麦克风录音被系统安全策略拦截，请在系统权限管理中允许使用麦克风");
                } else {
                    call.reject("无法启动录音（" + e.getClass().getSimpleName()
                        + "），请关闭其他占用麦克风的应用后重试");
                }
            }
        });
    }

    @PluginMethod
    public void stopAudioRecord(PluginCall call) {
        mainHandler.post(() -> {
            File file = audioFile();
            long durationMs = SystemClock.elapsedRealtime() - recordStartedAt;
            try {
                boolean stopped = releaseRecorder(true);
                if (!stopped || durationMs < 300 || file.length() == 0) {
                    call.reject("录音太短或已中断，请按住多说一会儿");
                    return;
                }
                try (FileInputStream input = new FileInputStream(file);
                     ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192];
                    int count;
                    while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                    JSObject result = new JSObject();
                    result.put("base64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
                    result.put("mimeType", "audio/mp4");
                    result.put("durationMs", durationMs);
                    call.resolve(result);
                }
            } catch (Exception e) {
                call.reject("无法读取录音，请重试");
            } finally {
                file.delete();
            }
        });
    }

    @PluginMethod
    public void cancelAudioRecord(PluginCall call) {
        mainHandler.post(() -> {
            discardRecording();
            JSObject result = new JSObject();
            result.put("cancelled", true);
            call.resolve(result);
        });
    }

    private boolean releaseRecorder(boolean stop) {
        MediaRecorder previous = recorder;
        recorder = null;
        if (previous == null) return false;
        boolean stopped = false;
        if (stop) {
            try {
                previous.stop();
                stopped = true;
            } catch (RuntimeException ignored) {
            }
        }
        try {
            previous.release();
        } catch (RuntimeException ignored) {
        }
        return stopped;
    }

    private void discardRecording() {
        releaseRecorder(true);
        audioFile().delete();
    }

    @Override
    protected void handleOnStop() {
        mainHandler.post(this::discardRecording);
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.post(() -> {
            discardRecording();
            destroyRecognizerLocked();
        });
    }

    private void destroyRecognizerLocked() {
        isListening = false;
        if (recognizer != null) {
            SpeechRecognizer previous = recognizer;
            recognizer = null;
            try {
                previous.cancel();
                previous.destroy();
            } catch (Exception ignored) {
            }
        }
    }

    private String mapError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "录音失败，请检查麦克风";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "缺少麦克风权限";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "语音识别网络异常";
            case SpeechRecognizer.ERROR_NO_MATCH: return "没有听清说话内容，请再试一次";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "未检测到语音输入";
            default: return "语音识别暂不可用（错误码 " + error + "）";
        }
    }
}
