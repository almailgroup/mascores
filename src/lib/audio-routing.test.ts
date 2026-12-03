import { describe, expect, it } from "vitest";
import { classifyAudioOutput } from "./audio-routing";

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
    expect(classifyAudioOutput("HDMI Output")).toBe("other");
    expect(classifyAudioOutput("")).toBe("other");
  });
});
