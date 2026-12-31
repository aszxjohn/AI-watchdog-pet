# 量測 NFR1「2 秒內反映」(Epic 2 回顧待辦 B10)

狀態:已確認   大小:一般   版本:v1
目前階段:完成(2026-12-30)。量測在 `main`(`b62060a`),CI 全綠;`sprint-status.yaml` 的 `epic-2-retro-b10-nfr1` 標 done。Windows 的毫秒數沒有補(使用者 2026-12-30 決定,見「已決定」最後一列)

## 要解決什麼

NFR1 規定「確定的狀態改變後 2 秒內反映到畫面,Cursor 例外」(`_bmad-output/planning-artifacts/epics.md:50`)。Epic 2 回顧發現這一條從來沒有量過,也沒有紀錄(`epic-2-retro-2026-11-13.md:84` 的 AV5 第 4 點),所以留下待辦 B10:「下次驗收量測 NFR1:記下紀錄寫入時間與面板變化時間」(同檔 `:155`)。

現在沒有任何測試或文件能回答「從 AI 工具寫下紀錄,到畫面改變,實際花多久」。

## 做完會看到什麼

畫面本身不變。多出三樣東西:

- 一條可以重複執行的量測指令,跑完產出每個來源的延遲數字。
- 一組用假時鐘的測試,證明 main 內部每一段的設計上限(例如狀態檔最慢 1 秒)。
- 一份報告(`report-v1.md`):每個來源的數字、是否符合 2 秒、不符合時的原因。

## 需求與驗收

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 量測可以重複執行:一條指令重跑,不用手動計時 | 同一條指令跑兩次都產出結果檔,欄位齊全 |
| R2 | 四個來源都有數字:Claude Code 的 transcript、Claude Code 的狀態檔、Gemini、Cursor | 結果檔與報告各有這四列,每列有筆數、最小、中位數、最大 |
| R3 | 每筆都記兩個時間點:畫面程式收到新的 StageView、面板表格那一列真的改了 | 結果檔每筆有「寫入」「StageView」「面板」三個時間 |
| R4 | 用假時鐘證明 main 內部的設計上限,而且都小於 2 秒 | 測試斷言:監看通知到推送之間沒有等待;漏掉的通知由補讀在 `TRAILING_READ_MS` 補上;狀態檔在 `STATUS_FILE_POLL_MS` 內送出 |
| R5 | 報告寫出結論:每個來源是否符合 2 秒;Cursor 與 Gemini 的已知限制分開說明 | `report-v1.md` 有結論表 |
| R6 | 不改產品行為 | `git diff --stat` 裡沒有 `src/` |
| R7 | 新測試在本機與 CI(Windows)通過,不會因為時間門檻偶發失敗 | 本機全套檢查通過;main 的 CI 全綠 |
| R8 | 不改 `test/e2e/helpers.ts`,需要的輔助函式寫在新檔 | `git diff --stat` 裡沒有這個檔 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有(只讀) | 量測讀表格列的 `data-state`(`src/panels/App.tsx:638`),不改它 |
| 畫面:桌面角色 | 沒有(只讀) | 量測在桌面角色視窗訂閱 StageView(`OverlayApi.stageView`,`src/shared/preload-api.ts:161`),不改它 |
| preload 與通道合約 | 沒有 | 沿用 `stage-view:subscribe` 與 `stage-view:delta` |
| main 業務邏輯 | 沒有 | 只讀 `src/main/detection/`、`src/main/stage-view/` |
| 存檔格式 | 沒有 | |
| 角色包 API 與作者文件 | 沒有 | |

## 固定問題(已由需求說明或程式回答)

