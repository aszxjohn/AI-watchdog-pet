# 拆面板的兩個大檔,補面板渲染測試(回顧待辦 D7)

狀態:已確認   大小:一般   版本:v1
目前階段:Phase 7。簽收完成(2026-12-30);全套檢查通過。本機 e2e 沒有跑、成品沒有實際看過(都是使用者的決定)。等使用者 commit、push,之後等 `main` 的 CI(Windows 的 check 與 e2e)全綠才改成完成

出處:`_bmad-output/implementation-artifacts/epic-4-retro-2026-12-22.md` 的 D7(121 行),對應發現 A1(77 行)、A4(80 行);同檔 139 行把 B8 剩下的面板渲染測試併進 D7。`sprint-status.yaml` 的 `epic-5-retro-d7-split-panels`。

## 要解決什麼

- `src/panels/App.tsx` 1,867 行,四個頁面、狀態列、外框全在同一檔,只匯出 `App`。之後每個面板需求都得讀整檔。
- `src/panels/character-edit.ts` 1,729 行,混了文案、草稿、欄位顯示、離開確認、儲存、預覽。
- 「一次只送一個請求」的寫法手寫了八份,其中 `display-options.ts` 那份少了 `finally`:回報畫面或記錄時若丟例外,之後的選擇全部被忽略。
- 面板的 React 這一層沒有任何自動測試。按鈕接錯、漏畫錯誤區、送出中沒停用,CI 都不會發現(延後清單記了 8 筆)。

## 做完會看到什麼

畫面上什麼都不會變:四個頁面的長相、文字、按鈕行為都跟現在一樣。變的是程式的切法和測試。

## 需求與驗收

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | `App.tsx` 只留外框(導覽、換頁、狀態列、草稿與預覽同步),各頁搬到自己的檔 | `App.tsx` 250 行以內;每個新檔 500 行以內,檔頭一句話講得完它做什麼 |
| R2 | `character-edit.ts` 依工作拆開 | 同上;原檔只剩轉出口 |
| R3 | 畫面與行為不變 | 既有 6,788 個測試內容不改、全過;e2e 57 個全過;`src/shared`、`src/main`、`src/preload`、`src/overlay`、`src/sandbox`、`src/panels/index.css` 沒有任何 diff;拆之前錄的每頁 HTML 與拆之後完全相同(只有決定 3 選 a 或 b 才做得到) |
| R4 | 八份送出邏輯的處理(看決定 2) | 選 a:八份共用一個骨架,各自對外的函式、狀態形狀、錯誤文字不變,既有測試不改全過 |
| R5 | 補面板渲染測試(看決定 3) | 每一頁至少一個測試真的把它畫出來;選 a 或 b 時,每組控制項的主路徑有一個「拿掉那行接線就變紅」的測試 |
| R6 | `dependency-cruiser` 規則、`CODEMAP.md`、`where-to-look.md` 跟著更新 | 新規則在 `test/tooling/guard-rules.test.ts` 有反向測試;`npm run depcruise` 0 違反;`npm run codemap:check` 通過 |
| R7 | 全部檢查通過 | `typecheck`、`lint`、`depcruise`、`codemap:check`、`vitest`(由我跑);`e2e`(使用者跑) |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 有 | `src/panels/` 的檔案切法改變,畫出來的 HTML 不變 |
| 畫面:桌面角色 | 沒有 | 不碰 `src/overlay/` |
| preload 與通道合約 | 沒有 | 不新增、不改通道;面板仍只用 `PanelsApi`(`src/shared/preload-api.ts:55`) |
| main 業務邏輯 | 沒有 | 不碰 `src/main/` |
| 存檔格式 | 沒有 | 送出的 `settings:patch` 內容不變 |
| 角色包 API 與作者文件 | 沒有 | 不碰 `src/shared/pack-api/`、`docs/` |

## 固定問題的答案(依據是主對話的任務說明,請確認)

