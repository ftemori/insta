import UIKit
import Capacitor
import WebKit
import UserNotifications

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// The app's screen: a real iOS tab bar (Liquid Glass on iOS 26+) with one page per tab
/// (Home, Messages, Search, Profile). Each tab keeps its page loaded, so switching is
/// instant and keeps your place. All tabs share one login.
final class TabsViewController: UITabBarController, UITabBarControllerDelegate {
    static let base = "https://www.instagram.com"
    static let userAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1"
    static let allowedHosts = ["instagram.com", "cdninstagram.com", "fbcdn.net", "facebook.com", "fbsbx.com", "facebook.net"]

    private static let tabs: [(id: String, label: String, icon: String, selected: String)] = [
        ("home", "Home", "house", "house.fill"),
        ("messages", "Nachrichten", "paperplane", "paperplane.fill"),
        ("search", "Suche", "magnifyingglass", "magnifyingglass"),
        ("profile", "Profil", "person.crop.circle", "person.crop.circle.fill"),
    ]

    let processPool = WKProcessPool()
    private(set) lazy var scriptSource: String = {
        guard let url = Bundle.main.url(forResource: "inject", withExtension: "js", subdirectory: "public"),
              let source = try? String(contentsOf: url, encoding: .utf8) else { return "" }
        return source
    }()
    private var pages: [String: WebTabViewController] = [:]
    private var avatarURL = ""
    private let tapFeedback = UISelectionFeedbackGenerator()

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        view.backgroundColor = .systemBackground
        tabBar.tintColor = .label
        let symbolConfig = UIImage.SymbolConfiguration(pointSize: 19, weight: .medium)
        viewControllers = Self.tabs.map { tab in
            let page = WebTabViewController(tab: tab.id, owner: self)
            pages[tab.id] = page
            let nav = UINavigationController(rootViewController: page)
            let item = UITabBarItem(title: nil,
                                    image: UIImage(systemName: tab.icon, withConfiguration: symbolConfig),
                                    selectedImage: UIImage(systemName: tab.selected, withConfiguration: symbolConfig))
            item.accessibilityLabel = tab.label
            nav.tabBarItem = item
            return nav
        }
        if #available(iOS 26.0, *) {
            tabBarMinimizeBehavior = .onScrollDown
        }
        // Load Home right away; the other tabs load the first time you open them.
        pages["home"]?.loadViewIfNeeded()
        NotificationCenter.default.addObserver(self, selector: #selector(checkSigning),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        checkSigning()
    }

    /// Reminds you to refresh Insta in SideStore before the 7-day signature runs out.
    @objc private func checkSigning() {
        guard view.window != nil else { return }
        SigningWatch.check(from: self)
    }

    func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
        tapFeedback.selectionChanged()
        if viewController === selectedViewController,
           let page = (viewController as? UINavigationController)?.viewControllers.first as? WebTabViewController {
            page.retap()
        }
        return true
    }

    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        current?.applyChrome(animated: false)
    }

    var current: WebTabViewController? {
        (selectedViewController as? UINavigationController)?.viewControllers.first as? WebTabViewController
    }

    func select(tab: String) {
        guard let index = Self.tabs.firstIndex(where: { $0.id == tab }) else { return }
        selectedIndex = index
        current?.applyChrome(animated: false)
    }

    func setTabBarVisible(_ visible: Bool, animated: Bool) {
        if #available(iOS 18.0, *) {
            if isTabBarHidden == visible { setTabBarHidden(!visible, animated: animated) }
        } else {
            tabBar.isHidden = !visible
        }
    }

    func setUnread(_ count: String) {
        let item = viewControllers?[1].tabBarItem
        item?.badgeValue = count.isEmpty || count == "0" ? nil : count
    }

    /// Your profile picture as the Profile tab icon, like in the real app.
    func setAvatar(_ urlString: String) {
        guard !urlString.isEmpty, urlString != avatarURL, let url = URL(string: urlString) else { return }
        avatarURL = urlString
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data, let image = UIImage(data: data) else { return }
            let plain = Self.circle(image, size: 26, ring: false)
            let ringed = Self.circle(image, size: 26, ring: true)
            DispatchQueue.main.async {
                guard let item = self?.viewControllers?[3].tabBarItem else { return }
                item.image = plain.withRenderingMode(.alwaysOriginal)
                item.selectedImage = ringed.withRenderingMode(.alwaysOriginal)
            }
        }.resume()
    }

    private static func circle(_ image: UIImage, size: CGFloat, ring: Bool) -> UIImage {
        let rect = CGRect(x: 0, y: 0, width: size, height: size)
        return UIGraphicsImageRenderer(size: rect.size).image { _ in
            let inset: CGFloat = ring ? 2.5 : 0
            let photoRect = rect.insetBy(dx: inset, dy: inset)
            if ring {
                UIColor.label.setStroke()
                let path = UIBezierPath(ovalIn: rect.insetBy(dx: 0.75, dy: 0.75))
                path.lineWidth = 1.5
                path.stroke()
            }
            UIBezierPath(ovalIn: photoRect).addClip()
            image.draw(in: photoRect)
        }
    }
}

