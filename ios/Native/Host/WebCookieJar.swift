import Foundation
import LongViewCore
import WebKit

/// The web view's own cookie store as the native client's jar (docs/prd/12-native-app.md, "Session"):
/// one session for the web pages and the native screens, so neither rotates the refresh token on its own.
@MainActor
final class WebCookieJar: CookieJar {
    private var cookieStore: WKHTTPCookieStore { WKWebsiteDataStore.default().httpCookieStore }

    func cookies(for url: URL) async -> [HTTPCookie] {
        cookiesMatching(await cookieStore.allCookies(), url: url)
    }

    func store(_ cookies: [HTTPCookie]) async {
        let now = Date()
        for cookie in cookies {
            if let expires = cookie.expiresDate, expires <= now {
                // An expired Set-Cookie deletes the cookie, as a browser does: Supabase drops a session chunk this way.
                await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
                    cookieStore.delete(cookie) { done.resume() }
                }
            } else {
                await cookieStore.setCookie(cookie)
            }
        }
    }
}
