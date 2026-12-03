import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Where the session lives: the web view's cookie store (ios/Native/Host/WebCookieJar.swift), so the
/// web pages and the native screens share one session and never rotate a refresh token apart.
public protocol CookieJar: Sendable {
    func cookies(for url: URL) async -> [HTTPCookie]
    func store(_ cookies: [HTTPCookie]) async
}

public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

/// URLSession with its own cookie handling off: the client sends and keeps cookies through the jar.
public struct URLSessionTransport: HTTPTransport {
    private let session: URLSession

    public init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.httpCookieAcceptPolicy = .never
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        session = URLSession(configuration: configuration)
    }

    public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }
}

public enum APIError: Error, Equatable, Sendable {
    /// 401: no session; the app shows the sign-in page.
    case signedOut
    /// 404: the server builds no screen for this path; the app shows the web page.
    case notNative
    case server(Int)
    case decoding(String)
}

/// The cookies of a jar a request to `url` carries: domain, path, Secure and expiry, as a browser decides.
public func cookiesMatching(_ cookies: [HTTPCookie], url: URL, now: Date = Date()) -> [HTTPCookie] {
    guard let host = url.host?.lowercased() else { return [] }
    let path = url.path.isEmpty ? "/" : url.path
    return cookies.filter { cookie in
        let domain = cookie.domain.lowercased()
        let bare = domain.hasPrefix(".") ? String(domain.dropFirst()) : domain
        let domainOK = host == bare || host.hasSuffix("." + bare)
        let pathOK = path == cookie.path || path.hasPrefix(cookie.path.hasSuffix("/") ? cookie.path : cookie.path + "/") || cookie.path == "/"
        let secureOK = !cookie.isSecure || url.scheme == "https"
        let fresh = cookie.expiresDate.map { $0 > now } ?? true
        return domainOK && pathOK && secureOK && fresh
    }
}

/// The native app's way to the server's /api/native/v1 (lib/native/contract.ts).
public final class APIClient: Sendable {
    public let root: URL
    private let jar: CookieJar
    private let transport: HTTPTransport

    public init(root: URL, jar: CookieJar, transport: HTTPTransport = URLSessionTransport()) {
        self.root = root
        self.jar = jar
        self.transport = transport
    }

    public func boot() async throws -> NativeBoot {
        try await get(root.appendingPathComponent("api/native/v1/boot"))
    }

    /// One screen's model; `path` is the site path, query included.
    public func screen<Body: Decodable & Sendable>(_ path: String, as _: Body.Type = Body.self) async throws -> ScreenEnvelope<Body> {
        try await get(screenURL(path))
    }

    /// The same screen model as bytes, for the memory cache (ScreenCache keeps what the server sent).
    public func screenData(_ path: String) async throws -> Data {
        try await data(from: screenURL(path))
    }

    private func screenURL(_ path: String) -> URL {
        var components = URLComponents(url: root.appendingPathComponent("api/native/v1/screen"), resolvingAgainstBaseURL: false)!
        components.queryItems = [URLQueryItem(name: "path", value: path)]
        return components.url!
    }

    private func get<T: Decodable>(_ url: URL) async throws -> T {
        let data = try await data(from: url)
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw APIError.decoding(String(describing: error)) }
    }

    private func data(from url: URL) async throws -> Data {
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        for (name, value) in HTTPCookie.requestHeaderFields(with: await jar.cookies(for: url)) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        let (data, response) = try await transport.send(request)
        // The proxy refreshes the session on this request too: keep what it sets, or the web view's token goes stale.
        let headers = response.allHeaderFields.reduce(into: [String: String]()) { fields, pair in
            if let name = pair.key as? String, let value = pair.value as? String { fields[name] = value }
        }
        let set = HTTPCookie.cookies(withResponseHeaderFields: headers, for: url)
        if !set.isEmpty { await jar.store(set) }
        switch response.statusCode {
        case 200: return data
        case 401: throw APIError.signedOut
        case 404: throw APIError.notNative
        default: throw APIError.server(response.statusCode)
        }
    }
}