/// One tab: a native title bar (on Home) over Instagram's page.
final class WebTabViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private static let startPaths = ["home": "/?variant=following", "messages": "/direct/inbox/", "search": "/explore/search/", "profile": "/"]

    let tabID: String
    private weak var owner: TabsViewController?
    private var webView: WKWebView!
    private let refresh = UIRefreshControl()
    /// Fills the status bar area in the page's own background colour, like the real app.
    private let statusBarBlur = UIView()
    private var webTop: NSLayoutConstraint!
    private var scrollObservation: NSKeyValueObservation?
    private var lastOffset: CGFloat = 0
    private var barHiddenByScroll = false
    private var sentTopSpace: CGFloat = -1
    private var showsTitleBar: Bool
    private var showsTabBar = true

    init(tab: String, owner: TabsViewController) {
        self.tabID = tab
        self.owner = owner
        self.showsTitleBar = tab == "home"
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        setUpTitleBar()
        webView = makeWebView()
        view.addSubview(webView)

        // The page starts right below the status bar and runs all the way down,
        // behind the floating tab bar (the page leaves room at its end).
        webTop = webView.topAnchor.constraint(equalTo: view.topAnchor)
        NSLayoutConstraint.activate([
            webTop,
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        setContentScrollView(webView.scrollView)
        scrollObservation = webView.scrollView.observe(\.contentOffset, options: [.new]) { [weak self] scrollView, _ in
            self?.scrolled(scrollView)
        }

        statusBarBlur.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statusBarBlur)
        NSLayoutConstraint.activate([
            statusBarBlur.topAnchor.constraint(equalTo: view.topAnchor),
            statusBarBlur.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            statusBarBlur.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            statusBarBlur.heightAnchor.constraint(equalToConstant: 0),
        ])

        refresh.addTarget(self, action: #selector(pullToRefresh), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        var start = Self.startPaths[tabID] ?? "/"
        if tabID == "profile", let own = UserDefaults.standard.string(forKey: "profilePath"), !own.isEmpty {
            start = own
        }
        if let url = URL(string: TabsViewController.base + start) {
            webView.load(URLRequest(url: url))
        }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        applyChrome(animated: false)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let statusHeight = view.window?.windowScene?.statusBarManager?.statusBarFrame.height
            ?? view.window?.safeAreaInsets.top ?? 0
        for constraint in statusBarBlur.constraints where constraint.firstAttribute == .height {
            constraint.constant = statusHeight
        }
        // The page starts right below the status bar. On Home the title bar floats over it
        // (the page leaves room for it at the top) and slides away while you scroll down.
        if webTop.constant != statusHeight { webTop.constant = statusHeight }
        sendTopSpace()
    }

    private func setUpTitleBar() {
        let wordmark = UILabel()
        wordmark.text = "Insta"
        wordmark.font = UIFont(name: "SnellRoundhand-Bold", size: 30) ?? .systemFont(ofSize: 24, weight: .bold)
        wordmark.isUserInteractionEnabled = true
        wordmark.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(reloadFeed)))
        navigationItem.titleView = wordmark
        let config = UIImage.SymbolConfiguration(pointSize: 20, weight: .regular)
        let create = UIBarButtonItem(image: UIImage(systemName: "plus.app", withConfiguration: config),
                                     style: .plain, target: self, action: #selector(createPost))
        create.accessibilityLabel = "Neuer Beitrag"
        let activity = UIBarButtonItem(image: UIImage(systemName: "heart", withConfiguration: config),
                                       style: .plain, target: self, action: #selector(openActivity))
        activity.accessibilityLabel = "Aktivität"
        navigationItem.leftBarButtonItem = create
        navigationItem.rightBarButtonItem = activity
        navigationController?.navigationBar.tintColor = .label
    }

    /// Shows or hides the title bar and tab bar to match the page.
    func applyChrome(animated: Bool) {
        guard isViewLoaded else { return }
        navigationController?.navigationBar.tintColor = .label
        if !showsTitleBar { barHiddenByScroll = false }
        let hideBar = !showsTitleBar || barHiddenByScroll
        if navigationController?.isNavigationBarHidden != hideBar {
            navigationController?.setNavigationBarHidden(hideBar, animated: animated)
        }
        statusBarBlur.isHidden = false
        if owner?.current === self {
            owner?.setTabBarVisible(showsTabBar, animated: animated)
        }
        view.setNeedsLayout()
    }

    func retap() { run("window.__insta && window.__insta.retap()") }
    /// Tapping "Insta": reload the feed, like pull to refresh.
    @objc private func reloadFeed() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        webView.scrollView.setContentOffset(.zero, animated: false)
        setTitleBar(hidden: false)
        webView.reload()
    }

    /// Title bar on Home: hides while you scroll down, comes back when you scroll up.
    private func scrolled(_ scrollView: UIScrollView) {
        let y = scrollView.contentOffset.y
        let delta = y - lastOffset
        lastOffset = y
        guard showsTitleBar, scrollView.isTracking || scrollView.isDecelerating || y <= 0 else { return }
        if y <= 10 {
            setTitleBar(hidden: false)
        } else if delta > 4 {
            setTitleBar(hidden: true)
        } else if delta < -4 {
            setTitleBar(hidden: false)
        }
    }

    private func setTitleBar(hidden: Bool) {
        guard barHiddenByScroll != hidden, showsTitleBar else { return }
        barHiddenByScroll = hidden
        navigationController?.setNavigationBarHidden(hidden, animated: true)
    }

    /// Tells the page how much room to leave at the top for the title bar.
    private func sendTopSpace() {
        guard let bar = navigationController?.navigationBar else { return }
        let height = bar.frame.height > 0 ? bar.frame.height : 44
        guard height != sentTopSpace, webView != nil else { return }
        sentTopSpace = height
        run("document.documentElement.style.setProperty('--insta-top', '\(Int(height))px')")
    }
    @objc private func createPost() { run("window.__insta && window.__insta.create()") }
    @objc private func openActivity() { run("window.__insta && window.__insta.go('/notifications/')") }

    @objc private func pullToRefresh() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        webView.reload()
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in self?.refresh.endRefreshing() }
    }

    private func run(_ js: String) {
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    private func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.processPool = owner?.processPool ?? WKProcessPool()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let content = config.userContentController
        content.addUserScript(WKUserScript(source: "window.__instaNative = { tab: '\(tabID)', chrome: true };",
                                           injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.addUserScript(WKUserScript(source: owner?.scriptSource ?? "", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.add(WeakMessageHandler(self), name: "insta")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.customUserAgent = TabsViewController.userAgent
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.backgroundColor = .systemBackground
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.translatesAutoresizingMaskIntoConstraints = false
        return webView
    }

    // MARK: Messages from the page

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "tab":
            if let tab = body["tab"] as? String { owner?.select(tab: tab) }
        case "state":
            let header = (body["header"] as? Bool) ?? false
            let tabbar = (body["tabbar"] as? Bool) ?? true
            let changed = header != showsTitleBar || tabbar != showsTabBar
            showsTitleBar = header
            showsTabBar = tabbar
            if changed { applyChrome(animated: true) }
            if let unread = body["unread"] as? String { owner?.setUnread(unread) }
            if let pic = body["pic"] as? String { owner?.setAvatar(pic) }
            if let bg = body["bg"] as? [Double], bg.count >= 3 {
                let color = UIColor(red: bg[0] / 255, green: bg[1] / 255, blue: bg[2] / 255, alpha: 1)
                statusBarBlur.backgroundColor = color
                view.backgroundColor = color
                webView.backgroundColor = color
                webView.scrollView.backgroundColor = color
            }
            if let own = body["profilePath"] as? String, !own.isEmpty {
                UserDefaults.standard.set(own, forKey: "profilePath")
            }
        default:
            break
        }
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        sentTopSpace = -1
        sendTopSpace()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refresh.endRefreshing()
        sentTopSpace = -1
        sendTopSpace()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.allow); return }
        if navigationAction.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "about" || scheme == "blob" || scheme == "data" { decisionHandler(.allow); return }
        let host = url.host?.lowercased() ?? ""
        if (scheme == "https" || scheme == "http"),
           TabsViewController.allowedHosts.contains(where: { host == $0 || host.hasSuffix("." + $0) }) {
            decisionHandler(.allow)
            return
        }
        // Everything else (outside links, app links) opens outside Insta.
        UIApplication.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        // Links meant for a new window open in the same tab.
        if navigationAction.targetFrame == nil {
            webView.load(navigationAction.request)
        }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.prompt)
    }
}

