# 原生 App：交接到 Mac 上的 Claude Code

這份文件教你把「SwiftUI 原生 App」的工程，從雲端 session 交給你 Mac 上的 Claude Code 繼續做。第 4 節的準備只做一次；之後每個階段回到第 5 節貼 prompt 就好。

## 0. 現在做到哪裡

| 項目 | 狀態 |
| --- | --- |
| 規格（[docs/prd/12-native-app.md](prd/12-native-app.md)） | 完成 |
| 總計畫與分工 | 完成 |
| 第 0 階段：共用底層 | 完成：網站端的畫面資料 API、顏色與動畫的產生器、Swift 套件 LongViewCore、App 內的主題／字型／動畫工具、截圖比對工具、CI |
| 第 1 階段：儀表板 | 計畫寫好，等你在 Mac 上開工 |
| 第 2–6 階段 | 每個階段開始時，由 Opus 照總計畫寫該階段的計畫 |

App 現在看起來、用起來和之前完全一樣：設定 `native_app` 是空的，一個原生畫面都還沒打開。

三個設計重點：

- **數字只在伺服器算一次。** 原生畫面讀的資料，由網站用同一份程式現算（`/api/native/v1/screen`），不另外存資料表；存檔後馬上是新的，網頁和 App 不會對不上。
- **原生畫面蓋在網頁上面。** 網頁一直在下面當安全網：資料讀不到、出錯、或那一頁還沒做原生版，就自動露出網頁版，不會空白。
- **每個畫面過六關才打開。** F1 顏色、F2 字型、F3 動畫（逐格比對）、F4 文字與數字、F5 版面（截圖比對）、F6 行為清單。由「畫面裁判」判定，再由你在手機上用一週決定要不要留。

## 1. 為什麼要換到 Mac

雲端 session 沒有 Xcode 和模擬器。原生畫面要和網頁一模一樣，必須在模擬器裡量網頁、截圖、逐格比對動畫，這些只有 Mac 做得到。

只有一件事留在雲端：每個階段結束前的網頁回歸檢查（e2e），它只能在雲端的 Linux 上跑（第 6 節）。

## 2. 這次交給你的東西

| 檔案 | 用途 |
| --- | --- |
| `docs/native-handoff.md` | 本文件 |
| `docs/prd/12-native-app.md` | 規格：原生畫面怎麼和網頁共存、六道關卡 |
| `docs/superpowers/plans/2026-12-03-native-app-master-plan.md` | 總計畫：分工、六個階段、每一頁的移植步驟、全部頁面清單 |
| `docs/superpowers/plans/2026-12-03-native-phase-0-foundation.md` | 第 0 階段做了什麼（程式裡實際的名稱） |
| `docs/superpowers/plans/2026-12-03-native-phase-1-dashboard.md` | 第 1 階段：儀表板的 13 個 task 與 17 項行為清單 |
| `.claude/agents/*.md` | 四個子代理（下一節） |

## 3. 團隊怎麼分工

你只跟一個 Claude 說話：Opus，思考程度 Max，它是總指揮。它把計畫裡的每個 task 交給一個子代理，做完交給審查員，通過了才做下一個。

| 角色 | 模型 | 檔案（`.claude/agents/`） | 做什麼 |
| --- | --- | --- | --- |
| 總指揮 | Opus | （主對話） | 派工、跑驗證、判斷、跟你說明、寫下一階段的計畫 |
| 工程師 | Sonnet | `native-implementer.md` | 一個 task 從測試寫到程式完成 |
| 審查員 | Sonnet | `native-reviewer.md` | 每個 task 之後檢查：有沒有照計畫、有沒有違反規則；只回報，不動手改 |
| 助理 | Haiku | `native-chore.md` | 產生檔案、跑模擬器量測與截圖、更新文件 |
| 畫面裁判 | Opus | `fidelity-judge.md` | 每個畫面打開前，看截圖、差異圖和逐格動畫，判定通過或列出要修的地方 |

計畫裡 task 標題後面的 **[Sonnet]**、**[Haiku]**、**[Opus]**，就是那個 task 交給誰。Claude Code 會自動讀到這四個檔案，不用另外設定。

