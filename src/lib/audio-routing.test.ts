import { describe, expect, it } from "vitest";
import { classifyAudioOutput, pickAudioSinkId, type AudioOutput } from "./audio-routing";

describe("private call audio routing", () => {
  it("recognises Bluetooth outputs by their published device names", () => {
    expect(classifyAudioOutput("AirPods Pro (Bluetooth)")).toBe("bluetooth");
    expect(classifyAudioOutput("JBL Tune 510BT")).toBe("bluetooth");
    expect(classifyAudioOutput("Samsung Galaxy Buds2")).toBe("bluetooth");
    expect(classifyAudioOutput("Car Bluetooth Audio")).toBe("bluetooth");
  });

  it("keeps the built-in speaker and earpiece apart from Bluetooth", () => {
    expect(classifyAudioOutput("Speakers (Default)")).toBe("speaker");
    expect(classifyAudioOutput("default")).toBe("speaker");
    expect(classifyAudioOutput("Phone Receiver")).toBe("earpiece");
    expect(classifyAudioOutput("Communications")).toBe("earpiece");
    expect(classifyAudioOutput("HDMI Output")).toBe("other");
    expect(classifyAudioOutput("")).toBe("other");
  });

  it("picks the explicit speaker when speaker is on, and Bluetooth or earpiece when speaker is off", () => {
    const outputs: AudioOutput[] = [
      { deviceId: "default", label: "Default", kind: "speaker" },
      { deviceId: "spk-1", label: "Phone Speaker", kind: "speaker" },
      { deviceId: "ear-1", label: "Phone Receiver", kind: "earpiece" },
      { deviceId: "bt-1", label: "AirPods Pro", kind: "bluetooth" },
    ];
    expect(pickAudioSinkId(outputs, true)).toBe("spk-1");
    expect(pickAudioSinkId(outputs, false)).toBe("bt-1");
    expect(pickAudioSinkId(outputs.filter((o) => o.kind !== "bluetooth"), false)).toBe("ear-1");
  });
});
