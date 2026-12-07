package com.rhythmai.smartschedule;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;

@CapacitorPlugin(
    name = "VoiceInput",
    permissions = @Permission(alias = "microphone", strings = Manifest.permission.RECORD_AUDIO)
)
public class VoiceInputPlugin extends Plugin {

    private SpeechRecognizer recognizer;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean isListening = false;

    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean available = SpeechRecognizer.isRecognitionAvailable(getContext());
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }

    @PluginMethod
    public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermissionResult");
            return;
        }
        beginListeningOnMain(call);
    }

    @PermissionCallback
    private void micPermissionResult(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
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
                        ev.put("code", error);
                        ev.put("message", mapError(error));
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