| # | 問題 | 答案與依據 |
|---|---|---|
| Q1 | 做完會看到什麼不一樣 | 畫面不變;多一份報告與一條可重跑的指令(需求說明) |
| Q2 | 量什麼、不量什麼 | 量「確定的狀態改變」:送出提示→思考中、工具開始→工作中、工具結束→思考中、一輪結束→做完了、狀態檔說在等→要你決定、行程結束→離場、新的 session 出現。不量:推測的狀態(推測的批准、Gemini 的「做完了」是最後一筆回覆 10 秒後猜的,`TURN_END_INFER_MS`,`src/shared/constants.ts:207`)、計時到期的轉換(做完了 5 秒後變等你回覆)、啟動時的補讀 |
| Q3 | 撞在一起時 | 連續兩筆紀錄間隔很短時,第二筆的通知會被監看套件丟掉,靠 0.1 秒後的補讀讀到(`src/shared/constants.ts:218-227`)。這條路也要量 |
| Q4 | 已存的設定與角色包 | 不動 |
| Q5 | 不能被改到的東西 | `src/` 全部、`test/e2e/helpers.ts` |
| Q6 | 明確不做 | 見「這次不做」 |

## 還沒決定

沒有。Q7、Q8、Q9 與方案都已回答,見「已決定」。當時的選項如下,留作紀錄:

| 編號 | 問題與選項 | 決定 |
|---|---|---|
| Q7 | 「畫面」量到哪裡。A:面板表格那一列改變,加上面板與桌面角色兩個視窗收到新的 StageView。B:再加一段「角色包真的收到新狀態」,用一個探針角色包量,只量 Claude Code transcript 這一個來源,e2e 多一次沙盒啟動 | A |
| Q8 | e2e 量到超過 2 秒時,測試要不要失敗。A:只記錄,不因時間失敗;狀態 20 秒內沒出現才失敗。B:某個來源的中位數超過 2 秒才失敗。C:任何一筆超過 2 秒就失敗 | A |
| Q9 | Windows 的數字要不要進報告。A:先寫 Mac 的;CI 全綠後,跟「標 done」同一個 commit 把 CI 印出的 Windows 數字補進報告。B:只寫 Mac 的,Windows 只確認測試通過 | A |
| 方案 | 見「方案」 | 方案 1 |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-24 | 範圍 | 只加測試與紀錄,不改產品行為;量到不符合只回報數字與原因,不修 | 需求說明(主對話轉述) |
| 2026-12-24 | 來源 | Claude Code transcript、Claude Code 狀態檔、Gemini、Cursor | 需求說明 |
| 2026-12-24 | e2e 由誰跑 | 使用者跑;CI 的 Windows e2e 也會跑 | 需求說明 |
| 2026-12-24 | 輔助函式 | 寫在新檔,不改 `test/e2e/helpers.ts` | 需求說明 |
| 2026-12-24 | 規格 | 確認,照草稿 | 使用者(回覆「都用建議」,主對話轉述) |
| 2026-12-24 | Q7「畫面」量到哪裡 | A:面板表格那一列改變,加上面板與桌面角色兩個視窗收到新的 StageView。不量「角色包收到新狀態」 | 使用者(同上) |
| 2026-12-24 | Q8 e2e 超過 2 秒要不要失敗 | A:只記錄,不因時間失敗;狀態 20 秒內沒出現才失敗。防退步交給假時鐘測試 | 使用者(同上) |
| 2026-12-24 | Q9 Windows 的數字 | A:先寫 Mac 的;CI 全綠後,跟「標 done」同一個 commit 把 CI 印出的 Windows 數字補進報告 | 使用者(同上) |
| 2026-12-24 | 方案 | 方案 1:假時鐘證明上限,加一個 e2e 實測 | 使用者(同上) |
| 2026-12-24 | 實作計畫與測試計畫(`plan-v1.md`) | 同意,可以開始寫。含:記錄器改放 `test/helpers/nfr1-latency.ts`;狀態檔讀到壞內容那條路只記錄並釘住上限,不修 | 使用者(回覆「開始寫」,主對話轉述) |
| 2026-12-24 | 關卡 4:成品方向(T12 的量測) | A:方向對。使用者自己跑了 T12,`5 passed`,四個來源都量到 | 使用者(回覆「跑完了,方向對」) |
| 2026-12-29 | Phase 5 中斷後要不要接著做 | 接著做完 | 使用者(回覆「繼續做完」) |
| 2026-12-29 | T14:接上 `main` 並重跑完整 e2e | 使用者把 `main`(`761c70e`)快轉進這個分支,再跑 `npm run e2e`:`62 passed (3.0m)` | 使用者(自己執行,終端機輸出) |
| 2026-12-29 | 提交與推送 | 使用者 commit `b62060a`、把 `main` 快轉到這個分支、push;`main` 的 CI(Windows 的 check 與 e2e)全綠 | 使用者(自己執行,終端機輸出);CI 結果由我查 |
| 2026-12-29 | CI 的 Windows 數字怎麼拿(登入內建瀏覽器、自己貼 log、或不補) | 先不用管 CI。三個選項都沒選。我的理解:補 Windows 數字與標 done 都先擱著,等使用者之後再說 | 使用者(回覆「先不用管ＣＩ」) |
| 2026-12-30 | 怎麼收尾。A:不補 Windows 的數字,直接標 done;B:之後再補,先不標 | A。Q9 原本的決定(CI 全綠後把 Windows 數字補進報告)改成不補;報告的 Windows 四列寫「測試通過,沒有數字」 | 使用者(回覆「直接收尾」) |

