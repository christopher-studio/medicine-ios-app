import Capacitor
import UIKit

/// AppIcon — app-side Capacitor plugin for the alternate-icon picker
/// (native/app-icon.js). Wraps UIApplication's alternate-icon API so the
/// guide home can switch between every registered icon variant:
/// primary (the gouache two-tone capsule, candidate A, `name == nil`),
/// AppIconMetal, AppIconWatercolor, AppIconB and AppIconC
/// (see CFBundleIcons in Info.plist and DECISIONS.md item 11).
///
/// Registered as an instance from ViewController.capacitorDidLoad();
/// it is deliberately NOT an npm plugin, so `cap sync` never touches it.
@objc(AppIconPlugin)
public class AppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppIconPlugin"
    public let jsName = "AppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "supportsAlternateIcons", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCurrentIcon", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setIcon", returnType: CAPPluginReturnPromise)
    ]

    @objc func supportsAlternateIcons(_ call: CAPPluginCall) {
        call.resolve(["supported": UIApplication.shared.supportsAlternateIcons])
    }

    /// Resolves with { name: String? } — nil while the primary icon is
    /// in use, otherwise the CFBundleAlternateIcons key.
    @objc func getCurrentIcon(_ call: CAPPluginCall) {
        if let name = UIApplication.shared.alternateIconName {
            call.resolve(["name": name])
        } else {
            call.resolve(["name": NSNull()])
        }
    }

    /// { name: String? } — pass nil (or omit) to restore the primary
    /// icon. Rejects with the system's own message on failure so the
    /// picker UI can show the error honestly instead of pretending
    /// the icon changed. Note: iOS shows its own confirmation alert
    /// after a successful change; that is system behaviour and cannot
    /// (and should not) be suppressed.
    @objc func setIcon(_ call: CAPPluginCall) {
        let name = call.getString("name")
        DispatchQueue.main.async {
            guard UIApplication.shared.supportsAlternateIcons else {
                call.reject("Alternate icons are not supported on this device.", "UNSUPPORTED", nil)
                return
            }
            UIApplication.shared.setAlternateIconName(name) { error in
                if let error = error {
                    call.reject(error.localizedDescription, "SET_ICON_FAILED", error)
                } else {
                    call.resolve()
                }
            }
        }
    }
}
