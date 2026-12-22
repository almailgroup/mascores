import AVFoundation
import Capacitor

// Requests Apple's camera permission without opening or locking a capture session.
// WebKit/Capacitor still handles the subsequent website permission prompt.
@objc(CameraAccess)
public class CameraAccessPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CameraAccessPlugin"
    public let jsName = "CameraAccess"
    public let pluginMethods = [CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized:
                call.resolve(["granted": true])
            case .notDetermined:
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    DispatchQueue.main.async { call.resolve(["granted": granted]) }
                }
            case .denied, .restricted:
                call.resolve(["granted": false])
            @unknown default:
                call.resolve(["granted": false])
            }
        }
    }
}