## 這次不做

- 不修延遲、不改任何常數或門檻。量到不符合時只回報。
- 不量 Codex CLI、Copilot CLI:轉接器正在別的工作裡做。量測用一張來源表,之後加一列就能量。
- 不量 AI 工具自己多晚才寫紀錄。Cursor 一個步驟做完才寫(NFR1 的例外)、Gemini 的工具呼叫整批做完才寫(`src/main/detection/adapters/gemini/gemini.ts:25-43`),這些是工具的行為,用假紀錄量不到。
- 不量角色實際換動作的那一格,也不量「角色包收到新狀態」(Q7 選了 A)。

## 使用者給的素材

沒有圖。需求說明的重點:做出可重複執行的量測,算出「紀錄寫入」到「畫面(StageView、面板)改變」的延遲;各來源都要有數字;最後寫出是否符合 2 秒。做法舉例:單元層用假時鐘證明每一段的上限,再加一個 e2e 實測一次並把數字寫進報告。

## 調查結果(Phase 1,2026-12-24)

### 一筆紀錄怎麼走到畫面

```
AI 工具寫紀錄
  → 作業系統通知 → 監看套件回呼(transcript 類)      ← 唯一不在我們程式裡的等待
  → 或:每秒讀一次狀態檔(Claude Code 狀態檔)          ← 設計上最多等 1 秒
  → 讀檔、翻譯成事件 → 判斷狀態 → 組 StageView → 推給兩個視窗   ← 同一個呼叫內做完,沒有計時器
  → 視窗收到 → 面板重畫表格
```