| # | 問題 | 答案 |
|---|---|---|
| Q1 | 畫面上會看到什麼不一樣 | 沒有 |
| Q2 | 什麼情況觸發 | 不適用 |
| Q3 | 跟正在發生的事撞在一起 | 維持現狀:同一組控制項一次只送一個請求;有未儲存修改時離開要先問;預覽中草稿即時送出 |
| Q4 | 已存的設定、已匯入的角色包 | 維持原樣 |
| Q5 | 不能被改到的 | 畫面的 HTML 與 CSS class、IPC 通道、存檔格式、角色包 API |
| Q6 | 這次不做 | 見「這次不做」 |

## 留給這次的延後項目(`deferred-work.md`,用 `App.tsx`、`src/panels`、`渲染測試`、`面板` 搜尋)

| 行 | 內容 | 這次處理嗎 |
|---|---|---|
| 53 | 面板 React 元件(錯誤訊息、訂閱的掛載與卸載、`aria-current`)沒有元件層級測試 | 決定 3 選 a、b:處理 |
| 161 | 「推測」標示與空狀態提示沒有渲染層測試 | 處理(a、b、c 都可) |
| 206 | `App.tsx` 把狀態畫成 class、標記、按鈕停用、點擊與錯誤區,沒有測試 | a、b:處理;c:只處理 class 與標記 |
| 209 | 計時區與兩區提示(沒存到、已儲存/錯誤的 `role`、成功後清草稿、送出中停用)沒有測試 | a、b:處理 |
| 251 | 角色包頁勾選框受控、送出中停用、`baseRev` 用 settings rev,沒有測試 | a、b:處理 |
| 254 | 匯出狀態行、匯出中每列停用、移除確認區,沒有測試 | a、b:處理 |
| 341 | `.pack-runtime-failed` 提示沒有渲染測試 | 處理(a、b、c 都可) |
| 347 | 管理 session 工具列、每列鎖定、鎖定展示開著時釋放鈕停用,接線沒有測試 | a、b:處理 |
| 350 | 管理 session 頁的 e2e | 不處理(a、b 的渲染測試涵蓋接線;真的走到 main 的 e2e 仍留著) |
| 359 | 三個測試檔各有一份 `manualPatch` | 不處理(跟拆檔無關) |
| 386 | 面板的「送出中」狀態機重複 | 決定 2 選 a:處理 |

## 調查結果(2026-12-24)

### 現況

- `App.tsx` 的內容(`grep` 頂層宣告):外框與狀態列(166-269 行)、舞台設定(279-440)、管理 session(443-727)、角色包(733-1105)、角色編輯(1108-1782)、`App`(1784-1867)。只有 `App` 被匯出,只有 `main.tsx:11` 引用它。
- 角色編輯表單的滑桿、勾選、單選各寫兩份:固定參數在 `App.tsx:1222-1345`,角色包參數在 `1348-1456`,標記結構相同。
- `character-edit.ts` 的段落:文案與大小百分比(116-262)、可選角色(264-318)、草稿與顯示值(320-724)、頁面資料(726-1304)、離開確認(1306-1392)、儲存(1394-1493)、預覽(1495-1729)。91 個匯出。引用它的只有 `App.tsx:95`、`test/panels/character-edit.test.ts:55`、`test/e2e/character-edit.spec.ts:52`。
- 八份送出邏輯:`display-options.ts:165`、`timing-fields.ts:262`、`pack-import.ts:455`、`pack-list.ts:352` 與 `:634`、`session-rows.ts:507`、`character-edit.ts:1443` 與 `:1677`。七份是 `try / catch / finally`,`display-options.ts:170-196` 沒有 `finally`,而且 `onState` 在 `try` 外面。`test/panels/display-options.test.ts:172-313` 沒有測「`onState` 或 `logError` 丟例外」,補上 `finally` 不會讓既有測試變紅。
- 另有一份不同的寫法 `createPreviewDraftSender`(`character-edit.ts:1571`,只送最新的一份),不屬於這八份,不動它的邏輯。
- 測試環境:`vitest.config.mts` 是 `environment: 'node'`、只收 `test/**/*.test.ts`。`test/panels/` 有 7 個測試檔,全部只測不含 React 的邏輯檔;沒有任何測試 import `App.tsx`。`node_modules` 裡沒有 `jsdom`、`happy-dom`、`@testing-library/*`。
- e2e 碰到面板的:`character-edit.spec.ts`(6 個,角色編輯頁)、`default-pack.spec.ts`(角色包清單與移除)、`crash.spec.ts`(失敗提示、匯入與取代)。舞台設定頁、管理 session 頁的按鈕沒有 e2e。
- `.dependency-cruiser.cjs` 沒有任何規則指名這兩個檔;面板相關的是 `layers-depend-only-on-shared`、`renderers-not-to-main`、`react-only-in-panels`、`web-side-no-node-builtins`、`web-side-no-electron`。每條規則在 `test/tooling/guard-rules.test.ts:240-260` 的清單裡都要有反向測試。
- `CODEMAP.md` 由 `scripts/gen-codemap.mjs` 產生,一個資料夾一段,`export * from` 會列成 `* from <路徑>`。
- 基準:這個 worktree 的 `npx vitest run` 是 139 個檔通過、1 個略過;6,788 個測試通過、2 個略過(12.6 秒)。