## 4. Mac 上一次性準備

每一步後面寫了「應該看到」什麼。看到的不一樣，就把畫面貼給 Claude 問。

### 4.1 合併這次的 PR，更新資料庫

1. 在 GitHub 合併這次的 PR。
2. 打開「終端機」，進到專案資料夾（把路徑換成你的）：

   ```bash
   cd ~/invest
   git checkout main && git pull
   npx supabase db push
   ```

   應該看到：`db push` 列出 1 個新的 migration（`20261203100000_native_app.sql`），輸入 `Y`。它在設定表加一列 `native_app`，值是空的，所以 App 不會有任何改變。

### 4.2 本機網站

模擬器裡的 App 會連你 Mac 上跑的網站（`http://localhost:3000`），量到的才是你真正的頁面。

1. 確認 Node 版本：`node -v`，應該是 v20.12 以上。
2. 安裝套件：`npm ci`。
3. 建立 `.env.local`（git 不會上傳它）：

   ```bash
   cp .env.example .env.local
   open -e .env.local
   ```

   只要填兩行：`NEXT_PUBLIC_SUPABASE_URL` 和 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。值在 Vercel → 你的專案 → **Settings → Environment Variables**，和網站用的一樣。這兩個值本來就是公開的；secret key 和資料庫密碼不要放進來。
4. 開網站：`npm run dev`。應該看到 `Local: http://localhost:3000`。**這個終端機視窗之後一直開著。**
5. 用 Safari 打開 `http://localhost:3000`，用平常的帳號登入，應該看到你的儀表板。

### 4.3 Xcode 與模擬器

Xcode 已經照 [docs/ios-app.md](ios-app.md) 裝好。另外開一個終端機視窗做下面幾步：

1. 確認終端機用的是 Xcode：`xcode-select -p` 應該印出 `/Applications/Xcode.app/Contents/Developer`。不是的話，執行 `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`（會問 Mac 的登入密碼）。
2. 確認有 iOS 26 模擬器：`xcrun simctl list runtimes | grep iOS`，應該看到 `iOS 26`。沒有的話：Xcode → **Settings → Components**，在 iOS 26 那一列按 **Get**。
3. 安裝產生 Xcode 專案的工具（新增 Swift 檔時要用）：

   ```bash
   gem install --user-install xcodeproj -v 1.28.1
   ```

   應該看到 `Successfully installed xcodeproj-1.28.1`。版本固定在 1.28.1，產生的專案檔才會和雲端產生的一樣。如果出現錯誤，把訊息貼給 Claude，它會改用 Homebrew 的 Ruby 處理。
4. 確認 Swift 套件正常：`swift test --package-path ios/LongViewKit`，最後應該看到 `with 0 failures`。

在 `fidelity` 模擬器裡登入不用現在做：第 1 階段的 Task 3 把工具做好後，Claude 會停下來請你做（5.3）。

### 4.4 Claude Code

1. 在專案資料夾執行 `claude`。
2. 輸入 `/model`，選 Opus，思考程度（effort）調到 Max，和你這次在雲端用的一樣。
3. 確認 skills：
   - **superpowers**：輸入 `/plugin`，看已安裝的清單裡有沒有 superpowers。沒有的話，在同一個畫面加入 marketplace `obra/superpowers-marketplace`，安裝 `superpowers`，再重開 Claude Code。
   - **ponytail**：你自己的 skill。在終端機執行 `ls ~/.claude/skills`，看到 `ponytail` 就好。沒有也能做：四個子代理的檔案裡已經寫了它的規則。
4. 確認子代理：輸入 `/agents`，應該看到 `native-implementer`、`native-reviewer`、`native-chore`、`fidelity-judge` 四個。
5. GitHub：Claude 要能 push 和開 PR。在終端機執行 `gh auth status`。沒裝 `gh` 的話，執行 `brew install gh`，再執行 `gh auth login`（選 GitHub.com、HTTPS、用瀏覽器登入）。不想裝也可以：Claude 會 push 分支，再請你在 GitHub 網頁按 **Compare & pull request**。

