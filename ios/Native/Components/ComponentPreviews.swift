#if DEBUG
import LongViewCore
import SwiftUI

// Previews of the shared components with invented demo values (never a real figure).

private func demo<T: Decodable>(_ json: String) -> T {
    // shortcut: a bad preview literal crashes the preview, which is the point of a preview-only helper.
    try! JSONDecoder().decode(T.self, from: Data(json.utf8))
}

private let tiles: AlertTiles = demo("""
{"tone":"alert","items":[
 {"key":"r1","tone":"alert","icon":"✕","code":"R1","title":"單一資產","a11y":"R1","value":"31%","gauge":{"value":31,"limit":25,"target":null},
  "chips":[{"label":"上限","a11y":"limit","value":"25%"},{"label":"超出","a11y":"over","value":"6%"}],"link":{"label":"看","a11y":"open","href":"/proposals"}},
 {"key":"r2","tone":"ok","icon":"✓","code":"R2","title":"集中度","a11y":"R2","value":"12%","gauge":{"value":12,"limit":20,"target":null},"chips":[],"link":null}]}
""")

private let facts: [Fact] = demo("""
[{"label":"風險值","value":"NT$1,000","note":"一週","tone":"ok","icon":"✓","a11y":"VaR"},
 {"label":"佔比","value":"3.2%","note":null,"tone":"none","icon":"","a11y":"share"}]
""")

private let tableJSON = """
{"columns":[{"label":"名稱","a11y":"name","end":false},{"label":"甲","a11y":"a","end":true},{"label":"乙","a11y":"b","end":true},{"label":"丙","a11y":"c","end":true}],
 "rows":[{"key":"1","cells":[{"text":"示範","note":null,"end":false,"strong":false,"small":false,"nowrap":true},
  {"text":"1.0%","note":null,"end":true,"strong":false,"small":false,"nowrap":true},{"text":"2.0%","note":"註","end":true,"strong":true,"small":false,"nowrap":true},
  {"text":"3.0%","note":null,"end":true,"strong":false,"small":false,"nowrap":true}]}],"foot":[],"cards":true}
"""
private let table: ScreenTable = demo(tableJSON)
private let fold: Fold<ScreenTable> = demo("{\"summary\":\"示範表\",\"a11y\":\"demo\",\"content\":" + tableJSON + "}")

private let histogram: Histogram = demo("""
{"a11y":"histogram","cutoff":0.05,"cutoffLabel":"風險值",
 "legend":[{"label":"超過","a11y":"a","kind":"rect","line":"accent"},{"label":"其他","a11y":"b","kind":"rect","line":"context"},{"label":"風險值","a11y":"c","kind":"line","line":"text"}],
 "bins":[{"from":-0.08,"to":-0.04,"count":3,"beyond":true,"tip":{"title":"t","value":"v","label":"l","a11y":"a"}},
         {"from":-0.04,"to":0,"count":9,"beyond":false,"tip":{"title":"t","value":"v","label":"l","a11y":"a"}},
         {"from":0,"to":0.04,"count":12,"beyond":false,"tip":{"title":"t","value":"v","label":"l","a11y":"a"}}],
 "xTicks":[{"value":-0.04,"text":"-4%"},{"value":0,"text":"0%"},{"value":0.04,"text":"4%"}],
 "yTicks":[{"value":0,"text":"0"},{"value":5,"text":"5"},{"value":10,"text":"10"}]}
""")

private struct Gallery<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        ScrollView { content.padding(17) }
            .background(Tokens.bg.color)
            .environmentObject(NativeContext())
    }
}

#Preview("Card, facts, alert tiles") {
    Gallery {
        Card(title: "示範", link: demo(#"{"label":"更多","a11y":"more","href":"/x"}"#), info: demo(#"{"text":"說明","a11y":"info"}"#)) {
            FactsView(facts: facts)
            AlertTilesView(tiles: tiles, inCard: true)
        }
    }
}

#Preview("Fold, table, histogram") {
    Gallery {
        Card(title: "風險") {
            FoldView(fold: fold) { ScreenTableView(table: $0) }
            HistogramView(histogram: histogram)
        }
    }
}

#Preview("Problem, unavailable") {
    Gallery {
        ProblemTile(problem: demo(#"{"text":"讀不到資料","a11y":"problem","hint":{"text":"請檢查設定","a11y":"hint"}}"#))
        UnavailableLine(unavailable: demo(#"{"text":"暫時讀不到","a11y":"unavailable"}"#))
    }
}

#Preview("Keyframes") {
    struct Demo: View {
        @State private var on = false
        var body: some View {
            Text("示範").padding(40).keyframes(Motion.heroValue, playing: on).onAppear { on = true }
        }
    }
    return Demo()
}
#endif