### 已驗證可行的做法

- 不裝新套件也能在 vitest 的 node 環境把 `App` 畫成 HTML 字串:在 repo 外放一個 `.test.tsx`,用 `react-dom/server` 的 `renderToStaticMarkup` 加一個假的 `window`,測試通過(JSX 不需要額外設定)。限制:不會執行 effect,所以 `App` 永遠停在「讀取中…」;頁面元件要拆出來、直接給它 StageView 才畫得出內容。按鈕按不了。
- vitest 5.1.0 把 `happy-dom`、`jsdom` 列為可選的環境(`node_modules/vitest/package.json` 的 `peerDependencies`),可以用檔頭註解讓個別測試檔用 DOM 環境,其餘維持 node。
- `npm install -D --dry-run`(沒有寫入任何檔):`happy-dom@21.0.4` 新增 6 個套件;`jsdom@31.3.0` 新增 28 個套件,另把既有的 `lru-cache` 從 11.5.3 升到 11.6.6。兩者都是 MIT。
- 2026-12-24 使用者同意安裝後補驗:`happy-dom@21.0.4` 只裝進這個 worktree 的 `node_modules`(`npm install --no-save --ignore-scripts`,`package.json` 與 lock 沒有變),在 repo 外用現在的 `App` 實測,5 個試驗全過:畫得出頁面、能換頁、能按按鈕與改輸入欄位、卸載會退訂。細節與兩個要在測試工具處理的地方(不會自己發 `hashchange`、勾選狀態不寫回 HTML 屬性)見 `plan-v1.md` 的「已經實測過的事」。正式寫進 `package.json` 要等 Phase 4。

