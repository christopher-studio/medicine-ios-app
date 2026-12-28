import Capacitor
import UIKit

/// Bridge view controller (Main.storyboard points here instead of the
/// stock CAPBridgeViewController) so app-local plugins can be
/// registered as instances. Currently: AppIconPlugin (alternate app
/// icons). Everything else keeps the stock Capacitor behaviour.
class ViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppIconPlugin())
    }
}
