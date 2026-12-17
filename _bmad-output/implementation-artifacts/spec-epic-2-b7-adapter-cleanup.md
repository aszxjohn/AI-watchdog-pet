---
title: 'Epic 2 收尾 B7：整理轉接器與 store、拆分 log-adapter，修 F4、F5'
type: 'refactor'
created: '2026-12-16'
baseline_commit: 'cb7b1dce78fc07048fa1fb5f4682c4e592f68f9c'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 下一個轉接器（Story 2.5 Codex）要接上去之前，共用核心 `log-adapter.ts` 已長到 992 行、單一閉包，三個轉接器和各 store 各抄一份相同的程式；同一個檔裡還有兩個已知缺陷：
- F4：app 啟動時就存在、但太舊而沒補讀的 session（例如 `claude --resume` 叫回來），第一次變動時整段都標成補讀，剛寫入的「一輪結束」或錯誤不會顯示「做完了」「出錯了」。
- F5：監看器報一次錯，該來源就一直是「部分可用」，要等資料夾消失再出現才恢復。

**Approach:** 拆檔並抽出共用部分，行為不變；F4、F5 在拆好的結構上修。一份 spec 一起做（使用者 2026-12-16 決定）。

**Decisions:**
- F4：以「啟動掃描當下的檔案大小」為界。之前的內容照舊只補讀最後 2 MiB，標補讀；之後寫入的當即時事件。同一次讀取仍只送一次更新。
- F5：報錯後標「部分可用」，原監看器繼續用；30 秒後（沿用 `RECORDS_FOLDER_RECHECK_MS`）關掉重建。新監看器掃描完成、期間沒再報錯，就回到「正常」。還是報錯就維持「部分可用」，每 30 秒再試，不遞增間隔。監看器一開始就啟動失敗，也照這個規則重試。
- 重建時不忘記已讀的進度：中斷期間寫入的內容當即時事件補上，不重送舊事件。
- 讀檔共用函式除了設定、角色池，角色包索引（`packs/store.ts`）的同一段也改用：它是第三份相同的程式。
- 進度只記在行動項目 `epic-2-retro-b7-adapter-cleanup`，不新增 story key（使用者 2026-12-16 決定）。

## Boundaries & Constraints

**Always:**
- 重構部分行為不變：事件內容與順序、log 文字、檔案格式都一樣。既有測試只能改 import 與共用 helper；斷言只有 F4、F5 直接相關的三個案例可以改（見 Code Map）。
- 轉接器維持唯讀；log 只有代碼與數量，沒有路徑或內容。
- `jsonl/` 不 import 任何來源的資料夾；`persist/` 不依賴擁有者，也不寫 log。
- 先關舊監看器再建新的：chokidar 5 同一路徑共用底層 handle，順序反了會接到壞掉的那個。

**Never:**
- 不實作 2.5 Codex，不改判斷器、`sessions.ts`、`sources.ts` 的能力表。
- 不整理 AV3 其餘的小重複（`same()`、`compareKeys`、`failedFields`、面板三個送出狀態機、示範 session 的兩種認法）：分散在 A 線的資料夾，記到延後清單。
- 不碰 `src/overlay/`、`src/panels/`、`src/main/windows/`、`src/main/main.ts`。

## I/O & Edge-Case Matrix

| 情境 | 輸入／狀態 | 預期 |
|---|---|---|
| F4 叫回舊 session | 檔案 3 小時前修改、啟動時已存在；之後一次寫入 prompt、回覆、一輪結束 | 舊紀錄標補讀；新紀錄不標，顯示「做完了」 |
| F4 跨界的一行 | 啟動時檔尾是半行，之後補完 | 該行當即時，只送一次 |
| F4 變小 | 第一次變動時比啟動時小或一樣大 | 照舊：整段尾巴當補讀 |
| F5 暫時錯誤 | 監看器報錯一次 | 「部分可用」；30 秒後重建，掃描完回到「正常」 |
| F5 中斷期間有寫入 | 報錯到重建之間，已跟的檔多了一輪結束，沒有收到變動通知 | 重建後補上，顯示「做完了」，舊事件不重送 |
| F5 持續錯誤 | 每次重建後、掃描完成前都報錯 | 一直「部分可用」，不閃回「正常」；同一波只記一次 log |
| F5 啟動失敗 | `watch` 丟例外，之後恢復 | 先補讀並送 `sync.ready`、「部分可用」；30 秒後重試成功，回到「正常」 |
| F5 等待重建時資料夾消失 | 報錯後資料夾被刪 | 「找不到」，照既有規則定期重查；不會有兩個計時器 |
| F5 等待重建時停止 | 報錯後 `stop()` | 計時器取消，不再建監看器 |

