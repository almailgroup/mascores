import { useCallback, useEffect, useMemo, useState } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type AudioOutputKind = "bluetooth" | "speaker" | "earpiece" | "other";

export type AudioOutput = { deviceId: string; label: string; kind: AudioOutputKind };

type NativeAudioRouteState = { speakerOn: boolean; routeKind: string; bluetoothName?: string };
interface NativeAudioRoutePlugin {
  setSpeaker(opts: { enabled: boolean }): Promise<NativeAudioRouteState>;
  getState(): Promise<NativeAudioRouteState>;
  reset(): Promise<void>;
  addListener(event: "routeChange", cb: (state: NativeAudioRouteState) => void): Promise<PluginListenerHandle>;
}

const NativeAudioRoute = registerPlugin<NativeAudioRoutePlugin>("AudioRoute");

/** True when running inside an iOS or Android app build that ships native speaker/Bluetooth routing. */
export function hasNativeAudioRoute(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AudioRoute");
  } catch {
    return false;
  }
}

const BLUETOOTH_PATTERN = /bluetooth|headset|headphone|earbud|buds|airpods|beats|jbl|bose|sony|sennheiser|soundcore|plantronics|jabra|anker|huawei|xiaomi|galaxy buds|car|auto/i;

/** Turns a browser device label into the kind of output the call screen should show. */
export function classifyAudioOutput(label: string): AudioOutputKind {
  if (/receiver|earpiece|handset|communications/i.test(label)) return "earpiece";
  if (BLUETOOTH_PATTERN.test(label)) return "bluetooth";
  if (/speaker|default/i.test(label)) return "speaker";
  return "other";
}

/** Chooses the target browser audio sink id for speaker-on vs speaker-off. */
export function pickAudioSinkId(outputs: AudioOutput[], speakerOn: boolean): string | null {
  const bluetooth = outputs.find((o) => o.kind === "bluetooth");
  const earpiece = outputs.find((o) => o.kind === "earpiece");
  const explicitSpeaker = outputs.find((o) => o.kind === "speaker" && o.deviceId !== "default" && o.deviceId !== "communications");
  const anySpeaker = outputs.find((o) => o.kind === "speaker");
  if (speakerOn) return explicitSpeaker?.deviceId ?? anySpeaker?.deviceId ?? null;
  return bluetooth?.deviceId ?? earpiece?.deviceId ?? outputs.find((o) => o.deviceId === "communications")?.deviceId ?? null;
}

export async function listAudioOutputs(): Promise<AudioOutput[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === "audiooutput")
      .map((device) => ({
        deviceId: device.deviceId,
        label: device.label || `Audio device ${device.deviceId.slice(0, 4)}`,
        kind: classifyAudioOutput(device.label || ""),
      }));
  } catch {
    return [];
  }
}

/** True when this browser can move call audio between outputs (Chromium; not iOS Safari). */
export function canRouteAudio() {
  if (typeof HTMLMediaElement === "undefined") return false;
  return typeof (HTMLMediaElement.prototype as unknown as { setSinkId?: unknown }).setSinkId === "function";
}

/** Sends every playing audio element to `deviceId`, or back to the phone's default output when null. */
export async function applyAudioSink(deviceId: string | null) {
  if (typeof document === "undefined") return;
  const elements = [...document.querySelectorAll("audio, video")] as HTMLMediaElement[];
  await Promise.all(elements.map(async (element) => {
    const withSink = element as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof withSink.setSinkId !== "function") return;
    try {
      await withSink.setSinkId(deviceId ?? "");
    } catch {
      // The device may have disconnected mid-call; the default output keeps working.
    }
  }));
}

/** Speaker / earpiece choice plus the Bluetooth device currently attached. */
export function useAudioRouting() {
  const [outputs, setOutputs] = useState<AudioOutput[]>([]);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [nativeState, setNativeState] = useState<NativeAudioRouteState | null>(null);
  const native = useMemo(() => hasNativeAudioRoute(), []);
  const supported = useMemo(() => canRouteAudio(), []);

  const refresh = useCallback(async () => {
    if (native) {
      try { setNativeState(await NativeAudioRoute.getState()); } catch { /* ignore */ }
    }
    setOutputs(await listAudioOutputs());
  }, [native]);

  useEffect(() => {
    void refresh();
    let nativeListener: PluginListenerHandle | undefined;
    if (native) {
      void NativeAudioRoute.addListener("routeChange", (state) => {
        setNativeState(state);
        setSpeakerOn(state.speakerOn);
      }).then((handle) => { nativeListener = handle; }).catch(() => {});
    }
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    const onChange = () => { void refresh(); };
    media?.addEventListener?.("devicechange", onChange);
    return () => {
      media?.removeEventListener?.("devicechange", onChange);
      void nativeListener?.remove();
      if (native) void NativeAudioRoute.reset().catch(() => {});
    };
  }, [refresh, native]);

  const bluetooth = useMemo<AudioOutput | null>(() => {
    if (nativeState?.bluetoothName) return { deviceId: "native-bluetooth", label: nativeState.bluetoothName, kind: "bluetooth" };
    return outputs.find((output) => output.kind === "bluetooth") ?? null;
  }, [nativeState?.bluetoothName, outputs]);
  const earpiece = useMemo(() => outputs.find((output) => output.kind === "earpiece") ?? null, [outputs]);

  const applyCurrentRoute = useCallback(async (wantSpeaker: boolean) => {
    if (native) {
      try {
        const state = await NativeAudioRoute.setSpeaker({ enabled: wantSpeaker });
        setNativeState(state);
        return;
      } catch {
        // Fall through to browser routing if the native session is temporarily busy.
      }
    }
    await applyAudioSink(pickAudioSinkId(outputs, wantSpeaker));
  }, [native, outputs]);

  useEffect(() => {
    void applyCurrentRoute(speakerOn);
    if (typeof window === "undefined") return;
    const onMounted = () => { void applyCurrentRoute(speakerOn); };
    window.addEventListener("mas-audio-mounted", onMounted);
    return () => window.removeEventListener("mas-audio-mounted", onMounted);
  }, [speakerOn, applyCurrentRoute]);

  const canSwitchSpeaker = native || (supported && outputs.length > 1);

  return {
    outputs,
    bluetooth,
    earpiece,
    supported: canSwitchSpeaker,
    native,
    speakerOn,
    toggleSpeaker: () => {
      setSpeakerOn((current) => {
        const next = !current;
        void applyCurrentRoute(next);
        return next;
      });
    },
  };
}
