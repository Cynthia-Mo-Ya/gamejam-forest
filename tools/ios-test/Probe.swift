// A disposable WKWebView host for the iOS simulator. The browser and
// game keep their own frame clocks. Only the probe writes to Documents.
import UIKit
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = Host.self
        return config
    }
}

final class Host: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: scene)
        w.rootViewController = Probe()
        window = w
        w.makeKeyAndVisible()
    }
}

final class Probe: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    let mode = CommandLine.arguments[1]
    var events = [Any]()
    var web: WKWebView!
    var started = false
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }
    override var prefersStatusBarHidden: Bool { true }

    func record(_ event: Any) {
        events.append(event)
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(mode + ".json")
        let data = try! JSONSerialization.data(withJSONObject: events, options: [.prettyPrinted, .sortedKeys])
        try! data.write(to: url, options: .atomic)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let controller = config.userContentController
        controller.add(self, name: "qa")
        let url = Bundle.main.url(forResource: "probe", withExtension: "js")!
        let test = try! String(contentsOf: url, encoding: .utf8)
        let args = try! JSONSerialization.data(withJSONObject: Array(CommandLine.arguments.dropFirst()))
        let source = "(" + test + ")(..." + String(decoding: args, as: UTF8.self) + ")"
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.isScrollEnabled = false
        view.addSubview(web)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight))
        start()
    }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); start() }
    func start() {
        guard !started, view.window != nil, view.bounds.width > view.bounds.height else { return }
        started = true
        record(["name": "start", "size": String(describing: view.bounds)])
        if mode == "offline" || mode == "douyin" {
            let file = Bundle.main.url(forResource: mode == "douyin" ? "Douyin" : "TimberValley", withExtension: "html")!
            web.loadFileURL(file, allowingReadAccessTo: file)
        } else {
            web.load(URLRequest(url: URL(string: CommandLine.arguments[2])!))
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        record(["name": "fail", "text": "Web content process terminated"])
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        record(["name": "fail", "text": error.localizedDescription])
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        record(message.body)
    }
}