### 影響檔案清單

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `src/panels/App.tsx:1-1867` | 畫面 | 改:只留外框,其餘搬到新檔 | `wc -l`;`grep -nE "^(export )?function"` | 1,867 行;15 個元件、3 個 hook,只匯出 `App` |
| `src/panels/character-edit.ts:1-1729` | 畫面 | 改:內容搬到新檔,本檔留轉出口 | `wc -l`;`grep -nE "^export"` | 1,729 行;91 個匯出 |
| `src/panels/display-options.ts:165-198` | 畫面 | 改(決定 2 選 a 或 b):補 `finally` | Read 165-198 | `saving = false` 在 `try/catch` 之後,沒有 `finally` |
| `src/panels/timing-fields.ts:262-316`、`pack-import.ts:455-507`、`pack-list.ts:352-396` 與 `634-733`、`session-rows.ts:507-619` | 畫面 | 改(只有決定 2 選 a):骨架換成共用的,對外不變 | `grep -n "finally"` | 5 處 `finally`,寫法相同 |
| `src/panels/hash-page.ts:12` | 畫面 | 改註解:`panelNavigation` 的新位置 | `grep -rn "character-edit"` | 1 處 |
| `.dependency-cruiser.cjs` | 工具 | 改:加面板規則 | Read 全檔 | 19 條規則,沒有面板內部的規則 |
| `test/tooling/guard-rules.test.ts:240-260`、`273-300` | 測試 | 改:新規則的反向測試 | Read | `RULES` 清單與 fixture |
| `vitest.config.mts:7` | 工具 | 改(決定 3):也收 `.test.tsx` | Read | `include: ['test/**/*.test.ts']` |
| `tsconfig.node.json`、`tsconfig.web.json` | 工具 | 改(決定 3):渲染測試檔要有 DOM 與 JSX 型別,歸 web 那一份 | Read | node 那份沒有 `DOM`、沒有 `jsx` |
| `package.json`、`package-lock.json` | 工具 | 改(只有決定 3 選 a 或 b) | `npm install -D --dry-run` | 見上 |
| `.claude/skills/dev-workflow/references/where-to-look.md:11` | 文件 | 改:角色編輯的程式入口 | `grep -rn "character-edit" .claude` | 1 處 |
| `test/e2e/crash.spec.ts:110,113,116`、`test/e2e/character-edit.spec.ts:8,108` | 測試 | 改註解:寫著 `App.tsx` 的地方指到新檔。程式一行不動 | `grep -rn "App\.tsx" test` | 5 處,都是註解 |
| `CODEMAP.md` | 文件 | 重新產生 | `npm run codemap` | — |
| `_bmad-output/implementation-artifacts/deferred-work.md` | 文件 | 檔尾追加(已處理的與新延後的) | — | — |
| `_bmad-output/implementation-artifacts/sprint-status.yaml:270-275` | 文件 | 只改 D7 那一項的狀態,等 CI 全綠 | `grep -n d7` | `status: open` |
| `src/panels/main.tsx:11`、`index.css`、`index.html`、`env.d.ts`(4 個) | 畫面 | 不改:`App` 的位置與名稱不變,樣式不動 | `grep -rn "from './App'" src` | 1 處 |
| `test/panels/character-edit.test.ts:55`、`test/e2e/character-edit.spec.ts:52`(2 個) | 測試 | 不改:保留 `character-edit.ts` 當轉出口,import 路徑照舊 | `grep -rn "src/panels/character-edit" test` | 2 處 |
| `test/panels/` 其餘 6 個測試檔 | 測試 | 不改:必須原樣通過 | `ls test/panels` | 7 個檔 |
| `src/shared/**`、`src/main/**`、`src/preload/**`、`src/overlay/**`、`src/sandbox/**` | 其他層 | 不改 | — | — |

沒有動到 IPC 通道,第 6 步(回應包裝)不適用。

### 同時發生的情況(都要維持)

- 同一組控制項一次只送一個請求,送出中整組停用;回覆不直接改畫面,畫面只跟 StageView(AD-20)。
- 角色編輯有未儲存修改時,換頁或換角色先問「放棄 / 留下」(`panelNavigation`);草稿放在 `App`,所以外框才攔得住。
- 預覽中,草稿在每次重畫後送給 main(`createPreviewDraftSender`),離開編輯頁送 `null`。
- 角色編輯的表單與預覽列用角色當 `key`,換角色時狀態不會帶過去。

## 三個決定(每個都有建議)

### 決定 1:檔案怎麼切

- **A(建議):一個邏輯檔配一個畫面檔;角色編輯自己一個資料夾。**
  `App.tsx` 留外框;`src/panels/` 新增狀態列、舞台設定、計時、管理 session、工具列、角色包、已安裝清單、匯入共 8 個畫面檔;角色編輯搬進 `src/panels/character/`(4 個畫面檔:頁、表單、欄位元件、預覽列;約 8 個邏輯檔:文案、可選角色、草稿、顯示值、頁面資料、離開確認、儲存、預覽)。欄位元件讓兩半共用,滑桿、勾選、單選不再各寫兩份。既有的 5 個邏輯檔位置不動;`character-edit.ts` 留著當轉出口,所以既有測試與 e2e 的 import 一行都不用改。不刪任何檔。