/// Avoids a retain cycle between the web view's content controller and the screen.
final class WeakMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

// MARK: - Signing refresh

/// Apple lets an app signed with a free Apple ID run for 7 days. Nothing inside an app can
/// re-sign itself, so this watches the expiry date that comes with the signature and hands
/// the renewal to SideStore, which re-signs Insta on the iPhone itself (no computer):
/// - reminders 2 days and 1 day before it runs out (local notifications, no server),
/// - a prompt when you open Insta with 2 days or less left, with a button that opens SideStore,
/// - every launch after a refresh re-reads the new date and moves the reminders.
enum SigningWatch {
    private static let reminderIDs = ["insta.signing.2d", "insta.signing.1d"]
    private static let promptKey = "signingPromptShownFor"
    /// SideStore's URL scheme first, then AltStore's as a fallback.
    private static let storeURLs = ["sidestore://", "altstore://"]

    /// When the current signature stops working, read from the provisioning profile
    /// that the signing tool (SideStore, Sideloadly, …) put inside the app.
    static var expiry: Date? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8), in: start.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(
                from: data.subdata(in: start.lowerBound..<end.upperBound), format: nil) as? [String: Any]
        else { return nil }
        return plist["ExpirationDate"] as? Date
    }

    /// Call on every launch and every return to the app.
    static func check(from controller: UIViewController) {
        guard let expiry else { return } // Not signed with a profile (e.g. the simulator).
        scheduleReminders(before: expiry)
        let left = expiry.timeIntervalSinceNow
        guard left < 2 * 86_400 else { return }
        // Ask at most once per signature, so it doesn't nag on every app switch.
        let stamp = String(Int(expiry.timeIntervalSince1970))
        guard UserDefaults.standard.string(forKey: promptKey) != stamp,
              controller.presentedViewController == nil else { return }
        UserDefaults.standard.set(stamp, forKey: promptKey)

        let hours = max(1, Int(left / 3_600))
        let when = hours >= 24 ? "in \(hours / 24) Tag" : "in \(hours) Stunden"
        let alert = UIAlertController(
            title: "Insta läuft \(when) ab",
            message: "Apple lässt Apps mit kostenloser Apple-ID nur 7 Tage laufen. Öffne SideStore und tippe auf „Refresh All“ (LocalDevVPN muss verbunden sein). Danach läuft Insta wieder 7 Tage.",
            preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "SideStore öffnen", style: .default) { _ in openStore() })
        alert.addAction(UIAlertAction(title: "Später", style: .cancel))
        controller.present(alert, animated: true)
    }

    static func openStore(_ remaining: ArraySlice<String>? = nil) {
        let list = remaining ?? storeURLs[...]
        guard let first = list.first, let url = URL(string: first) else { return }
        UIApplication.shared.open(url) { opened in
            if !opened { openStore(list.dropFirst()) }
        }
    }

    private static func scheduleReminders(before expiry: Date) {
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { return }
            center.removePendingNotificationRequests(withIdentifiers: reminderIDs)
            for (id, daysBefore) in zip(reminderIDs, [2.0, 1.0]) {
                let fire = expiry.addingTimeInterval(-daysBefore * 86_400)
                let delay = fire.timeIntervalSinceNow
                guard delay > 60 else { continue }
                let content = UNMutableNotificationContent()
                content.title = daysBefore > 1 ? "Insta läuft in 2 Tagen ab" : "Insta läuft morgen ab"
                content.body = "Öffne SideStore und tippe auf „Refresh All“, dann läuft Insta wieder 7 Tage."
                content.sound = .default
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
                center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
            }
        }
    }
}