</frozen-after-approval>

## Code Map

**核心拆分**：`src/main/detection/adapters/jsonl/log-adapter.ts`（行號為現況）
- `source.ts`（新）-- :129-250 的型別：`ReadFacts`、`ReadContext`、`RecordTranslation`、`ScanGroup`、`ReadGate`、`JsonlLogAdapterOptions`。引用處改 import，不留 re-export。
- `line-hashes.ts`（新）-- :252-277、:589-624（`rereadShrunk` 的逐行雜湊），純函式。
- `read-plan.ts`（新）-- :452-497 決定從哪讀、是否補讀，純函式；F4 在這裡：回傳依序的讀取段，每段自己的 `replay`。
- `health.ts`（新）-- :338-342、:376-414（`rootMissing`、`watchFailed`、壞行計數）。
- `reader.ts`（新）-- `files`、`existed`、`unusableStarts`、`readOpen`、`read`、`scanRecent`、`byAge`。`existed` 由 Set 改成「路徑 → 掃描時大小」；取不到大小時當成全部是舊的。
- `log-adapter.ts` -- 只留生命週期：start／stop、`begin`、重查計時器、`deliver`、`sync`。檔頭說明跟著搬到各檔。
- `trailing-reads.ts`（新，第 2 層）-- trailing read 的計時器（`trailing`、`armTrailingRead`、`cancelTrailingReads`），讓 `log-adapter.ts` 維持在約 350 行內。
- 補讀完成前報錯再重建時，仍要走首次補讀；補過之後才走「補上中斷期間的變動」（對掃描到、時間窗內的檔做一次 `change` 讀取，不更新 `existed`）。

**三個轉接器的重複**（`claude-code/`、`gemini/`、`cursor/`）
- `jsonl/records.ts` -- 加 `idOf(value, max?)`，取代 `claude-code/translate.ts:129`、`gemini/translate.ts:160`、`cursor/translate.ts:121`（`toolNameOf`）。
- `jsonl/events.ts`（新）-- 共用事件欄位，取代三份 `commonFields`（`claude-code/translate.ts:161`、`gemini/translate.ts:277`、`cursor/translate.ts:107`）。示範轉接器的 `common` 規則不同，不動。
- `jsonl/subagents.ts`（新）-- subagent 的 `gate` 與 `scan` 的列檔、列資料夾、分兩組；取代三個轉接器檔裡的同一段。各來源只留自己的資料夾結構。gate 以「父 session」「這次讀取開始了哪個 session」兩個函式為參數。
- 各 translate 的 `RecordContext`、`Translation` 改用 `ReadContext`、`RecordTranslation`。
- 2.5 的接點：Codex 靠第一行判斷 subagent，用不到這個 gate，所以 gate 維持選用；它的「resume」案例靠 F4。

**store**
- `src/main/persist/versioned-file.ts`（新）-- 讀檔、去 BOM、JSON、`schemaVersion` 檢查、migration；回傳「不存在／讀不到（代碼）／壞檔（原因）／可用（資料、從哪版升級）」，由擁有者寫 log、決定預設值。取代 `settings/store.ts:389-447`、`pool/store.ts:436-486`、`packs/store.ts:328-379`。
- `src/main/persist/debounced-write.ts`（新）-- 延遲寫入與立即寫出，取代 `settings/store.ts:545-553`、`:626-636` 與 `pool/store.ts:605-613`、`:767-777`。
- `setAside` 留在各 store（文字與預設值不同，已共用 `renameBroken`）。

**測試**
- `test/helpers/fake-settings.ts`（新）-- 合併 `detection.test.ts`、`detection-synced`、`-claude-code`、`-gemini`、`-cursor` 的 `fakeSettings`。
- 可改斷言的三個案例：`detection-claude-code.test.ts:703`（F4）、`:944`（啟動失敗的 log 文字）、`:967`（監看器報錯）。
- F4、F5 的新案例放 `detection-jsonl-log-adapter.test.ts`，沿用它的假來源與 `fakeWatcher`。

