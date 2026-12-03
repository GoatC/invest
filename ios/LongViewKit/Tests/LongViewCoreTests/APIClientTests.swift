import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
@testable import LongViewCore

private actor MemoryJar: CookieJar {
    var kept: [HTTPCookie]
    init(_ cookies: [HTTPCookie]) { kept = cookies }
    func cookies(for url: URL) async -> [HTTPCookie] { cookiesMatching(kept, url: url) }
    func store(_ cookies: [HTTPCookie]) async {
        kept.removeAll { old in cookies.contains { $0.name == old.name && $0.domain == old.domain && $0.path == old.path } }
        kept.append(contentsOf: cookies)
    }
}

private final class Stub: HTTPTransport, @unchecked Sendable {
    var status = 200
    var body = Data()
    var headers: [String: String] = [:]
    var sent: [URLRequest] = []
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        sent.append(request)
        return (body, HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!)
    }
}

private func cookie(_ name: String, _ value: String, domain: String = "site.example", path: String = "/", secure: Bool = true) -> HTTPCookie {
    var props: [HTTPCookiePropertyKey: Any] = [.name: name, .value: value, .domain: domain, .path: path]
    if secure { props[.secure] = "TRUE" }
    return HTTPCookie(properties: props)!
}

final class APIClientTests: XCTestCase {
    private let root = URL(string: "https://site.example")!

    func testSendsTheWebViewsCookiesAndAsksForThePath() async throws {
        let stub = Stub()
        stub.body = try fixture("boot")
        let jar = MemoryJar([cookie("sb-x-auth-token", "abc"), cookie("other", "1", domain: "elsewhere.example")])
        _ = try await APIClient(root: root, jar: jar, transport: stub).boot()
        XCTAssertEqual(stub.sent.first?.url?.absoluteString, "https://site.example/api/native/v1/boot")
        XCTAssertEqual(stub.sent.first?.value(forHTTPHeaderField: "Cookie"), "sb-x-auth-token=abc")
    }

    func testPutsThePathInTheQuery() async throws {
        let stub = Stub()
        stub.body = try fixture("screen-sample")
        struct Body: Decodable, Sendable { let title: String }
        let model = try await APIClient(root: root, jar: MemoryJar([]), transport: stub).screen("/holdings?view=map", as: Body.self)
        XCTAssertEqual(model.body.title, "總市值")
        let query = URLComponents(url: stub.sent[0].url!, resolvingAgainstBaseURL: false)?.queryItems
        XCTAssertEqual(query, [URLQueryItem(name: "path", value: "/holdings?view=map")])
    }

    func testWritesARefreshedSessionBackToTheJar() async throws {
        let stub = Stub()
        stub.body = try fixture("boot")
        stub.headers = ["Set-Cookie": "sb-x-auth-token=fresh; Path=/; Secure; HttpOnly"]
        let jar = MemoryJar([cookie("sb-x-auth-token", "stale")])
        _ = try await APIClient(root: root, jar: jar, transport: stub).boot()
        let kept = await jar.cookies(for: root)
        XCTAssertEqual(kept.map(\.value), ["fresh"])
    }

    func testNamesTheFailures() async {
        let stub = Stub()
        let client = APIClient(root: root, jar: MemoryJar([]), transport: stub)
        for (status, expected) in [(401, APIError.signedOut), (404, .notNative), (500, .server(500))] {
            stub.status = status
            do {
                _ = try await client.boot()
                XCTFail("\(status) should throw")
            } catch {
                XCTAssertEqual(error as? APIError, expected)
            }
        }
        stub.status = 200
        stub.body = Data("{}".utf8)
        do {
            _ = try await client.boot()
            XCTFail("a body that is not a boot should throw")
        } catch {
            guard case .decoding = error as? APIError else { return XCTFail("\(error)") }
        }
    }

    func testMatchesCookiesByDomainPathAndSecurity() {
        let url = URL(string: "https://app.site.example/api/native/v1/boot")!
        let cookies = [
            cookie("a", "1", domain: ".site.example"),
            cookie("b", "2", domain: "app.site.example", path: "/api"),
            cookie("c", "3", domain: "app.site.example", path: "/other"),
            cookie("d", "4", domain: "notsite.example"),
        ]
        XCTAssertEqual(cookiesMatching(cookies, url: url).map(\.name), ["a", "b"])
        XCTAssertEqual(cookiesMatching([cookie("s", "1", domain: "localhost")], url: URL(string: "http://localhost:3000/")!).count, 0, "a secure cookie stays off plain http")
        XCTAssertEqual(cookiesMatching([cookie("s", "1", domain: "localhost", secure: false)], url: URL(string: "http://localhost:3000/")!).count, 1)
    }
}