- B:全部依頁分資料夾,5 個既有邏輯檔也搬。最整齊,但要多改 6 個測試檔與 3 個 e2e 檔的 import,跟其他同時進行的 session 衝突的機會較高。
- C:最小拆法。`App.tsx` 拆成 4 個頁面檔加外框,`character-edit.ts` 拆成 5 個檔,不整理重複。改動最少,但角色編輯頁那一檔仍約 700 行,重複的欄位寫法還在。

### 決定 2:八份送出邏輯

- **a(建議):抽一個共用的小模組,八份都改用它。** 各自對外的函式、狀態形狀、錯誤文字都不變,既有測試不改就要全過;`display-options` 因此補上 `finally`。多動 5 個既有邏輯檔(各約 30 行)。
- b:只幫 `display-options` 補 `finally`,其餘七份不動。
- c:這次不處理,留在延後清單。

### 決定 3:渲染測試怎麼做

- **a(建議):裝 `happy-dom`,在 vitest 裡真的把面板畫出來、按按鈕。** 開發用相依,不會打包進 app。可以先用「拆之前的 `App.tsx`」錄下每頁的 HTML,拆完要求一模一樣,這是「畫面沒變」最直接的證明;再補按鈕接線、送出中停用、錯誤區、訂閱與退訂的測試。代價:新增 6 個套件,`package.json` 與 `package-lock.json` 會變。
- b:同 a,改裝 `jsdom`。較常見,但新增 28 個套件,還會升一個既有套件。
- c:不裝任何套件,用 React 內建的 `react-dom/server` 把各頁畫成 HTML 字串比對。只驗得到「給這份資料會畫出什麼」;按鈕、送出中、錯誤區、訂閱都驗不到,而且錄不到拆之前的基準,「畫面沒變」只能靠 e2e 與人看。

## 還沒決定

| 編號 | 問題 | 必答? |
|---|---|---|
| 無 | 必答的都回答了 | |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-22 | D7 何時做 | 下一個面板 story 之前 | 使用者 |
| 2026-12-24 | D7 何時做 | 改成現在做,行為不變 | 使用者(主對話轉達) |
| 2026-12-24 | D4 規格(需求、固定問題的答案、這次不做) | 確認(回覆「都照建議」) | 使用者 |
| 2026-12-24 | D1 檔案怎麼切 | A:一個邏輯檔配一個畫面檔,角色編輯自己一個資料夾;`character-edit.ts` 留轉出口,不刪檔 | 使用者 |
| 2026-12-24 | D2 八份送出邏輯 | a:抽共用模組,八份都改用它 | 使用者 |
| 2026-12-24 | D3 渲染測試 | a:安裝 `happy-dom` 21.0.4(開發用相依,連相依共新增 6 個套件),在 vitest 裡真的畫出面板 | 使用者 |
| 2026-12-24 | D5 實作計畫與測試計畫(`plan-v1.md`) | 同意,可以開始寫程式(回覆「同意，開始寫」) | 使用者 |

## 這次不做

- 不改任何畫面、文字、樣式、IPC 通道、存檔格式、角色包 API。
- 不拆 `test/panels/character-edit.test.ts`(2,183 行):這次一個字都不改,才能證明行為沒變。之後要拆再另外做,記進延後清單。
- 不搬既有的 5 個面板邏輯檔(除非決定 1 選 B)。
- 不新增 e2e。
- 不做「第一次使用的提示」(另一個 session 的工作);它若在面板加接線,合併時由後合併的一方處理。
- 不整理 `manualPatch` 三份重複(延後清單 359 行)。

## 使用者給的素材

沒有圖。畫面不變,所以不附示意圖。
