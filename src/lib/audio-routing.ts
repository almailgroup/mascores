import { useCallback, useEffect, useMemo, useState } from "react";

export type AudioOutputKind = "bluetooth" | "speaker" | "earpiece" | "other";

export type AudioOutput = { deviceId: string; label: string; kind: AudioOutputKind };

const BLUETOOTH_PATTERN = /bluetooth|headset|headphone|earbud|buds|airpods|beats|jbl|bose|sony|sennheiser|soundcore|plantronics|jabra|anker|huawei|xiaomi|galaxy buds|car|auto/i;

/** Turns a browser device label into the kind of output the call screen should show. */
export function classifyAudioOutput(label: string): AudioOutputKind {
  if (/receiver|earpiece/i.test(label)) return "earpiece";
  if (BLUETOOTH_PATTERN.test(label)) return "bluetooth";
  if (/speaker|default/i.test(label)) return "speaker";
  return "other";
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
  const supported = useMemo(() => canRouteAudio(), []);

  const refresh = useCallback(async () => {
    setOutputs(await listAudioOutputs());
  }, []);

  useEffect(() => {
    void refresh();
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (!media?.addEventListener) return;
    const onChange = () => { void refresh(); };
    media.addEventListener("devicechange", onChange);
    return () => media.removeEventListener("devicechange", onChange);
  }, [refresh]);

  const bluetooth = useMemo(() => outputs.find((output) => output.kind === "bluetooth") ?? null, [outputs]);
  const earpiece = useMemo(() => outputs.find((output) => output.kind === "earpiece") ?? null, [outputs]);

  useEffect(() => {
    void applyAudioSink(speakerOn ? null : (bluetooth?.deviceId ?? earpiece?.deviceId ?? null));
  }, [speakerOn, bluetooth?.deviceId, earpiece?.deviceId]);

  return {
    outputs,
    bluetooth,
    earpiece,
    supported,
    speakerOn,
    toggleSpeaker: () => setSpeakerOn((current) => !current),
  };
}
