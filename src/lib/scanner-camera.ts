import { Capacitor, registerPlugin } from "@capacitor/core";

const CameraAccess = registerPlugin<{ request(): Promise<{ granted: boolean }> }>("CameraAccess");

export async function openScannerCamera(): Promise<MediaStream> {
  if (Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("CameraAccess")) {
    const permission = await CameraAccess.request();
    if (!permission.granted) throw new DOMException("Camera permission denied", "NotAllowedError");
  }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera unavailable");
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
  } catch (error) {
    // Retry unsupported lens constraints, never a denied permission.
    if (!(error instanceof DOMException) || error.name !== "OverconstrainedError") throw error;
    return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}