**Shared files touched**：`src/shared/constants.ts` 只改 `RECORDS_FOLDER_RECHECK_MS` 的註解。

## Tasks & Acceptance

**Execution（依序三層）：**
- [x] 第 1 層 `src/main/detection/adapters/` -- 拆 `log-adapter.ts`、抽三個轉接器的共用部分、`test/helpers/fake-settings.ts`；行為不變 -- 先有乾淨結構
- [x] 第 2 層 `jsonl/read-plan.ts`、`reader.ts`、`log-adapter.ts`、`health.ts`、`detection-jsonl-log-adapter.test.ts`、`detection-claude-code.test.ts`、`constants.ts` 註解 -- 修 F4、F5，矩陣每列一個測試
- [x] 第 3 層 `src/main/persist/`、`settings/store.ts`、`pool/store.ts`、`packs/store.ts` -- 抽讀檔與延遲寫入；新 helper 各一個主要路徑測試
- [x] `_bmad/custom/bmad-build.toml:55` -- 只改 Lanes 那句：B 線改做 Epic 2 收尾（B7，再 2.5；`src/main/detection/`），Epic 5 已於 2026-12-08 完成
- [x] `sprint-status.yaml`、`deferred-work.md`、`CODEMAP.md` -- 行動項目標 in-progress；附加 AV3 剩餘項目一筆；重新產生

**Acceptance Criteria:**
- Given 第 1 層完成，when 跑 detection 的既有測試，then 斷言一行都沒改且全部通過
- Given 全部完成，when 看 `jsonl/`，then 每個檔不超過約 350 行，三個轉接器沒有各自的 `gate`、`commonFields`、`idOf`
- Given 全部完成，when 跑設定、角色池、角色包的既有測試，then 斷言沒改且全部通過
- Given 真的 chokidar，when 監看器報錯後重建，then 之後的寫入仍讀得到

## Implementation Notes

**第 1 層（2026-12-16 完成）**：`log-adapter.ts` 992 → 378 行。detection 既有 22 檔 978 個測試全過，斷言沒改；typecheck、depcruise 通過。
- 比規格多一個 `jsonl/source-calls.ts`：呼叫來源回呼時的 try/catch 與「同一錯誤只記一次」收成 `callSource`。`read.ts` 多 `firstLine`、`listFolder`、`mtimeOf`、`realFolder`。
- `Transcript`／`ChatLog` 型別移到各自的 `translate.ts`，避免循環 import。

**給第 2 層：**
- `planRead()` 目前只回傳一段，多段改在這裡；`reader.ts` 的 `translateLines()` 可逐段呼叫。`rereadShrunk` 的雜湊要連續跨段。
- `health.rootFound()` 現在會順便清掉監看器錯誤，F5 要改成新監看器掃描完成且期間沒報錯才清。
- 重建時若記錄資料夾解析出的真實路徑跟原本不同（符號連結改指別處），當成新資料夾：先忘記全部，再照啟動時補讀。
- 重建的 log 不要寫成「資料夾又出現了」。

**第 2 層（2026-12-16 完成）**：F4、F5 修好，矩陣九列各有測試，另有一個真 chokidar 的重建測試；detection 22 檔 990 個測試全過。
- 多拆出 `jsonl/read-segments.ts`（逐段讀與翻譯）、`jsonl/scan.ts`（掃描結果與大小）；`watcher.ts` 加 `createCurrentWatcher`（先關再建、忽略舊監看器的事件）。
- `existed` 記大小；第一行完整但不能當開頭的檔，之後變得可用時整段當補讀（視為整檔重寫）。
- 監看器一直建不起來時，每 30 秒的重試會順便讀一次有變動的檔。
- 過程紀錄：子代理誤用 `npx prettier`，下載了專案沒有的工具到 `~/.npm/_npx/b388654678d519d9`；`package.json`、lock 檔沒變，格式已用專案的 `oxfmt` 改回。

**第 3 層（2026-12-16 完成）**：`persist/versioned-file.ts`、`persist/debounced-write.ts`；設定、角色池、角色包索引改用，log 文字與順序不變，三個 store 的既有測試檔一行沒改。
- 連帶拿掉 `settings/migrations.ts` 沒人再用的 `isPlainObject` re-export。

**整合檢查（2026-12-16，主流程自己跑）**：typecheck、depcruise 通過；detection、persist、settings、pool、packs 共 1924 個測試通過、2 個略過。完整 `npm test` 與 lint 等審查後再跑。`log-adapter.ts` 371 行，略超過「約 350」，再拆就要把生命週期切開，不拆。

