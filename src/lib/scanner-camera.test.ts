import { beforeEach, describe, expect, it, vi } from "vitest";
import { openScannerCamera } from "./scanner-camera";

const mocks = vi.hoisted(() => ({ platform: "ios", available: true, request: vi.fn(), media: vi.fn() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => mocks.platform, isPluginAvailable: () => mocks.available },
  registerPlugin: () => ({ request: mocks.request }),
}));

describe("scanner camera permission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.platform = "ios"; mocks.available = true;
    mocks.request.mockResolvedValue({ granted: true });
    mocks.media.mockResolvedValue({ id: "camera" });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: mocks.media } });
  });
  it("asks iPhone permission before opening the camera without microphone", async () => {
    await openScannerCamera();
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(mocks.media).toHaveBeenCalledWith({ video: { facingMode: { ideal: "environment" } }, audio: false });
    expect(mocks.request.mock.invocationCallOrder[0]).toBeLessThan(mocks.media.mock.invocationCallOrder[0]!);
  });
  it("does not open hardware after iPhone permission is denied", async () => {
    mocks.request.mockResolvedValue({ granted: false });
    await expect(openScannerCamera()).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(mocks.media).not.toHaveBeenCalled();
  });
  it("keeps browser and older iPhone shells working without the plugin", async () => {
    mocks.available = false;
    await openScannerCamera();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.media).toHaveBeenCalledOnce();
  });
  it("falls back only for unsupported lens constraints", async () => {
    mocks.media.mockRejectedValueOnce(new DOMException("Lens", "OverconstrainedError"));
    await openScannerCamera();
    expect(mocks.media).toHaveBeenLastCalledWith({ video: true, audio: false });
  });
  it("never retries denied website permission", async () => {
    mocks.media.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    await expect(openScannerCamera()).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(mocks.media).toHaveBeenCalledOnce();
  });
});