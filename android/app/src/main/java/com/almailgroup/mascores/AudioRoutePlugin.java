package com.almailgroup.mascores;

import android.bluetooth.BluetoothHeadset;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

@CapacitorPlugin(name = "AudioRoute")
public class AudioRoutePlugin extends Plugin {
  private BroadcastReceiver routeReceiver;

  @Override
  public void load() {
    super.load();
    IntentFilter filter = new IntentFilter();
    filter.addAction(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED);
    filter.addAction(Intent.ACTION_HEADSET_PLUG);
    filter.addAction(BluetoothHeadset.ACTION_CONNECTION_STATE_CHANGED);
    routeReceiver = new BroadcastReceiver() {
      @Override
      public void onReceive(Context context, Intent intent) {
        notifyListeners("routeChange", buildState());
      }
    };
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      getContext().registerReceiver(routeReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
    } else {
      getContext().registerReceiver(routeReceiver, filter);
    }
  }

  @Override
  protected void handleOnDestroy() {
    super.handleOnDestroy();
    if (routeReceiver != null) {
      try { getContext().unregisterReceiver(routeReceiver); } catch (Exception ignored) {}
      routeReceiver = null;
    }
  }

  private AudioManager audioManager() {
    return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
  }

  private JSObject buildState() {
    JSObject out = new JSObject();
    AudioManager am = audioManager();
    if (am == null) {
      out.put("speakerOn", true);
      out.put("routeKind", "speaker");
      return out;
    }

    boolean speakerOn = false;
    String bluetoothName = null;
    String routeKind = "earpiece";

    // Check connected Bluetooth audio output devices.
    AudioDeviceInfo[] outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
    for (AudioDeviceInfo dev : outputs) {
      int type = dev.getType();
      if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
          || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
          || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET)) {
        CharSequence name = dev.getProductName();
        bluetoothName = (name != null && name.length() > 0) ? name.toString() : "Bluetooth";
        break;
      }
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      AudioDeviceInfo current = am.getCommunicationDevice();
      if (current != null) {
        int type = current.getType();
        if (type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
          speakerOn = true;
          routeKind = "speaker";
        } else if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type == AudioDeviceInfo.TYPE_BLE_HEADSET) {
          routeKind = "bluetooth";
        } else if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type == AudioDeviceInfo.TYPE_USB_HEADSET) {
          routeKind = "wired";
        } else {
          routeKind = "earpiece";
        }
      } else {
        speakerOn = am.isSpeakerphoneOn();
        routeKind = speakerOn ? "speaker" : (bluetoothName != null ? "bluetooth" : "earpiece");
      }
    } else {
      speakerOn = am.isSpeakerphoneOn();
      routeKind = speakerOn ? "speaker" : (am.isBluetoothScoOn() ? "bluetooth" : "earpiece");
    }

    out.put("speakerOn", speakerOn);
    out.put("routeKind", routeKind);
    if (bluetoothName != null) out.put("bluetoothName", bluetoothName);
    return out;
  }

  @PluginMethod
  public void setSpeaker(PluginCall call) {
    boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
    AudioManager am = audioManager();
    if (am == null) { call.reject("Audio service unavailable"); return; }

    am.setMode(AudioManager.MODE_IN_COMMUNICATION);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      List<AudioDeviceInfo> devices = am.getAvailableCommunicationDevices();
      AudioDeviceInfo target = null;
      if (enabled) {
        for (AudioDeviceInfo dev : devices) {
          if (dev.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) { target = dev; break; }
        }
      } else {
        // Prefer Bluetooth or wired headset when speaker is turned off, otherwise earpiece.
        int[] priority = new int[] {
          AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
          AudioDeviceInfo.TYPE_BLE_HEADSET,
          AudioDeviceInfo.TYPE_WIRED_HEADSET,
          AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
          AudioDeviceInfo.TYPE_USB_HEADSET,
          AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        };
        outer:
        for (int wanted : priority) {
          for (AudioDeviceInfo dev : devices) {
            if (dev.getType() == wanted) { target = dev; break outer; }
          }
        }
      }
      if (target != null) {
        am.setCommunicationDevice(target);
      } else {
        am.clearCommunicationDevice();
      }
    } else {
      if (enabled) {
        if (am.isBluetoothScoOn()) { am.stopBluetoothSco(); am.setBluetoothScoOn(false); }
        am.setSpeakerphoneOn(true);
      } else {
        am.setSpeakerphoneOn(false);
      }
    }
    call.resolve(buildState());
  }

  @PluginMethod
  public void getState(PluginCall call) {
    call.resolve(buildState());
  }

  @PluginMethod
  public void reset(PluginCall call) {
    AudioManager am = audioManager();
    if (am != null) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        am.clearCommunicationDevice();
      } else {
        am.setSpeakerphoneOn(false);
        if (am.isBluetoothScoOn()) { am.stopBluetoothSco(); am.setBluetoothScoOn(false); }
      }
      am.setMode(AudioManager.MODE_NORMAL);
    }
    call.resolve();
  }
}