**審查修正（2026-12-16）**：三層審查 30 條，修 14 條（合成 7 項），延後 2 條，其餘拒絕（見 Review Triage Log）。
- 重建前先補讀一次，不等新監看器掃描完：實測 chokidar 掃描中遇到 EMFILE 只送 error、永遠不 `ready`。「中斷期間有寫入」因此在重建當下就補上。
- 資料夾消失會一併清掉監看器錯誤，回來後直接「正常」。
- 新增 `test/main/detection-jsonl-read-plan.test.ts`；`settings/migrations.ts` 的 `migrateSettings` 沒人用，刪除。

**完整檢查（2026-12-16，審查修正後）**：完整 vitest：檔案 125 passed | 1 skipped (126)；測試 6141 passed | 2 skipped (6143)；typecheck、depcruise、lint、`codemap:check` 通過。沒跑：e2e、真的 app、Windows（交給 CI）。

## Spec Change Log

## Review Triage Log

第 1 輪（2026-12-16）。B = Blind Hunter、E = Edge Case Hunter、V = Verification Gap（VO = 它的其他發現）。沒有 intent_gap、bad_spec，不回圈。

| # | 發現 | 判定 | 分流 | 依據 |
|---|---|---|---|---|
| E1 | 重建的監看器報錯後始終不 `ready`，補讀就不會發生 | medium | patch（甲） | 實測：掃描中一個資料夾讀到 EMFILE，chokidar 送 error 後 6 秒都沒有 `ready`（readdirp 把串流 destroy，`_handleRead` 永遠等不到 end）。舊監看器已關，之後的寫入全讀不到，比改動前差 |
| E2 | 首次掃描中報錯且 30 秒內沒 `ready`：一直重建，首次補讀永遠不做 | medium | patch（甲） | 同一根因：讀取只掛在 `ready` |
| E6 | 宣稱「重建一定補上」，實際有例外 | medium | patch（甲） | E1 的部分成立；E3 的部分見該列 |
| V1 | 首次掃描完成前報錯的補讀與 `sync.ready` 沒有測試 | medium | patch（甲） | 甲改到同一段，一起補 |
| V2 | 監看器起不來時每 30 秒補讀沒有測試 | medium | patch（甲） | 同上 |
| B2 | 監看器壞掉後資料夾消失再回來，先送「部分可用」才「正常」；再壞不記 log | low | patch（乙） | 成立：`rootMissing()` 沒清 `watcherFailed`；改動前直接是「正常」。一行修正 |
| B7 | 恢復時先送「正常」才補讀；補讀數量沒進 log | low | patch（丙） | 順序成立，但同一個 tick 內；移一行。log 數量是新功能，不加 |
| B8 | F4 的大檔兩段、`Infinity` 分支沒測；`planRead` 沒有單元測試 | medium | patch（丁） | 與 V5 同一缺口 |
| V5 | 「舊內容只補讀最後 2 MiB」沒測 | medium | patch（丁） | F4 定案的主要路徑；純函式，一張表就夠 |
| B10 | 真 chokidar 測試失敗時不還原 `fs.watch` | low | patch（戊） | 成立：spy 與 `startReal` 在 `try` 之外；移進去即可 |
| VO2 | 兩個真監看器 fixtures 測試的註解過時，斷言看不出新紀錄有沒有當即時 | low | patch（己） | 成立：F4 後新紀錄是即時，`replay === true` 只由舊內容滿足 |
| B11 | `migrateSettings` 在 `src/` 沒人用；檔頭說明過時 | low | patch（庚） | `grep` 只剩 `settings-store.test.ts`；刪除即可 |
| E5 | 同 B11 | low | patch（庚） | 同上 |
| VO3 | 同 B11 | low | patch（庚） | 同上 |
| VO1 | 舊 session 只被寫入標題，也會冒出來顯示「等你回覆」 | medium | defer | 成立。根因在 `sessions.ts`／`reducer.ts`：過期 session 收到即時 `session.meta` 就用空條件重建；app 一直跟著的 session 本來就會這樣，F4 讓沒跟過的也一樣。凍結區禁止改 `sessions.ts` |
| B13 | `bmad-build.toml` 同一行還留著 Story 5.3 的提醒，檔頭也寫 Epic 4／5 | low | defer | 成立；規則檔依流程不在審查中改 |
| B1 | F4 即時段沒有大小上限 | low | 拒絕 | 凍結區定「之後寫入的當即時事件」；已跟的檔本來就沒有上限。改成補讀會讓一次寫超過 2 MiB 的舊 session 又漏掉「做完了」 |
| E4 | 同 B1 | low | 拒絕 | 同上 |
| B3 | 斷線期間被刪的檔沒忘掉，同路徑重建會從舊 offset 讀 | low | 拒絕 | 成立，但檔名是 session id，刪掉後同名重建幾乎不會發生；建議的修法在掃描暫時失敗（EMFILE）時會把全部忘掉、整批重送 |
| E3 | 同 B3 | low | 拒絕 | 同上 |
| B4 | 「掃描完才報錯」每 30 秒翻一次狀態、各記兩行 log | low | 拒絕 | 凍結區定「掃描完成、期間沒再報錯就回正常」「不遞增間隔」 |
| B5 | 局部錯誤要整棵重掃，成本沒量 | false | 拒絕 | 實測 800 個資料夾、4,000 檔重掃約 0.1 秒；間隔是使用者定案 |
| B6 | 同一波不同錯誤代碼被吃掉 | false | 拒絕 | 矩陣明定「同一波只記一次 log」 |
| B9 | 重建時符號連結改指別處沒測 | low | 拒絕 | 非驗收主要路徑，依團隊規則不補 |
| V6 | 同 B9 | low | 拒絕 | 同上 |
| B12 | Claude Code、Cursor 的 gate 兩個函式相同；`SettingsFs` 自己宣告 `readFileSync` | low | 拒絕 | 各 4 行的來源規則，收成預設值要多一層參數；`SettingsFs` 不符時 typecheck 會擋 |
| B14 | `deferred-work.md` 舊條目的行號失效 | low | 拒絕 | 條目寫了函式與文字，搜得到；檔案只能在檔尾附加 |
| V3 | 斷線期間叫回的舊 session（F4×F5）沒測 | medium | 拒絕 | 兩條各自的主要路徑都有測試；交集依團隊規則不補 |
| V4 | 新段沒有事件時名稱事件的 `replay` 沒測 | medium | 拒絕 | 現在的行為正確；非驗收主要路徑，依團隊規則不補 |
| V7 | 掃描時取不到大小沒測 | low | 拒絕 | 同上；丁的表會含 `Infinity` 一列 |