## 5. 開工：第 1 階段（儀表板）

### 5.1 開始前

- 一個終端機視窗開著 `npm run dev`。
- 手機不用接。

### 5.2 在 Claude Code 貼上這段

```text
你是 Long-View 原生 iOS App 重寫的總指揮。這個 session 執行第 1 階段：儀表板。

先依序讀：CLAUDE.md、docs/PRD.md、docs/CODEMAP.md、docs/prd/12-native-app.md、
docs/superpowers/plans/2026-12-03-native-app-master-plan.md、
docs/superpowers/plans/2026-12-03-native-phase-0-foundation.md（已經做好的東西，名稱以它為準）、
docs/superpowers/plans/2026-12-03-native-phase-1-dashboard.md（這次要做的）、docs/native-handoff.md。

怎麼做：
1. 從最新的 main 開分支 native/phase-1-dashboard。
2. 用 superpowers:subagent-driven-development，照順序執行第 1 階段計畫的 Task 1 到 13。
3. 每個 task 交給 .claude/agents/ 的子代理：標 [Sonnet] 或沒標的給 native-implementer，[Haiku] 給 native-chore，Task 12 給 fidelity-judge；Task 13 標 [Opus] 的步驟（push、雲端 e2e、PR）由你自己做。每個 task 做完交給 native-reviewer；它列的問題交回同一個 implementer 修，再審，直到乾淨。給子代理的 prompt 要放：該 task 的全文、第 1 階段計畫的 Global Constraints 和 Review Focus、總計畫的 Global Constraints；給 implementer 的還要叫它用 ponytail skill（full）。
4. 你自己只派工、跑驗證並讀輸出、做判斷、跟我說明；除了一行的小修，不自己寫畫面程式。
5. 每個 task 審查通過後：在計畫檔把它的方框打勾，commit 並 push。
6. 動到 ios/ 的 push 之後，等 "iOS shell build" workflow：兩個 Xcode 版本的 build、core、look 都通過，而且 look 的截圖和改動前一樣（選中分頁的玻璃邊緣反光這種 main 自己跑兩次也會不同的地方不算），才做下一個 task。job 如果因為「not acquired by Runner」被取消，那是 GitHub 的 Mac 機器不夠，重跑那幾個 job 就好。

絕對不能做：
- 改到網頁或外殼現有任何看得到、動得到的地方。設定 native_app 是空的時候，App 必須和現在一模一樣。
- 手改任何標著「Generated by npm run native:gen」的檔案（Tokens.swift、Motion.swift、Timing.swift、fixtures）。
- 把我的真實數字放進 git：截圖、dump、影片只放 ios/tests/fidelity/out/；測試和 fixture 只用示範資料。
- 加第三方套件，或用到付費 Apple 帳號才有的功能。

要停下來找我的時候（用簡單的繁體中文說要我做什麼、為什麼）：
- Task 3：第一次在 fidelity 模擬器裡登入。
- Task 10：左緣滑動返回無法和網頁一樣時，請我決定。
- Task 13：雲端 e2e。告訴我分支名，我照 docs/native-handoff.md 第 6 節去跑。
- 任何要我安裝、登入或改設定的步驟，先解釋再做。

npm run dev（http://localhost:3000）由我在另一個終端機開著；連不上就提醒我，不要改 .env.local。

全部完成、fidelity-judge 判定通過、雲端 e2e 沒問題之後：用 superpowers:requesting-code-review 審整個分支，然後直接開 PR 到 main（CLAUDE.md 的規則，不用問我），PR 裡寫出只有我的手機看得出來、要我確認的事。每個 task 結束時，用一兩句中文告訴我進度。
```

### 5.3 過程中會叫到你的時候