### 逐段依據

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `src/main/detection/adapters/jsonl/watcher.ts:78-84` | main | 不改。監看只設 `ignoreInitial`、`followSymlinks: false`、`depth`、`ignored` | 讀檔 | 沒開輪詢,也沒開「等寫完」,用的是作業系統通知 |
| `node_modules/chokidar/index.js:525`、`handler.js:352` | 外部套件 5.0.0 | 不改 | `grep -n "_throttle(" node_modules/chokidar/index.js node_modules/chokidar/handler.js` | 同一個檔的 `change` 50 毫秒內只報一次;單檔通知 5 毫秒節流 |
| `src/main/detection/adapters/jsonl/log-adapter.ts:281-286` | main | 不改。收到通知就讀檔,並排 0.1 秒後補讀 | 讀檔 | `reader.read(file, 'change'); trailing.arm(context, file);` |
| `src/main/detection/adapters/jsonl/trailing-reads.ts:31-40`、`src/shared/constants.ts:227` | main | 不改。`TRAILING_READ_MS = 100` | 讀檔 | 被丟掉的第二筆最慢 0.1 秒後讀到 |
| `src/main/detection/adapters/jsonl/reader.ts:248` | main | 不改。一次讀到的事件一次送出 | 讀檔 | `deliver(events)` |
| `src/main/detection/adapters/claude-code/claude-code.ts:252-262`、`src/shared/constants.ts:192` | main | 不改。狀態檔每次讀完 `STATUS_FILE_POLL_MS = 1_000` 後再讀 | 讀檔 | 計時器裡 `guarded(poll); schedule();` |
| `src/main/detection/detection.ts:349-364` | main | 不改。轉接器送出後在同一個 batch 內判斷並通知 | 讀檔 | `batch(() => { ... sessions.receive(output) ... })` |
| `src/main/detection/sessions.ts:415-439` | main | 不改。`receive` 直接 `settle`,沒有延後 | 讀檔 | `apply(parsed, at); settle(at);` |
| `src/main/stage-view/stage-view.ts:257-272` | main | 不改。每次變更立刻推給每個訂閱的視窗 | 讀檔 | `pushToRenderer(subscriber, stageViewDelta, ...)` |
| `src/main/ipc/push.ts:105` | main 入口 | 不改 | 讀檔 | `target.send(channel, data)` |
| `src/preload/stage-view.ts:112-135` | preload | 不改。收到 delta 當下套用並通知 | 讀檔 | `current = {...}; notify(current);` |
| `src/panels/App.tsx:599`、`:638` | 畫面:面板 | 不改。表格每列有 `data-state` | `grep -n "data-state" src/panels/App.tsx` | `638: data-state={row.stateCode}` |
| `src/shared/preload-api.ts:156`、`:161` | 通道合約 | 不改。兩個視窗都有 `stageView` | `grep -n "stageView" src/shared/preload-api.ts` | 2 筆 |
| `src/main/main.ts:296-309` | main | 不改。三個轉接器讀家目錄下的 `.claude/projects`、`.claude/sessions`、`.gemini/tmp`、`.cursor/projects` | `grep -n "homedir" src/main/main.ts` | e2e 換掉 HOME 就能放假紀錄 |
| `src/main/detection/adapters/jsonl/log-adapter.ts:208-221`、`src/shared/constants.ts:185` | main | 不改。紀錄資料夾不存在時每 30 秒才再找一次 | 讀檔 | e2e 啟動前要先建好三個資料夾 |
| `src/main/detection/inference.ts:171`、`src/shared/constants.ts:207` | main | 不改。Gemini 的一輪結束是 10 秒後推測 | 讀檔 | 不屬於「確定的狀態改變」 |
| `test/e2e/status-file.spec.ts`(整檔 137 行) | 測試 | 不改。最像的既有功能:假 HOME、假 session、站位行程、狀態檔 | 讀檔 | 等狀態出現用 `SHOWN_TIMEOUT_MS = 20_000` |
| `test/e2e/helpers.ts:68`、`:134`、`:202`、`:225`、`:534`、`:559`、`:574` | 測試 | 不改,只匯入 `makeDirs`、`writeClaudeSession`、`writeClaudeStatus`、`appendClaudeRecord`、`launchStage`、`closeStage`、`windowAt` | `grep -rc "writeClaudeSession" test scripts` | 15 個檔在用,簽名穩定 |
| `test/helpers/fake-clock.ts`、`test/helpers/jsonl-adapter.ts:61`(`fakeWatcher`)、`test/helpers/fake-electron.ts:66`、`test/helpers/fake-settings.ts` | 測試 | 不改,只匯入 | 讀檔 | 假時鐘、假監看、假視窗都有現成的 |
| `test/main/pool-assign.test.ts:1642-1689`(`wireStage`) | 測試 | 不改。照 main 的順序把偵測、分配、StageView 接起來的範本 | 讀檔 | 新測試照這個順序接,轉接器換成真的 |
| `test/fixtures/gemini/tmp/...`、`test/fixtures/cursor/projects/...` | 測試 | 不改。假紀錄的格式照這些樣本與兩個 `translate.ts` 的檔頭 | `cut -c1-420` 看前幾行 | Gemini 第一行是帶 `sessionId` 的檔頭;Cursor 是 `role` 訊息與 `turn_ended` |
| `playwright.config.ts`、`vitest.config.mts` | 設定 | 不改。e2e 只收 `test/e2e/*.spec.ts`,vitest 只收 `test/**/*.test.ts` | 讀檔 | 新檔照這兩個命名就會被跑到 |
| `.github/workflows/ci.yml` | CI | 不改。e2e 工作無論成敗都上傳 `test-results/` | 讀檔 | 結果檔寫在 `test-results/` 就會跟著上傳 |
| `.gitignore:149` | 設定 | 不改 | `grep -n "test-results" .gitignore` | 結果檔不會進版控 |