## 使用者不在時代決的事

使用者 2026-12-16 17:15 經主 session 授權：19:40 前自主推進，問題採推薦選項；不含 git 寫入、安裝套件、刪檔、繞過 hook。當晚不 commit、不 push。

| 題目 | 選了什麼 | 為什麼 |
|---|---|---|
| 舊 session 只被改標題，也會冒出來顯示「等你回覆」，B7 要不要處理 | 不處理，記到延後清單 | 根因在 `sessions.ts`，核准的範圍寫明不改；app 一直跟著的 session 本來就這樣 |
| 監看器壞掉又永遠掃不完時怎麼補 | 每次重建前先補讀一次，不等新監看器掃描完 | 改動最小，也讓中斷期間的寫入早一點出現 |
| 兩個真監看器 fixtures 測試不在「可改斷言」名單 | 原斷言不動，只改註解並多加一條「新紀錄是即時」 | 補 F4 的驗證，不放寬既有斷言 |

## Design Notes

F5 為什麼重建而不是「一段時間沒再報錯就當作好了」：chokidar 的底層 handle 報錯後就不能用（`handler.js` 的 `watcherUnusable`），那個資料夾之後的變動收不到。只清掉標示會變成「正常」但漏讀。

F4 的讀取段（一般情況只有一段）：

```
首次變動，掃描時 5 MiB、現在 5.1 MiB：
  [3 MiB, 5 MiB) replay: true
  [5 MiB, 5.1 MiB) replay: false   ← 接續前段的半行與翻譯狀態
```

名稱事件放在最後，`replay` 跟最後一個有產生事件的段相同。

## Verification

**Commands:**
- `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npx vitest run --reporter=dot` -- expected: 全部通過
- `npm run codemap` -- expected: `CODEMAP.md` 與程式一致

**Manual checks:**
- e2e 不在本機跑（F4、F5 不在 e2e 流程內），交給 CI。