| 時候 | 你要做的 |
| --- | --- |
| Claude 要執行指令或改檔案 | 看懂就按允許。常用的 `npm`、`swift`、`xcodebuild`、`git` 可以選以後都允許。 |
| Task 3：第一次在 `fidelity` 模擬器登入 | 模擬器視窗會出現 App 的登入頁（沒看到視窗的話，打開「模擬器」App）。用滑鼠點欄位，用鍵盤輸入 email 和密碼，按登入。之後這台模擬器會記得。 |
| Task 10：左緣滑動返回 | 原生畫面如果做不到和網頁一樣，Claude 會說明差在哪，請你決定。 |
| Task 13：雲端 e2e | 照第 6 節開一個雲端 session 貼 prompt，跑完把結論貼回 Mac 上的 Claude。 |
| CI 的 job 被取消，寫著「not acquired by Runner」 | GitHub 的 Mac 機器暫時不夠，不是程式壞掉；Claude 會重跑。 |

### 5.4 中斷了怎麼辦

每個 task 做完都會 commit，並在計畫檔打勾。中斷了（關掉視窗、對話太長）就開一個新的 Claude Code，貼同一段 prompt，最後加一句：「從計畫裡第一個還沒打勾的 task 繼續。」

## 6. 雲端 e2e 檢查（每個階段結束前一次）

e2e 會建置整個網站，在 Chromium 裡走過每一頁。這裡用它證明：這個階段沒有改到網頁任何看得到的東西。

1. 打開 claude.ai/code，選 GoatC/invest，開一個新 session。
2. 貼上下面這段。分支名換成 Mac 上的 Claude 給你的（第 1 階段是 `native/phase-1-dashboard`）：

   ```text
   這是 GoatC/invest。請在分支 native/phase-1-dashboard 上做網頁回歸檢查：這個分支只應該加了看不見的屬性和給 iOS 外殼的欄位，所有網頁的文字和畫面必須和 main 一樣。

   1. 讀 CLAUDE.md 和 tests/e2e/README.md。
   2. 準備 main：git fetch origin main native/phase-1-dashboard，git worktree add /tmp/e2e-main origin/main，在 /tmp/e2e-main 執行 npm ci。
   3. 跑三次 npm run test:e2e，每次都加 E2E_NIGHTLY=0 和各自的 E2E_HOME、TEXT_REPORT（例如 E2E_HOME=/tmp/e2e-out-main1 E2E_NIGHTLY=0 TEXT_REPORT=/tmp/text-main1.json）：在 /tmp/e2e-main 跑 main 兩次；回到 repo，git checkout native/phase-1-dashboard，npm ci，跑分支一次。
   4. 這個分支改了給外殼的橋接（bridge）時，也要量換頁速度：main 和分支各跑一次 E2E_DRIVER=bench.mjs npm run test:e2e，各加 BENCH_REPORT=/tmp/bench-main.json 和 BENCH_REPORT=/tmp/bench-branch.json。比較開啟時間和每次換頁的時間：分支不能比 main 慢。差距超過兩次之間的雜訊，就要查出原因。
   5. 比較：
      - 三次的 ok、FAIL、skip 要一樣。main 本來就 FAIL 的步驟不算這個分支的問題，但要列出來。
      - 三份 TEXT_REPORT 把時間（時:分、秒）去掉後要相同。
      - 截圖：兩次 main 之間就會不同的地方是雜訊：資料提示（toast）滑進滑出的時機、串流的提醒橫幅何時出現、按鈕過場、圖表動畫停在哪一格、時間。分支和 main 的差異都屬於這幾種，就算相同；其他差異都要查出原因。看不準的截圖，分支再跑一次確認。
   6. 差異是這個分支造成的，就在分支上修（只修造成差異的地方），commit 並 push 到 native/phase-1-dashboard，再比一次。
   7. 用繁體中文回報：三次各幾個 ok、FAIL、skip，TEXT_REPORT 是否相同，有差異的截圖和原因，bench 兩邊的時間，修了什麼。不要開 PR。
   ```

3. 跑完（加上 bench 大約 20 到 30 分鐘）把它的結論貼回 Mac 上的 Claude。

## 7. 打開原生儀表板（第 1 階段合併後）

1. 合併 PR 後，在 Mac 上更新程式，接上手機重裝 App（和每週重裝一樣，[docs/ios-app.md](ios-app.md) 第 6 節）：

   ```bash
   git checkout main && git pull
   npm run ios
   ```