全文搜尋(第 4 步):`STATUS_FILE_POLL_MS`(src 3 檔、test 1 檔)、`TRAILING_READ_MS`(src 2 檔、test 2 檔)、`NFR1`(`src/shared/constants.ts:189` 一處註解)、`data-state`(只有 `App.tsx:638`)、`readStageView`(e2e 10 檔)。這次都不改,只新增檔案。

### 同時發生的情況

- 連續兩筆寫入(Gemini 會在約 20 毫秒後把同一則訊息連同工具呼叫再寫一次):第二筆走補讀。要量。
- 新的紀錄檔剛建立:走監看套件的「新增」而不是「變更」,多一次資料夾掃描。要量。
- 狀態檔寫到一半被讀到:讀取端會立刻再讀一次(`status-files.ts` 檔頭)。不特別量。

### 沒有動到 IPC 通道

不新增也不修改通道,第 6 步不適用。

### 要新增的檔案(方案 1)

| 檔案 | 用途 |
|---|---|
| `test/helpers/synthetic-sessions.ts` | 寫 Claude Code、Gemini、Cursor 假紀錄的函式,單元測試與 e2e 共用 |
| `test/main/nfr1-latency.test.ts` | 假時鐘:證明每一段的上限 |
| `test/e2e/nfr1-recorder.ts` | 在視窗裡記下 StageView 與表格改變時間的記錄器、取樣與統計 |
| `test/e2e/nfr1-latency.spec.ts` | 真的 Electron 實測,寫結果檔 |
| `workflow-records/2026-12-24-nfr1-latency/` | 規格、計畫、報告 |
| `CODEMAP.md` | 重新產生 |

## 方案

### 方案 1(建議):假時鐘證明上限,加一個 e2e 實測

- 單元層:真的轉接器、判斷器、分配、StageView,配假時鐘與假監看。證明 transcript 類從監看通知到推給視窗沒有任何等待;補讀在 0.1 秒;狀態檔在 1 秒內;這些上限都小於 2 秒。有人把輪詢改成 3 秒,這個測試會紅。
- e2e:真的 Electron、真的檔案監看。對每個來源寫假紀錄,在視窗裡記下收到 StageView 與表格改變的時間,算最小、中位數、最大,寫進 `test-results/nfr1-latency/latency.json` 並印在輸出。
- 複雜度:中。4 個新測試檔,約 700～900 行。e2e 多一次啟動,約多 1 分鐘。
- 風險:e2e 我不能自己跑,第一次要請你跑,可能要來回修一兩次。Q8 選 A 時不會因為時間偶發失敗。
- 相容性:不動產品,沒有相容問題。

### 方案 2:只做 e2e 實測

- 少一個測試檔。
- 缺點:「狀態檔最慢 1 秒」「main 內部沒有等待」只能從取樣推估,沒有確定的證明;之後有人加長輪詢,只有 e2e 的數字會變,而 e2e 平常不跑、Q8 選 A 時也不會紅。

### 方案 3:方案 1 再加「不開 Electron 的真實監看取樣」

- 在 vitest 用真的監看與真的計時器取樣,我可以自己跑很多次,CI 的 check 工作也會有 Windows 數字。
- 缺點:多一個吃真實時間的測試進 check 工作。Windows 上監看啟動慢(既有測試等到 20 秒,`test/helpers/jsonl-adapter.ts:42`),執行時間與偶發失敗的風險都增加;而且量不到面板,跟 e2e 重複大半。