2. Supabase → **SQL Editor → New query**，貼上後按 **Run**：

   ```sql
   update public.config set value = '{"screens": ["dashboard"]}' where key = 'native_app';
   select value, updated_at from public.config where key = 'native_app';
   ```

   應該看到 `{"screens": ["dashboard"]}`。一列都沒有的話，表示 4.1 的 `db push` 還沒做。
3. 手機上把 App 完全關掉（從螢幕底部往上滑到一半停住，叫出 App 切換器，把 App 往上滑掉），再打開。App 只在打開時讀這個設定。

### 回到網頁版（任何時候）

```sql
update public.config set value = '{"screens": []}' where key = 'native_app';
```

再把 App 完全關掉重開，就和現在一模一樣。不用重裝。

## 8. 只有你的手機看得出來的事（試用的一週請留意）

模擬器沒有震動，也沒有真的手指和行動網路。下面這些請在手機上確認；要對照網頁版，就用第 7 節的 SQL 切回去比。

| # | 確認 |
| --- | --- |
| 1 | 打開 App：封面掀開的時機、海報的開場動畫，和以前一樣 |
| 2 | 如果這週剛好跨過一個 10 萬的整數：圓環動畫只跑一次，只震動一次 |
| 3 | 上下捲動的順暢度；工具列在海報上透明，往下捲時分頁列的樣子 |
| 4 | 下拉更新：白色轉圈，放開後數字更新 |
| 5 | 從畫面左緣往右滑返回 |
| 6 | 行動網路下打開 App 多快出現數字；開飛航模式再打開，應該看到網頁版的畫面，不是空白 |
| 7 | 你平常用的字級、深色模式自動切換、「減少動態效果」 |
| 8 | 從推播或 App 內提醒點進來，落在正確的頁面 |
| 9 | 點每個小卡和連結都開到對的頁面，返回後回到儀表板 |

有任何不一樣：先用第 7 節的 SQL 回到網頁版，再把螢幕錄影或截圖貼給 Mac 上的 Claude，說是哪一項、在哪裡。

## 9. 之後的階段

第 1 階段留下來之後（用滿一週沒問題），在 Mac 的 Claude Code（Opus、Max）貼上：

```text
你是 Long-View 原生 iOS App 重寫的總指揮。第 1 階段已經合併，在我手機上用過一週，決定保留。

先讀 CLAUDE.md、docs/PRD.md、docs/CODEMAP.md、docs/prd/12-native-app.md、總計畫、第 0 和第 1 階段的計畫（看實際做出來的名稱與做法）、docs/native-handoff.md。
然後用 superpowers:writing-plans，照總計畫的「每一頁的移植步驟」和「全部頁面」表，寫第 2 階段（持倉分頁）的計畫，存成 docs/superpowers/plans/<今天的日期>-native-phase-2-holdings.md，格式和第 1 階段一樣（每個 task 標 [Sonnet]、[Haiku] 或 [Opus]，每個畫面一張 F6 行為清單）。寫好先給我看；我同意後，用 docs/native-handoff.md 第 5 節的方式執行（分支 native/phase-2-holdings）。
```

第 3、4、5 階段一樣，把「第 2 階段（持倉分頁）」換成總計畫「階段」表裡的下一個。

## 10. 常見狀況

| 狀況 | 怎麼辦 |
| --- | --- |
| `npm run dev` 說 port 3000 被占用 | 關掉其他開著 `npm run dev` 的視窗，或重開機 |
| 模擬器裡的 App 顯示登入頁 | 在 `fidelity` 模擬器裡再登入一次（5.3） |
| Claude 想直接改 `Tokens.swift` 或 `Motion.swift` | 請它停下：這些檔案由 `npm run native:gen` 產生，只能改來源 |
| Claude 要把截圖或你的數字 commit | 請它停下：只能放在 `ios/tests/fidelity/out/`（git 不會上傳） |
| 某個原生畫面在手機上怪怪的 | 用第 7 節的 SQL 回到網頁版，再回報 |
| 開發時想看原生畫面，但不想改設定 | Xcode → **Product → Scheme → Edit Scheme → Run → Arguments**，加上 `-LVNative all`（只對從 Xcode 直接執行的那一次有效） |
