# 延後清單（還要做的）

- 新項目一律加在檔尾，格式照舊：`source_spec`、`summary`、`evidence` 三行，不用自己分段。
- 做完某一項：不改、不刪原項目，在檔尾加一項，寫明哪一項已處理和依據。下次整理時再搬到 `deferred-work-done.md`。這個檔設了 union 合併（`.gitattributes`），改既有的行會讓舊的那一行也留下來。
- 已解決、重複、過時的項目在同資料夾的 `deferred-work-done.md`，原文沒有刪。
- `status` 那一行是整理時加的：分類、核對日期、依據。「原第 N 項」是 2026-12-24 整理前的順序編號（對照 `1f7e397`），逐項的依據在 `workflow-records/2026-12-24-deferred-work-tidy/audit-v1.md`。
- `status` 裡沒寫資料夾的 `spec-*.md`、`epic-*.md`、`sprint-status.yaml` 都在本資料夾；`epics.md`、`ARCHITECTURE-SPINE.md` 在 `_bmad-output/planning-artifacts/` 底下。行號是核對當天的。
- 上次整理：2026-12-24，當時還要做的有 52 項（含檔尾〈新項目〉的 3 項）。

## 偵測

- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: 同一個 session 的補讀事件若晚於即時事件送到，較舊的 `turn.start`／`tool.start` 會清掉即時的 `done`／`error`，較舊的 `session.end` 會結束正在跑的 session，較舊的 `session.meta` 會蓋掉新名稱
  evidence: Story 2.2 審查 B1／E1／E2／E3（`src/main/detection/reducer.ts`、`src/main/detection/sessions.ts` 的 `apply`）。未驗證，若成立為 medium。Story 2.4 Claude Code 轉接器要合併狀態檔（即時）與 transcript（補讀），屆時二選一：約定每個來源先送完補讀再送即時事件，或由 `sessions` 忽略比該 session 最後一筆即時事件還舊的補讀。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 38 項）。已處理：較舊的 `tool.start`、request 不再重開已結束的一輪（`src/main/detection/reducer.ts:18-25`）；transcript 還沒讀過的 session 不送狀態檔的事件（`src/main/detection/adapters/claude-code/status-merge.ts:39`）。沒處理：較舊的 `turn.start`（`src/main/detection/reducer.ts:317-324`）、`session.meta`（`src/main/detection/sessions.ts:286-289`）不分補讀或即時。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: 同步是一次性的，`syncTimeoutMs` 從 `createSessions` 起算；補讀超過期限、轉接器重啟或較晚啟動時，同步後才到的補讀會逐筆發布，狀態會亂跳
  evidence: Story 2.2 審查 B2（`src/main/detection/sessions.ts` 的 `startedAt`、`syncDeadlinePassed`；`test/main/detection-sessions.test.ts` 有一個測試把逐筆發布定為預期）。未驗證，若成立為 medium。Story 2.3 接線時確認：`createSessions` 要在轉接器啟動前一刻建立，並決定轉接器重啟或同步後仍送補讀時要怎麼處理。
  status: 仍然有效（2026-12-24 核對，原第 39 項）。`src/main/detection/sessions.ts:15-18,233-238,372-374` 同步期限只算一次；資料夾後來才出現時照樣補讀、不再送 `sync.ready`（`src/main/detection/adapters/jsonl/log-adapter.ts:19-23`）。跟下一項（原第 43 項）是同一個原因。原第 49 項是這兩項的轉記，原文在 `deferred-work-done.md`；它多記的是：2.3 只有示範轉接器所以遇不到，2.4 只決定不加「同步中」（`spec-2-4-claude-code-transcript.md:216`），其餘沒有決定。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 同步期限過後才補讀到的 `tool.start`，在它的 `tool.end` 補讀到之前就被推測，發布 `approval` 後又撤回
  evidence: Story 2.2 推測部分審查 E3。與 2.2 上半審查 B2（同步是一次性的）同源。未驗證，若成立為 medium。Story 2.3 接線時一起決定補讀超過期限時的處理。
  status: 仍然有效（2026-12-24 核對，原第 43 項）。跟上一項（原第 39 項）是同一個原因；`src/main/detection/inference.ts:29-32`：補讀的工具呼叫從回填的開始時間算，同步時已超過門檻就立刻被推測。原第 49 項也轉記過這一項。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: macOS 睡眠期間 `performance.now()` 與 Node 計時器都不前進，闔上筆電一整晚後，`idle`、逾時、`done`、`error` 都會晚一整晚
  evidence: Story 2.2 審查 B4／E6。libuv 的 `uv_hrtime` 在 macOS 用 `mach_absolute_time`，睡眠時不增加。`sessions` 的 `now` 是注入的，所以 Story 2.3 接線時處理：`now` 用 `performance.now()` 加上睡眠偏移量，偏移量在 `powerMonitor` 的 resume 時以牆鐘差補上（`src/main/windows/power.ts` 已有 suspend／resume），然後呼叫 `retime()`；並在實機闔蓋確認。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 40 項）。程式已做：`src/main/detection/clock.ts:1-16`、`src/main/detection/detection.ts:478-494,568-578`。還缺這一項要求的實機闔蓋確認，驗收文件沒有紀錄（搜尋無命中）。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 上一輪的 `turn.end` 漏寫、工具還開著時收到新的 `turn.start`，舊工具會被推測，新的一輪顯示 `approval` 而不是 `thinking`
  evidence: Story 2.2 推測部分審查 E2。判斷器依 AD-21 只在 `turn.end` 清空工具。未驗證，若成立為 medium。在轉接器 story（2.4～2.7）以真實紀錄確認各來源會不會寫出沒有 `turn.end` 的下一個 `turn.start`；會的話，決定 `turn.start` 是否清掉上一輪的工具，或推測略過 `turn.start` 之前開始的工具。
  status: 仍然有效（2026-12-24 核對，原第 42 項）。`src/main/detection/reducer.ts:317-324`：`turn.start` 不清掉上一輪的工具。要有真實紀錄才能確認會不會發生。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 推測 `approval` 之後，同 id 的 exact `question.request` 才到，推測的 `approval` 優先序較高，仍顯示 `approval`（`inferred`）
  evidence: Story 2.2 推測部分審查 E4。要同時滿足 approval 為 `none`、question 為 `exact`、工具不在提問類清單、question 晚於門檻才寫入（例如 cursor 延遲寫入）。未驗證，若成立為 medium。Story 2.6／2.7 依真實紀錄補提問類清單並確認時機；若會發生，依 AD-22「同 id 的 exact 事件取代推測」，讓 exact 的另一種 request 關掉同 id 的推測。
  status: 仍然有效（2026-12-24 核對，原第 44 項）。`src/main/detection/reducer.ts:372-380`：exact 的 question 不會關掉同 id 的推測 approval；`:418` approval 優先。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: Claude Code 等批准時，狀態檔實際怎麼寫還沒有樣本；畫面上的確定「要你批准」、結束對話後的離場，也還沒有用真的 Claude Code 看過
  evidence: 狀態檔部分 2026-12-24 做完，使用者決定批准與離場兩項先跳過。「等你回覆」「要你決定」「工作中」已看過；批准與離場只有自動測試。確認方法：開一個會詢問權限的新對話，讓它執行要批准的指令並停在批准畫面，看桌寵是不是「要你批准」，同時記下狀態檔的 `status` 與 `waitingFor`；再封存那個對話，看角色是否離場。若批准時 `status` 不是 `waiting`，要改 `status-merge.ts`。
  status: 仍然有效（2026-12-24 整理，原第 57 項）。這一項當天才改寫，這次整理沒有另外對程式核對。跟下一項（原第 106 項）一樣，要用真的 Claude Code 看過才能關。
- source_spec: none
  summary: Claude Code 的 transcript 被刪除（例如在 Claude 桌面 app 刪掉 session，資料夾留下 `<sessionId>.desktop-released.json`、`reason: "delete"`）時，偵測端立刻結束那個 session，讓它離開清單、收回角色，不要等 `sessionExpireMs`（預設 2 小時）過期
  evidence: 使用者 2026-11-24 實機看到：13:56 刪掉的 session 在面板上一直是「休息中」，而且佔著池子裡唯一的角色（其他 session 都已釋放），直到過期才會消失。原因是 `src/main/detection/adapters/jsonl/log-adapter.ts:76` 規定轉接器從不自己送 `session.end`，transcript 不見只會「forgetting a transcript」（同檔約 `:923`）。要改的話會動到 Epic 2 這條設計：決定是只認 `.desktop-released.json` 這個標記，還是任何 transcript 被刪都算結束，以及其他來源（Gemini、Cursor、Codex）要不要比照。使用者選擇記下來之後再排，不在 3.7 處理。 2026-12-24 補充：Story 2.4 後半做完後，行程結束或狀態檔被刪時 session 會馬上離場；2026-12-23 的樣本顯示桌面 app 結束 session 時會刪掉狀態檔，所以預期這項已經解決，但還沒有實機看過。實機確認封存、刪除都會離場後，這項可以關掉。
  status: 仍然有效，等實機確認（2026-12-24 核對，原第 106 項）。程式已做：`src/main/detection/adapters/claude-code/status-merge.ts:21-22,388`；e2e `test/e2e/status-file.spec.ts:129`。這一項自己寫明實機看過才關。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-codex-cli-adapter.md`
  summary: Story 2.5 Codex CLI 轉接器：規格草稿已寫好（含從 2.4 抽出共用讀檔模組），等使用者跑 Codex 樣本後，核對對照表、定稿、實作
  evidence: 使用者 2026-11-11 決定先做 2.6 Gemini，2.5 留在 draft。本機原本沒有 `~/.codex`；曾裝過 Codex CLI 0.167.1 但沒有執行，使用者要求後已移除（`~/.codex` 從未產生）。格式依據是 `openai/codex` commit `5228d94a27b7f84cae4854acbb5ea3b3e90dfeaf` 的原始碼調查，未經真實樣本驗證，尤其是「跳出批准時工具呼叫是否已寫進紀錄」（推測靠這點）。回來做時，照規格草稿裡的樣本清單跑（一般的一輪、等 15 秒的批准、Esc 中斷、`/rename`、`/plan` 提問、`/new`、可選的 subagent）。若 2.6 先抽出了共用讀檔模組，2.5 的 Code Map 要改成直接使用它。
  status: 仍然有效（2026-12-24 核對，原第 58 項）。`src/main/detection/adapters/` 沒有 `codex/`；`sprint-status.yaml:52` 的 2-5 是 backlog。2026-12-24 另有一張單正在做 Story 2.5。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-gemini-cli-adapter.md`
  summary: 只補讀檔尾 2 MiB 時，檔尾之前的名稱與 session id 紀錄讀不到：Gemini 的 `$set.summary`、`$set.sessionId`，claude-code 的標題紀錄同樣
  evidence: Story 2.6 Gemini 審查 B4／VG-O1（medium）。app 重啟後，超過 2 MiB 的 chat log 名稱退回專案資料夾名，`$set.sessionId` 之後的事件掛在 header 的舊 id。來自 2.4 起的「補讀最後 2 MiB」規則；修法是補讀時另外掃檔尾之前的 `$set`（或標題）行，只取最新值。已列在 `gemini.ts` 的已知限制。
  status: 仍然有效（2026-12-24 核對，原第 63 項）。`src/main/detection/adapters/gemini/gemini.ts:39-41` 仍列為已知限制。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-gemini-cli-adapter.md`
  summary: Gemini 的 `error` 紀錄一律送 `error`＋`turn.end`，若 Gemini CLI 出錯後自動重試、同一輪接著回覆，這一輪會被提早結束
  evidence: Story 2.6 Gemini 審查 B7（未驗證，若成立為 medium）。本機 3 個樣本都沒有 `error`；要一筆「出錯後自動重試」的真實紀錄，確認 `error` 之後還會不會有同一輪的 `gemini` 訊息。
  status: 仍然有效（2026-12-24 核對，原第 64 項）。`src/main/detection/adapters/gemini/translate.ts:54,355-359`。沒有新樣本。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: Cursor 的推測批准／提問假設 assistant 那筆在工具執行、跳出批准、`AskQuestion` 被回答之前就寫入；若「step 寫完」包含工具跑完，推測會兩個方向都錯
  evidence: Story 2.7 審查 B2（未驗證，若成立為 medium）。結構調查看不出寫入時機。要在 Cursor 觸發一次需要批准的 `Shell` 和一次 `AskQuestion`，確認回答之前面板就已經顯示「要你批准」／「要你決定」。
  status: 仍然有效（2026-12-24 核對，原第 65 項）。`epic-2-acceptance.md:91-92,104`：D5、D6 擱置。原第 46 項（已解決）還沒實機驗證的部分也算在這一項。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: Cursor 可能有 `TodoWrite`、`ReadLints`、`SemanticSearch`、`LS` 這類不會跳批准的工具，以及 `CreatePlan`、`SwitchMode` 這類可能要使用者決定的工具，目前不在不推測清單或提問清單
  evidence: Story 2.7 審查 B3（未驗證，若成立為 medium）。本機 12 個 transcript 都沒出現這些工具名，名單出自去識別化腳本的 `CURSOR_TOOLS`（開發代理依一般知識列的）。實機驗收看到這些工具時，再請使用者決定要不要加進 `sources.ts` 的清單。
  status: 仍然有效（2026-12-24 核對，原第 66 項）。`src/shared/sources.ts:167-177`；`epic-2-acceptance.md:94,104`：D8 擱置。原第 46 項（已解決）還沒實機驗證的部分也算在這一項。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: 共用 watcher 跟住所有歷史 session 資料夾、數量沒有上限；Cursor 一個 session 一個資料夾，被 watch 的資料夾數會隨使用歷史一直增加
  evidence: Story 2.7 審查 B6（未驗證，若成立為 medium）。共用 `shouldFollow` 對資料夾不看新舊，claude-code 的 `<id>/`、`subagents/` 從 2.4 起就是這樣。要量幾百個 session 資料夾時的 watch handle 數與啟動 scan 時間才知道有沒有問題；可能的修法是發現 session 資料夾時先 stat 它的 transcript，不在 discovery window 內就不跟。
  status: 仍然有效（2026-12-24 核對，原第 67 項）。`src/main/detection/adapters/jsonl/watcher.ts:199-221`：資料夾不看新舊，全部跟住。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: 補讀到停在 step 中間、最後是可推測工具的 transcript（例如 Cursor 當掉）時，會一直顯示「要你批准（推測）」直到 session 過期
  evidence: Story 2.7 審查 B7（low）。這是 2.6 推測機制的既有設計：補讀的工具呼叫從回填的開始時間起算，同步時就推測（`inference.ts` 模組註解），gemini 也一樣。可能的修法是補讀時對已經很舊的開啟工具不做推測。
  status: 仍然有效（2026-12-24 核對，原第 68 項）。`src/main/detection/inference.ts:29-32`：補讀的工具呼叫從回填的開始時間算，同步時已超過門檻就立刻被推測。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: `src/main/detection/adapters/cursor/project-name.ts` 第 6、15 行註解的範例路徑含系列名稱，可能違反 NFR7；換成中性的範例路徑，並考慮讓字面值掃描加入從 `characters/` 產生的禁用名單
  evidence: Story 3.1 下半段審查 B17（medium）。2.7 寫入的既有註解，不是下半段造成；下半段的字面值掃描只比對契約包的 id。
  status: 仍然有效（2026-12-24 核對，原第 78 項）。`src/main/detection/adapters/cursor/project-name.ts:6,15` 的註解還在；2026-12-24 清名稱的 `1f7e397` 沒有動 `src/`。後半句提到的 `characters/` 資料夾已不存在。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-b7-adapter-cleanup.md`
  summary: 已過期的 session 只被寫入一筆標題（`/rename`、離開或叫回時工具重寫的 `custom-title`），會重新出現在清單與舞台上，顯示「等你回覆」，最久到 `sessionExpireMs`（預設 2 小時）
  evidence: 2026-12-16 B7 審查 VO1（medium）。即時的 `session.meta` 進 `src/main/detection/sessions.ts` 的 `apply` 時，過期的條件當成沒有，`reducer.ts` 用空條件從現在算起，`evaluate` 給 `waiting`。app 一直跟著的 session 原本就會這樣；B7 修 F4 之後，啟動時太舊而沒補讀的也一樣（之前整段標補讀，不會出現）。可能的做法：沒有現存條件時，只有 `session.meta` 不建立 session；要先決定「叫回舊 session 但還沒輸入」要不要顯示。B7 的核准範圍不含 `sessions.ts`。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 130 項）。只有 `session.meta` 仍會建立 session（`src/main/detection/reducer.ts:90-94`）。Claude Code 讀得到狀態檔時，程式已結束的 session 不會被標題叫回（`src/main/detection/adapters/claude-code/status-merge.ts:21-25`）。

## 角色包（匯入、內建包）

- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-entry.md`
  summary: 接近上限的 `.awpet` 匯入會讓 main thread 卡 2 秒以上：512 個檔時 `installPack` 約 2.0～2.1 s（每個檔 fsync），約 64 MiB 的入口時 `inspectPack` 約 2.1～2.3 s（`vm.Script` 編譯約 1.9 s）。建議：(1) 替入口加大小上限（例如 4～8 MiB，編譯時間大致隨大小線性），最便宜；(2) 檢查與安裝移到 `utilityProcess` 或 `worker_threads`（main 只收計畫或結果），期間 tray、IPC、StageView 照常；(3) 安裝改成先寫完所有檔、再逐一 fsync（或只在寫 `index.json` 前統一 fsync），減少寫入與 fsync 交錯的成本，要另外量
  evidence: Story 3.2 下半段量測（上半段審查 B11 延後的量測），Apple M4、本機 Node 的 vitest，`AWP_MEASURE_IMPORT=1 npx vitest run test/main/packs-import-timing.test.ts` 可重跑；數字記在 `spec-3-2-pack-import-entry.md` 的 Implementation Notes。Electron 內的 V8 版本不同，數字可能有差。目前匯入期間面板只顯示「讀取中…」，卡住時連這行都要等推送恢復才會更新。
  status: 仍然有效（2026-12-24 核對，原第 81 項）。`src/shared/constants.ts:59-81` 沒有入口大小上限；`src/main/` 沒有 `utilityProcess`、`worker_threads`。原第 80 項（已解決，在 `deferred-work-done.md`）的量測結果延續到這一項。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-entry.md`
  summary: 選檔對話框的 promise 若永遠不 settle（例如面板在 sheet 開著時被銷毀），`packImport` 會卡在「讀取中」，之後的匯入都被忽略，直到重啟
  evidence: Story 3.2 下半段審查 E1（maybe-false，若成立為 medium）。macOS 視窗掛著 sheet 時關閉鈕停用，面板只在使用者關閉或結束 app 時銷毀，日常大概碰不到；要確認的是 Electron 45 在父視窗銷毀時 `dialog.showOpenDialog(parent, …)` 會不會回 `canceled`。若不會，importer 需要在面板關閉時把 `reading`（選檔中）退回原狀態。
  status: 仍然有效（2026-12-24 核對，原第 82 項）。`src/main/packs/importer.ts:224-244`：等 `chooseFile()`，沒有面板關閉時退回的處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-tick-and-draw.md`
  summary: 同版本覆蓋安裝後，overlay 的 manifest、素材快取與沙盒仍是舊的（都以 `packId@version` 為 key）；3.9「包更新後卸除舊沙盒、重載」要一併處理同版本覆蓋，例如在 index 與 StageView 帶一個每次安裝都會變的識別
  evidence: Story 3.6 中段審查 E2（medium）。3.2 允許同版本重裝（經確認），新的素材 key 會被當成 unknown-asset 丟掉。
  status: 仍然有效（2026-12-24 核對，原第 95 項）。`src/overlay/looks.ts:133-140`、`src/overlay/renderer/textures.ts:84-85` 仍只看版本；`src/overlay/pack-host/host.ts:1021-1029` 只會重啟已經停住的沙盒。有兩筆重複，原文在 `deferred-work-done.md`：原第 100 項（暫時的做法是重新匯入時版本號加 1；要做的話會動 `src/shared/packs.ts`、`main/packs` 的 store、overlay 的 pack-host、looks、textures）、原第 115 項（main 端已會在同版本重新匯入時重讀 manifest，overlay 沒有，可能因此再判 `draw-timeout`）。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 預設角色包之後出新版時，已經裝過的使用者拿不到；移除後也沒有地方可以裝回來（`.awpet` 只在 app 裡面，移除確認文字說的「重新匯入同一包」做不到），`index.json` 壞掉被改名後也不會自動補回。需要一個「更新／重新安裝內建角色包」的做法，並決定會不會蓋掉使用者自己匯入的版本
  evidence: 3.10 審查 B5、E2（medium）。3.10 照使用者要求只自動裝一次，記號檔 `packs/default-pack.json` 已存下當時的 `packId` 與 `version` 供之後使用。目前的替代做法：移除前先按「匯出…」。
  status: 仍然有效（2026-12-24 核對，原第 133 項）。`src/main/packs/default-pack.ts:7-12`：記號檔在就什麼都不做，只裝一次；檔裡存了 id 與版本，留給之後的 story。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 4.8 的 `stage.hold` 合併後，讓睡著的膠囊小人停在原地睡，不再閉著眼走
  evidence: 3.10 代決第 10 項。改 `resources/default-pack/default-buddies/entry.js`，狀態變成 `idle` 時 `hold`、離開時放開。
  status: 仍然有效，暫停（2026-12-24 核對，原第 134 項）。`resources/default-pack/default-buddies/entry.js` 沒有 `hold`。使用者 2026-12-18 決定先停做小人，這一項跟著暫停。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 需求與註解還寫著沒有預設角色包的舊行為：`SPEC.md` CAP-18 的成功條件「全新安裝啟動後，畫布是空的」；`src/main/packs/store.ts` 檔頭說只有它寫 `userData/packs/`（現在 `default-pack.ts` 也在那裡寫記號檔）
  evidence: 3.10 審查 B15（low）。`SPEC.md` 不在這次允許修改的範圍；`store.ts` 當時 B7 正在改，等合併後再補。
  status: 仍然有效（2026-12-24 核對，原第 135 項）。`_bmad-output/specs/spec-ai-watchdog-pet-stage/SPEC.md:72`、`src/main/packs/store.ts:2-3` 還是舊說法。

## 沙盒與包的執行

- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-bitmap.md`
  summary: 包可以跨格囤積 `stage.snapshot` 的 ImageBitmap（每格每 actor 一張、留著不送），佔用大量記憶體；目前沒有每包的記憶體上限。
  evidence: 2026-11-19 審查 E5。`stage.snapshot` 改成每格每 actor 一次後，產生速度有了上限，但留著不送的圖仍會累積（512×512 一張約 1 MiB）。這跟包自己配置大陣列同類，原本就沒有限制，適合跟 3.7～3.9 的失敗判定一起處理。
  status: 仍然有效（2026-12-24 核對，原第 98 項）。`src/sandbox/worker-bootstrap.ts:740-743` 只限每格每個 actor 拍一次，沒有留存上限。原第 99 項是同一件事的具體做法（每個 actor 最多留 4 張，再拍就關掉最舊的），原文在 `deferred-work-done.md`。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: （未驗證，若屬實為 medium）`advancedBitmap` 角色停在佔位時，包每格送的 ImageBitmap 從不顯示、被下一則取代，全部交給 GC（`host.ts` 的 3.6 規則），可能在幾分鐘的佔位期間堆積記憶體
  evidence: 2026-11-24 Story 3.7（上）審查 E2、B5（maybe-false）。要確認：在真 Electron 讓一個每格 snapshot 512×512 的 bitmap 包停在對應不到的狀態幾分鐘，量 overlay 行程與 GPU 記憶體是否持續上升；若會，舞台在取代佔位 actor 的 draw 時主動 `close()` 那些圖，並在作者文件勸包佔位期間回空陣列。可與 3.6 那兩筆 snapshot 囤積的記憶體上限一起處理。
  status: 仍然有效，未驗證（2026-12-24 核對，原第 104 項）。沒有量測紀錄。`src/overlay/pack-host/host.ts`、`src/overlay/renderer/scene.ts` 沒有 `close()`，只有 `src/overlay/renderer/pixi-stage.ts:682` 有。跟上一項（原第 98 項）都是 snapshot 圖佔用的記憶體。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-swap-character.md`
  summary: Story 3.9 第三條 AC「包更新後以原 `actorId` 重新送出」沒有測試鎖住：`test/overlay/pack-host.test.ts` 約 `:903` 只驗證舊沙盒移除、新沙盒的 `load` 來源，`test/overlay/pack-host-draw.test.ts` 約 `:860` 只驗證舊 draw 清掉；沒有斷言新沙盒第一個 tick 的 `init` 帶著原來的 actorId
  evidence: 2026-11-25 3.9（上）審查第 6 條（medium，測試缺口，行為本身由 `stage-messages.ts` 的 `composeTick` 在新 stage state 第一個 tick 送 `init`、內容是當下所有 actor 而來）。適合在 3.9（下）改 pack-host 重建流程時一起補，因為重建後同樣要以原 actorId 重送。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 109 項）。重建的路徑已有測試：`test/overlay/pack-host-draw.test.ts:1283`。換版本的路徑仍沒有：`test/overlay/pack-host.test.ts:1497-1532`。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-crash-restart.md`
  summary: 決定 `stage.*` 訊息洪水能不能經由 `draw` 被限速而讓包判 `draw-timeout`：現在 `draw` 與 `stage.*` 共用每包訊息額度（`PACK_MESSAGE_RATE_LIMIT` 120 則／秒，3.6 起），一直塞滿額度的包 10 秒後會失敗重啟；若不應該，回答 `frame` 的那則 `draw` 不計入額度（會改到 `pack-host-draw.test.ts` 3.6 的「在途」測試）
  evidence: 2026-11-26 3.9（中）審查 B7、E5、VG-2（medium）。使用者定案「`stage.*` 訊息超過頻率照舊只丟、不判失敗」；文件已改寫成實際行為（`stage.*` 本身只丟，但會連帶擠掉 `draw`），行為是否要改留給使用者決定。
  status: 仍然有效，等使用者決定（2026-12-24 核對，原第 113 項）。`src/overlay/pack-host/host.ts:111-114` 的說明仍是現在的行為：`stage.*` 與 `draw` 共用訊息額度，一直塞滿的包連 `draw` 也被丟，最後判失敗。要不要改還沒決定。

## 舞台繪圖

- source_spec: `_bmad-output/implementation-artifacts/spec-4-1-wander.md`
  summary: 角色遊走後，畫面更新仍限每秒 30 格(`src/overlay/renderer/display.ts` 的 `capFrameRate`)，走路是 30 fps;要不要在有角色移動時提高上限(例如 60),需先量 CPU／GPU 預算
  evidence: Story 4.1 審查 B5(low)。上限原本的理由是「包的 draw 每 tick 最多變一次」，遊走後位置在兩個 tick 之間也會變;使用者 2026-12-01 預覽時接受目前的走路效果。
  status: 仍然有效（2026-12-24 核對，原第 121 項）。`src/overlay/renderer/display.ts:25-26`：`ticker.maxFPS` 仍設成 `TICK_HZ`。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-6-fire-and-hit.md`
  summary: 圖層順序「角色 → 飛行物件 → 名牌」只靠 `src/overlay/main.ts` 的 `app.stage.addChild(layer, flightLayer, badgeLayer)`，沒有任何測試鎖住；順序寫反時飛行物件會畫在角色後面或蓋住名牌，所有測試照過（3.8 那條「名牌畫在所有角色之上」是同一個原因，現在多了一層，可以一起處理）
  evidence: Story 4.6 審查 BH16、VG1（medium）。`projectile-layer.test.ts` 只有單獨一個圖層，`fire.spec.ts` 只看畫了幾個、圖有沒有交給 WebGL，跟順序無關。做法：把三個圖層的組裝抽成一個小函式，單元測試斷言 `parent.children` 的順序（PixiJS 在 Node 下就能跑）。
  status: 仍然有效（2026-12-24 核對，原第 132 項）。`src/overlay/main.ts:427` 是 `app.stage.addChild(layer, flightLayer, badgeLayer)`；`src/overlay/`、`test/overlay/` 沒有鎖順序的函式或測試。原第 107 項（3.8 當時只記名牌圖層）已涵蓋在這一項，原文在 `deferred-work-done.md`。

## 視窗、選單列

- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: 第一次 `npm start` 曾出現沒有 renderer 的情況，原因未查明
  evidence: 之後 3 次都正常；再發生時保留當下的主程式輸出再追查。Story 1.5 開發時另觀察到一次「第一次開的面板約 3.6 秒後自行關閉」，可能相關，見下方新條目。
  status: 仍然有效，觀察項（2026-12-24 核對，原第 14 項）。沒辦法由程式核對；文件裡沒有再發生的紀錄（搜尋只命中原規格）。之後有沒有再發生：還沒查，要問使用者。跟下一項（原第 17 項）都是啟動時的偶發觀察。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-tray-entry-panel-window.md`
  summary: 第一次開的面板曾在約 3.6 秒後走一般 `closed` 路徑自行關閉，原因未確認（未驗證，若屬實為 medium）
  evidence: 只在開發代理的一次 `npm start` 出現，之後沒有重現；再發生時保留運行紀錄的 `windows` 行與 DevTools 狀態，確認是誰觸發關閉。
  status: 仍然有效，觀察項（2026-12-24 核對，原第 17 項）。同上一項（原第 14 項）；只有 `spec-1-5-tray-entry-panel-window.md:210,235` 的原始紀錄。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-transparent-canvas.md`
  summary: Windows／Linux 的穿透、透明與跨 DPI 螢幕 `setBounds` 只有單元測試
  evidence: 開發代理只能在 macOS 實測；Windows 上 Electron 在不同 DPI 螢幕間 `setBounds` 有已知的大小偏差問題。需在 Windows 實機確認，Story 2.3 的端到端測試可補 `getBounds()` 檢查。
  status: 仍然有效（2026-12-24 核對，原第 20 項）。`epic-1-acceptance.md:101-105` 仍是「未驗證（沒有 Windows 機器）」；`test/e2e/` 沒有 `getBounds`。CI 的 Windows e2e 只證明能啟動、能畫。跟下一項（原第 26 項）都要 Windows 實機。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: Windows 關機或登出不觸發 will-quit，500 ms 內的設定變更會遺失，紀錄也沒有結束行（R11，重提 1.4 E3）
  evidence: `src/` 沒有 `session-end`。1.4 當時拒絕的理由「視窗由 1.5 重寫」已經不成立。在 Windows 實機驗證時，於畫布視窗掛 `session-end`，同步寫設定、停止畫布並記一行。
  status: 仍然有效（2026-12-24 核對，原第 26 項）。`src/` 沒有 `session-end`（搜尋無命中）。要 Windows 實機才能確認。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-acceptance.md`
  summary: 選單列的佔位圖示（空心圓圈）很難認出來，使用者驗收時在選單列找不到 app（A1）
  evidence: 2026-11-06 打包版實機驗收：圖示確實存在（副螢幕選單列 x=3186），但要由 Claude 指出位置才找得到。正式圖示設計前，至少換成較容易辨認的佔位圖，或在第一次啟動時提示 app 在選單列。
  status: 仍然有效（2026-12-24 核對，原第 22 項）。`src/main/windows/tray-icon.ts:45,85` 仍是圓環。2026-12-24 另有一張單（A9 第一次使用的引導）正在做這一項與下一項。原第 48 項是這兩項的重複，原文在 `deferred-work-done.md`；它多記的是「A9」這個代號，以及它是從 Story 2.3 拆出來的。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-acceptance.md`
  summary: 使用者以為關掉面板就是結束 app，目前沒有任何提示說明 app 會繼續留在選單列
  evidence: 2026-11-06 驗收時，使用者回報「結束了」，紀錄卻只有 `panel closed`。常駐是 FR7 的預期行為；可考慮在第一次關掉面板時提示一次，或在面板上標示「關閉後仍在選單列執行」。
  status: 仍然有效（2026-12-24 核對，原第 23 項）。`src/` 搜尋「仍在」「繼續執行」沒有命中。A9 那張單也包含這一項（見上一項）。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: StageView 的 canvas 區段發佈的是要求的位置，不是實際位置；偏差只記一行（R13）
  evidence: `src/shared/stage-view.ts:62-76`、`src/main/windows/canvas-window.ts:213-234`。Story 3.x 開始畫角色時，和 DPI、setBounds 偏差的延後項目一起處理：把實際 bounds 寫回，或在契約加上偏差欄位。
  status: 仍然有效（2026-12-24 核對，原第 28 項）。`src/main/windows/canvas-window.ts:343-353`：實際位置有偏差時只記一行警告。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: 設定只存 Display.id，換接埠或接擴充座後 id 可能改變（R14）
  evidence: `src/shared/settings.ts:28-34`，平台行為沒有實測。Epic 5 舞台設定時決定要不要存輔助資訊（名稱、尺寸）；在那之前，規格寫明「id 改變時退回主螢幕，需要使用者重選」。
  status: 仍然有效（2026-12-24 核對，原第 29 項）。`src/shared/settings.ts:118` 仍只存 `canvasDisplayId`；Epic 4、5 的回顧與收尾文件沒有相關決定（搜尋無命中）。

## 面板與設定

- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-tray-entry-panel-window.md`
  summary: 面板的 React 元件（錯誤訊息、訂閱的掛載與卸載、`aria-current`）沒有元件層級的自動測試
  evidence: Vitest 目前是 node 環境，元件測試需要 jsdom 或 happy-dom 等新套件；Epic 2 面板有實際內容時決定是否引入。hash 切頁邏輯已抽成純函式並測試。
  status: 仍然有效（2026-12-24 核對，原第 18 項）。`vitest.config.mts:7-8` 是 node 環境、只收 `.test.ts`；`package.json` 沒有 jsdom 或 happy-dom；沒有測試 import `App.tsx`。e2e 已涵蓋一部分：編輯頁（`test/e2e/character-edit.spec.ts:156-353`）、角色包頁的失敗提示與匯入取代（`test/e2e/crash.spec.ts:335,358`）、移除（`test/e2e/default-pack.spec.ts:201`）。有四筆重複，原文在 `deferred-work-done.md`：原第 69 項（2.8：狀態的 class、標記、按鈕停用、點擊與錯誤區）、原第 70 項（2.9：沒存到的提示、已儲存與錯誤的 `role`、成功後清草稿、送出中停用）、原第 84 項（3.3 上：勾選框受控、送出中 `disabled`、`baseRev` 用 settings 的 rev）、原第 85 項（3.3 下：匯出狀態行、匯出中停用、移除確認區；匯出還沒有 e2e）。2026-12-24 另有一張單（D7 拆面板）跟這一項有關，做完要再核對。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: 「管理 session」頁的「推測」標示與空狀態提示沒有渲染層的測試，示範模式也產生不了推測狀態
  evidence: Story 2.3 審查 VG1。`test/panels/session-rows.test.ts` 只驗證 `row.inferred` 與字串常數，`src/panels/App.tsx` 在 Node 環境的測試中從未執行。端到端測試（Playwright，已記在上面）要包含：以帶推測狀態的 session 確認「推測」標示有出現、精確狀態沒有，以及空清單時的提示。
  status: 仍然有效（2026-12-24 核對，原第 54 項）。e2e 沒有進「管理 session」頁（搜尋 `panelPageHash('sessions')`、「推測」無命中）。跟原第 18 項是同一類缺口。
- source_spec: `_bmad-output/implementation-artifacts/spec-session-bulk-lock.md`
  summary: 「管理 session」頁的工具列（全部釋放與確認、全部顯示、鎖定展示開關）、每列的鎖定勾選框，以及鎖定展示開著時釋放鈕停用，這些 `App.tsx` 接線沒有任何測試；補一個在頁面上實際按這些控制項、再用 StageView 斷言結果的 e2e
  evidence: 2026-11-27 插單審查 VG-1／B10。repo 沒有 React 渲染測試（vitest 只跑 node 環境），現有 e2e 只直接呼叫 `awp.pool.setReleased`；把開關誤接成送出目前值、或釋放鈕停用條件改回舊的，所有測試仍會通過。使用者 2026-11-26 實機預覽時手動確認過。
  status: 仍然有效（2026-12-24 核對，原第 116 項）。e2e 沒有進「管理 session」頁（同上一項，原第 54 項）。原第 117 項是這一項的做法筆記，原文在 `deferred-work-done.md`，要做時先讀：面板操作用 `locator.dispatchEvent('click')`、換頁用 `location.hash = panelPageHash('sessions')`、用 `sessionRows(view)` 算出第幾列再定位。
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-character-edit-fixed-params.md`
  summary: settings.json 沒有向前相容：舊版 build 讀到新版加的 `fixedOverrides` 欄位（5.1 的 `scale`、`badges`），會把整個 `fixedOverrides` 當壞欄位退回預設（另存 `.broken-` 備份），連「加入池子」也一起不見
  evidence: 5.1 審查 E6。舊版的 `fixedOverrideSchema` 是 strictObject；升 `schemaVersion` 只會讓舊版把整個檔當壞檔。兩線並行時最容易遇到：A 線 worktree 的 build 還沒合併 5.1，用同一個 userData 啟動就會觸發。可選做法：載入時對 keyed 設定逐項驗證、只丟壞掉的項目，或保留不認得的欄位原樣寫回。
  status: 仍然有效（2026-12-24 核對，原第 119 項）。`src/shared/settings.ts:94` 的 `fixedOverrideSchema` 仍是 `strictObject`；`src/main/settings/store.ts:11-14` 仍是不認得的欄位丟掉、原檔另存 `.broken-`。

## 建置、CI、測試工具、文件

- source_spec: `_bmad-output/implementation-artifacts/spec-epic-4-5-retro-closeout.md`
  summary: `npm run e2e`、`npm run preview` 建置途中按 Ctrl+C，系統暫存資料夾會留下 `awp-e2e-package-*`
  evidence: 2026-12-22 收尾審查 B5（low，讀程式推論，沒有重現）。`scripts/e2e-build.mjs` 沒有處理訊號，中斷時不會執行刪除。可以照 `scripts/preview.mjs` 的 `removeLeftovers` 做。
  status: 仍然有效（2026-12-24 核對，原第 1 項）。`scripts/e2e-build.mjs:36` 建暫存資料夾，整個檔沒有訊號處理（沒有 `process.on`）；`scripts/preview.mjs:97,155-157` 有，可以照做。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: main、preload、renderer 共用一份 tsconfig，型別檢查擋不住跨 process 誤用（B10a）（部分解決）
  evidence: Story 1.3 建 preload API 時決定是否拆分各 process 的 tsconfig。Epic 1 回顧確認：renderer 已拆到 `tsconfig.web.json`（含 DOM）；main 與 preload 仍共用 `tsconfig.node.json`。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 5 項）。renderer 已拆出去（`tsconfig.web.json:8-13`）；main 與 preload 仍是同一份（`tsconfig.node.json:8-9`）。跟下一項（原第 12 項）是同一件事。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: preload 以不含 DOM 的 lib 做型別檢查（B18a）
  evidence: preload 開始使用 DOM API 時，為 preload 開獨立 tsconfig（DOM＋Electron 型別）。
  status: 仍然有效，條件還沒發生（2026-12-24 核對，原第 12 項）。`tsconfig.node.json:4,9`；`src/preload/` 還沒有用到 DOM API（搜尋 `document.`、`window.`、`addEventListener` 只命中註解）。跟上一項（原第 5 項）是同一件事。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: package.json 宣告 MIT 但 repo 沒有 LICENSE 檔（B17c）
  evidence: LICENSE 需要著作權人名稱，由使用者決定後新增。
  status: 仍然有效（2026-12-24 核對，原第 8 項）。根目錄沒有 `LICENSE`；`package.json:8` 是 MIT。2026-12-24 另有一張單（LICENSE 與發行設定）正在做。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: preload bundle 名稱與 main 的期待沒有 CI 一致性檢查，CI 也沒有 build 步驟（VG3、B14）
  evidence: Story 1.5 新增 overlay 視窗時集中 bundle 名稱；Story 2.3 建 Playwright `_electron` 端到端測試時在 CI 一併建置並檢查 preload 產物只 require `electron`。Story 1.5 已加 `PRELOAD_BUNDLES` 與 `forge.config.mts` 的一致性測試；CI 建置與端到端仍在 Story 2.3。
  status: 仍然有效，部分解決（2026-12-24 核對，原第 9 項）。名稱一致已有測試：`test/main/windows-panel-window.test.ts:630`。CI 已有建置：`.github/workflows/ci.yml` 的 e2e job 跑 `npm run e2e`，`scripts/e2e-build.mjs:25-34` 檢查產物都在。還缺「preload 產物只 require `electron`」的檢查（`test/`、`scripts/` 搜尋不到）；原第 47 項（已解決）留下的同一件事也算在這一項。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-5-sandbox-security.md`
  summary: 開發時 dev server（含 HMR）只放行 overlay、panels 頂層框架的規則，沒有任何自動測試在真 Electron 裡跑過；要的話在 e2e 加一個啟動 Forge Vite dev server 的模式，斷言 renderer 正常載入、HMR 連得上、沒有 `request blocked`
  evidence: Story 3.5 下半段審查 VG2（medium）。目前只有單元測試的手寫 details 與一次手動 `npm start`；壞了會在下次 `npm start` 立刻看到 renderer 載不出來，並有 `request blocked` 的 log。
  status: 仍然有效（2026-12-24 核對，原第 90 項）。e2e 只跑正式建置（`scripts/e2e-build.mjs:5-9`），dev server 的放行規則沒有被跑到。
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-character-edit-fixed-params.md`
  summary: `display-options.test.ts`、`pack-list.test.ts`、`timing-fields.test.ts` 各有一份 `manualPatch`，改用 5.1 新增的 `test/helpers/manual-patch.ts`
  evidence: 5.1 審查 B11。`pack-list.test.ts` A 線 4.1 也在改，兩線都合併後再統一，避免合併衝突。
  status: 仍然有效（2026-12-24 核對，原第 120 項）。三份還在：`test/panels/display-options.test.ts:176`、`test/panels/timing-fields.test.ts:334`、`test/panels/pack-list.test.ts:134`；共用的在 `test/helpers/manual-patch.ts:20`。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-b7-adapter-cleanup.md`
  summary: Epic 2 回顧 AV3 剩下的小重複還沒整理：`same()` 一類的比較、`compareKeys`、`failedFields`、面板三個「送出中」狀態機、認示範 session 的兩種寫法
  evidence: B7 只整理轉接器、各 store 的讀檔與延遲寫入，以及 detection 測試的 `fakeSettings`。剩下的分散在 `src/main/windows/`、`src/main/packs/`、`src/panels/`，B7 進行時 A 線正在改其中幾個資料夾（low）。之後動到該檔時順手抽出即可，不必另開一段。
  status: 仍然有效（2026-12-24 核對，原第 129 項）。`compareKeys` 三份（`src/main/settings/characters.ts:172`、`src/main/settings/store.ts:141`、`src/main/pool/store.ts:248`）；`failedFields` 三份（`src/main/packs/store.ts:234`、`src/main/pool/store.ts:357`、`src/main/detection/sessions.ts:158`）；`same` 兩份（`src/main/windows/stage-sources.ts:53`、`src/main/detection/detection.ts:132`）；面板「送出中」分散在 `src/panels/` 六個檔；認示範 session 有兩種寫法（`src/main/pool/assign.ts:139-140`、`src/main/detection/detection.ts:529`）。2026-12-24 另有一張單（D7 拆面板）跟面板「送出中」那部分有關。

## 新項目（還沒歸類；新的加在這一段後面，也就是檔尾）

這一段開頭的 3 項是原第 138～140 項：2026-12-24 新增，仍然有效，屬於〈偵測〉。這次整理沒有另外對程式核對，也沒有加 `status`，因為檔尾這幾行要保持原樣，其他分支在檔尾加的項目才能乾淨合併。

- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: Claude Code 的狀態檔若改了檔名規則或不再寫，桌寵啟動時對話不會出現，轉接器健康仍是「正常」
  evidence: 2.4 後半審查 A2（medium，已重現）。資料夾讀得到但沒有符合 `<pid>.json` 的檔，和「真的沒有程式在跑」分不出來。可能的做法：有對話正在寫新的一輪、卻一直對不到狀態檔時標 `degraded`；要先確認不寫狀態檔的正常用法有哪些。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: 等批准期間主對話先寫了一輪結束（例如背景 subagent 在等批准）時，那次等待不再顯示「要你批准」
  evidence: 2.4 後半審查 A4(b)／B M3(B)（medium，未驗證 Claude Code 會不會這樣寫）。計畫規定同一個 `statusUpdatedAt` 的等待被一輪結束關掉後不重開；要有真實樣本才改。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: 同一個等待超過 `sessionExpireMs`（預設 2 小時）後，session 逾時離場；等待中若又有新紀錄，回來時顯示「等你回覆」而不是「要你決定」
  evidence: 2.4 後半審查 A5（medium，已重現）。逾時離場是既有規則；合併層不知道 session 已逾時，以為請求還開著。逾時後憑空出現沒名字的 session 已修。
- source_spec: `workflow-records/2026-12-24-nfr1-latency/spec-v1.md`
  summary: Claude Code 的狀態檔同一輪連兩次讀到寫到一半的內容時，狀態改變要 2 秒整才反映，剛好等於 NFR1 的 2 秒，沒有餘裕
  evidence: Epic 2 回顧 B10 的量測（low，窗口是微秒級）。讀到壞內容時沿用上一次的內容一輪（`src/main/detection/adapters/claude-code/status-files.ts:16-20`），下一輪才讀到新的，中間隔 `STATUS_FILE_POLL_MS`。`test/main/nfr1-latency.test.ts` 的「a status file unreadable at one read」釘住 1999 毫秒還沒、2000 毫秒整才出現。要縮短的話：讀到壞內容後不等下一輪，隔較短時間再讀一次；改了要一起改那個測試的預期。
- source_spec: `workflow-records/2026-12-24-nfr1-latency/spec-v1.md`
  summary: NFR1 的量測只有 Claude Code（transcript、狀態檔）、Gemini CLI、Cursor；Codex CLI 的轉接器（Story 2.5）合併後，把這個來源加進假紀錄與量測
  evidence: Epic 2 回顧 B10 規格的「這次不做」。做法：`test/helpers/synthetic-sessions.ts` 加這個來源的紀錄格式，`test/helpers/nfr1-latency.ts` 的 `MEASURED_SOURCES` 加一個，`test/main/nfr1-latency.test.ts` 的來源清單與 `test/e2e/nfr1-latency.spec.ts` 各加一組。Copilot CLI 已取消，不用加。
- source_spec: `workflow-records/2026-12-24-split-wander/spec-v1.md`
  summary: 遊走還有 5 處邏輯沒有測試釘住：到停留點的容許距離、清掉放下後的等待、留在原地時範圍改變不重選點、留在原地的角色上台不排停頓、工作區在畫布下方時的遊走範圍
  evidence: D8（拆 `wander.ts`）審查 A 的後續項目（low）。五處都跟拆檔前相同，各改壞一處，`test/overlay` 仍全過：`src/overlay/world/walker.ts:162`、`src/overlay/world/wander.ts:369`、`:387`、`:287`、`src/overlay/world/area.ts:39`。留給下一張動到遊走（`src/overlay/world/` 的 `wander.ts`、`walker.ts`、`area.ts`）的單，動到哪一處就補哪一處的測試。
- source_spec: `workflow-records/2026-12-24-split-wander/spec-v1.md`
  summary: `test/overlay/wander-stage.test.ts` 的開火、指向互動兩個測試只釘住用哪個時間取位置，沒釘住取幾次；多取或少取一次不會有測試失敗
  evidence: D8 審查 B-3（low，既有測試）。兩處用 `new Set(t.positionsAt)` 比對（`test/overlay/wander-stage.test.ts:630`、`:1193`）；顯示幀與 tick 的測試有釘次數。留給下一張動到 `src/overlay/world/wander-stage.ts` 開火或指向互動的單，改成比對次數。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 已處理：〈面板與設定〉的原第 18 項（面板的 React 元件沒有元件層級的自動測試），連同併進去的原第 69、70、84、85 項。還沒涵蓋的畫面另記在這一批的最後一項
  evidence: 回顧待辦 D7（2026-12-24）。加了 happy-dom，只有 `test/panels/render/` 的測試檔用。`frame.test.tsx`：錯誤訊息、訂閱的掛載與卸載、`aria-current`；`pages.test.tsx`：四頁在各種 StageView 下畫出來的樣子，16 份基準；`stage-settings.test.tsx`、`sessions.test.tsx`、`packs.test.tsx`、`character-edit.test.tsx`：各頁的接線。把 13 個畫面檔的 44 個事件處理逐一換成空的，每一個都有測試變紅（`workflow-records/2026-12-24-split-panels/report-v1.md`）。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 部分處理：〈面板與設定〉的原第 54 項（「管理 session」頁的「推測」標示與空狀態提示沒有渲染層的測試）。渲染層的測試已補；該項另外提到的 e2e、示範模式產生不了推測狀態，這兩點沒做
  evidence: 回顧待辦 D7。`test/panels/render/pages.test.tsx` 的基準裡，帶推測狀態的列有 `inferred-mark`「推測」、精確狀態的列沒有，空清單有 `sessions-empty` 的提示。e2e 仍然沒有進「管理 session」頁。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 部分處理：〈面板與設定〉的原第 116 項（「管理 session」頁的工具列、每列的鎖定勾選框、鎖定展示開著時釋放鈕停用，這些接線沒有任何測試）。接線已有渲染測試；該項要求的 e2e 沒做
  evidence: 回顧待辦 D7。`test/panels/render/sessions.test.tsx`：M2（每列的鎖定勾選框送 `setLocked(key, true)`）、M3（全部釋放先問，取消不送，確認才送）、M4（全部顯示；鎖定展示開關送 `setLockOn(true)`，誤接成送出目前值會變紅）。鎖定展示開著時釋放鈕停用，在 `pages.test.tsx` 的基準裡。做 e2e 時原第 117 項的做法筆記仍然適用。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 部分處理：〈建置、CI、測試工具、文件〉的原第 129 項裡「面板三個『送出中』狀態機」這一點。同一項的 `same()`、`compareKeys`、`failedFields`、認示範 session 的兩種寫法沒動
  evidence: 回顧待辦 D7。面板裡 8 份「一次只送一個請求」的寫法改用 `src/panels/one-at-a-time.ts`：`display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`（兩份）、`session-rows.ts`、`character/save.ts`、`character/preview.ts`。測試在 `test/panels/one-at-a-time.test.ts`。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: `test/panels/character-edit.test.ts`（2,183 行）還沒跟著程式拆開；拆完之後，只剩轉出口的 `src/panels/character-edit.ts` 與相依規則 `src-not-to-character-edit-barrel` 可以一起拿掉
  evidence: 回顧待辦 D7（low）。`character-edit.ts` 的內容搬到 `src/panels/character/` 的 9 個檔；為了不改既有測試，原檔留下來轉出原本的 91 個名稱，現在只有這個測試檔與 `test/e2e/character-edit.spec.ts` 從它 import。拆測試檔時照 `character/` 的檔名分，import 改指向各檔。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 面板渲染測試已知還沒涵蓋的接線（改壞了測試不會紅；列的是查到的，不保證是全部）：角色編輯儲存被拒與「沒存到」的提示、改欄位或放棄修改後收起上次的結果；角色包清單的兩個錯誤區與「沒存到」提示、匯入送出中的停用；「管理 session」的鎖定展示開關、確認區兩顆鈕、每列鎖定勾選框在送出中的停用，以及鎖定展示開關跟著 StageView；版本請求 reject、訂閱 StageView 丟例外、過期的草稿丟掉；各頁「沒有 preload 就停用控制項」的分支；`StrictMode` 下 effect 跑兩次
  evidence: 回顧待辦 D7 的審查（2026-12-29，low）。在 repo 外的副本把這些接線逐一改壞，`test/panels/render` 仍然全過，清單在 `workflow-records/2026-12-24-split-panels/report-v1.md` 的「還抓不到的改動」。位置：`src/panels/character/CharacterEditForm.tsx` 的結果區與 `forgetOutcome`；`PackList.tsx` 檔尾的三個訊息區；`PackImport.tsx` 傳給 `packImportControls` 的 `state.sending`；`SessionToolbarField.tsx` 與 `Sessions.tsx` 的 `disabled`、開關的 `checked`；`panel-status.tsx` 的兩處例外處理；`App.tsx` 的 `dropDraft`。邏輯層另有兩行沒有測試釘住：`character/preview.ts` 預覽請求 reject 時的通用錯誤文字（其餘 7 個送出點都有這條測試）、`session-rows.ts` 送出中把 `sending` 存回狀態。「沒有 preload」的分支從 `App` 走不到：沒有 preload 就沒有 StageView，頁面只顯示「讀取中…」。原第 70、85 項裡計時區的「沒存到」與「匯出中…」已在審查後補上（`stage-settings.test.tsx` 的 S5、`packs.test.tsx` 的 P5）。
- source_spec: `workflow-records/2026-12-24-split-panels/spec-v1.md`
  summary: 回顧 D7（拆面板）交付時沒有在本機跑 e2e，也沒有實際開 app 看過面板。之後要補兩件事：在 macOS 跑一次 `npm run e2e`（接上 `main` 之後是 62 個）；開 app 把面板四頁各操作一次，並在角色編輯改一個欄位、不存就換頁，確認會跳出離開詢問。留給下一次動到面板的工作，或下一次在本機跑 e2e 時一起補
  evidence: 2026-12-30 使用者決定所有線都先不跑本機 e2e、也不試跑（主對話轉達）。這次交付的依據是拆之前錄的畫面基準（HTML 與拆之後逐字相同）、面板渲染測試 48 條、全套 vitest，以及 push 之後 Windows CI 的 e2e；macOS 上的 e2e 與人看都沒有做。報告 `workflow-records/2026-12-24-split-panels/report-v1.md` 的簽收表照實寫「本機 e2e 沒有跑」「沒有實際看過」
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: 已處理：「package.json 宣告 MIT 但 repo 沒有 LICENSE 檔（B17c）」（〈建置、CI、測試工具、文件〉的原第 8 項）
  evidence: 2026-12-30。根目錄加了 `LICENSE`（MIT，著作權人「AI Watchdog Pet contributors」）；`test/tooling/release-config.test.ts` 釘住它跟 `package.json` 的 `license`、`author` 一致。下次整理時把原項目搬到 `deferred-work-done.md`。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: 「LICENSE 與發行設定」這張單沒有實際打包，也沒有看過成品（2026-12-30 決定所有線都先不試跑）；發第一版之前要補驗
  evidence: 要補的五件事：(1) 在 Apple Silicon 的 Mac 跑 `npm run make`，確認做得出 zip、`codesign --verify --deep --strict` 通過、zip 裡的 app 有 `LICENSE`、`THIRD-PARTY-NOTICES.txt`、`LICENSES.chromium.html`；(2) 打包出來的 app 開得起來，面板的狀態列顯示「版本 0.1.0」；(3) 在 GitHub 手動執行 Release workflow，兩個平台都建置成功；(4) 第一次推標籤後出現草稿、兩個安裝檔都在、沒有自動公開（放進草稿那一步查 Release 的指令只用假的 `gh` 驗過）；(5) 下載 zip 後第一次打開的畫面，跟 README「下載與安裝」寫的放行步驟對得上。已經驗過的：補簽用的函式拿真的 `codesign` 在兩個真 app 的複本上跑過，簽章從無效變有效。五件都做完後，刪掉 `docs/release.md` 開頭「還沒有在 GitHub 上實際跑過」那一段。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: Windows 的安裝檔（`Setup.exe`）沒有在實機上安裝過
  evidence: 要看的：安裝與解除安裝、SmartScreen 的提示跟 README 寫的一不一樣、發行者是不是「AI Watchdog Pet contributors」、三個授權檔在不在 `app-<版本>\resources\`（README 與 `docs/release.md` 寫的這個位置是依安裝檔的設定推算的）。CI 的 e2e 在 Windows 上只打包，不做安裝檔；安裝檔只有 `.github/workflows/release.yml` 會做。第一次在 Windows 做安裝檔時另外留意：本機 npm 11.16 安裝時警告 `electron-winstaller` 的安裝腳本（替這台機器挑 7-Zip 執行檔）還沒列進 `allowScripts`；目前照樣會執行，哪天 npm 預設不執行沒列進去的安裝腳本，安裝檔可能做不出來。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: app 的圖示還是 Electron 預設的（Dock、Finder、Windows 的捷徑與安裝檔）
  evidence: `forge.config.mts` 的 `packagerConfig` 沒有設 `icon`。這張單決定不做，要先有圖。選單列的圖示是另一項（〈視窗、選單列〉的原第 22 項）。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: 只發 macOS arm64 的 zip 與 Windows x64 的安裝檔；沒有 Intel Mac、Windows arm64 原生版、Linux 的安裝檔，macOS 通用版（universal）也還不能做
  evidence: 這張單的決定（先做自己在用的兩個平台）。要加平台時改 `.github/workflows/release.yml` 的建置工作與 README 的下載表。做通用版要另外處理簽章：`scripts/package-hooks.mjs` 的補簽只認 arm64 的輸出資料夾，通用版不會補簽；做法是改用打包工具每個目標做完時的 `afterComplete` 掛鉤。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: 發行 workflow 不檢查標籤所在的 commit 在不在 `main` 上、CI 有沒有通過
  evidence: 審查 B-2（medium，已處理一部分）。`.github/workflows/release.yml` 在打包前只跑 `npm run notices:check`；CI（`ci.yml`）只在 `main` 與 PR 跑，標籤打在別的 commit 上時，型別檢查、lint、測試都沒跑過就會做出安裝檔。成品只進草稿，要人按 Publish 才公開。`docs/release.md` 的步驟是先等 CI 通過才打標籤，目前靠人照做。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: `src/` 若匯入只列在 `devDependencies` 的套件，它會被打包進 app，`THIRD-PARTY-NOTICES.txt` 卻不會列它
  evidence: 審查 A-6（low，目前沒有這種匯入）。`scripts/gen-notices.mjs` 的 `shippedPackages` 只收 `package-lock.json` 裡沒標 `dev` 的套件，前提是 Vite 打包進去的都在 `dependencies`。做法：在 `.dependency-cruiser.cjs` 加一條規則，不准 `src/` 匯入 `devDependencies` 的套件（只當型別用的例外）。
- source_spec: `workflow-records/2026-12-24-license-release/spec-v2.md`
  summary: `release.yml` 的 `actions/upload-artifact`、`actions/download-artifact` 是 v4，`ci.yml` 也是；之後兩個檔一起升級
  evidence: 這張單照 `ci.yml` 現有的版本寫：`ci.yml` 的 e2e 工作每次都跑 `upload-artifact@v4`，CI 是綠的。2026-12-24 查到的最新版是 upload v7、download v8，沒有看到 v4 的停用日期。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: 部分處理：〈偵測〉的原第 58 項（Story 2.5 Codex CLI 轉接器，等樣本後實作）。轉接器已實作並接進主程式；但到交付時都沒有真實的 Codex 紀錄，樣本是照 0.180.0 原始碼手寫的合成紀錄，驗收條件第 3 條（樣本為去識別化的真實紀錄）沒有達成，Story 2.5 停在 `review`。還要做的事是接下來兩項
  evidence: 2026-12-31 交付。程式在 `src/main/detection/adapters/codex/`（五個檔）與 `src/main/main.ts` 的轉接器陣列；測試是 `test/main/detection-codex*.test.ts` 六個檔。原項目提到的舊草稿 `spec-2-5-codex-cli-adapter.md` 依據的是較舊的格式，已不適用；新的規格與對照表在這張單的 `spec-v1.md`。「抽共用讀檔模組」早已由 Story 2.6 做完，這張單直接用 `src/main/detection/adapters/jsonl/`。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 轉接器還沒有用真實紀錄核對過。拿到真實的 rollout 之後要做三件事：核對「紀錄怎麼變成狀態」的對照表（工具名稱、等批准時實際寫了什麼、被拒絕或 Esc 中斷時的結尾、子代理的第一行、一輪失敗時 `task_complete` 帶不帶 `error`）；用 `scripts/deidentify-codex.mjs` 把 `test/fixtures/codex/` 的合成樣本換成去識別化的真實紀錄，並更新 `test/main/detection-codex-fixtures.test.ts` 裡寫死的期待值；腳本的三份清單 `CODEX_TOOLS`、`CODEX_NAMESPACES`、`CODEX_CODES`（保留哪些工具名稱與代碼值）對過真實紀錄，清單裡沒有的值會被丟掉或換成固定值。做完 Story 2.5 才能標 done
  evidence: 使用者 2026-12-24 裝了 Codex CLI 0.180.0，但停在登入畫面，`~/.codex/sessions/` 從未產生（2026-12-24 核對三次、2026-12-30 一次）。取樣步驟在 `spec-v1.md` 的「樣本清單」（精簡版 4 步：一般的一輪、等批准 15 秒再同意、`/rename`、`/quit`）；換樣本的指令在 `test/fixtures/codex/README.md`。讀法是寬鬆的（不認得的行只算活動），格式有出入時多半是少顯示一種狀態，不會讓轉接器壞掉。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Story 2.5（Codex CLI 轉接器）交付時沒有在本機跑 e2e，也沒有實際開 app 看過。之後要補兩件事：在 macOS 跑一次 `npm run e2e`；用已登入的 Codex 開 app 看三項：送一句話後「管理 session」多一列 Codex CLI 的 session，狀態依序是思考中或工作中、做完了、等你回覆，健康列的「Codex CLI」是正常；`/rename` 之後約 2 秒內那一列的名稱跟著變；等批准時放著 10 秒會顯示「要你批准」並標「推測」，同意後回到工作中或思考中
  evidence: 2026-12-30 使用者決定所有線都先不跑本機 e2e、也不試跑（主對話轉達）。這次交付的依據是自動測試（含真的檔案監看器跑在合成樣本上）與 push 之後 Windows CI 的 e2e；測試計畫的 T23～T26 沒有執行，報告 `workflow-records/2026-12-24-codex-adapter/report-v1.md` 照實寫「本機 e2e 沒有跑」「沒有實際看過」。看成品要有已登入的 Codex；沒有的話只看得到健康列「Codex CLI：找不到」。可以跟上一項（取真實樣本）一起做。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 自動產生的對話標題不會顯示：0.180.0 起標題的正本在 `~/.codex/` 的 SQLite，只有使用者明確改名（`/rename`）才會寫進 `session_index.jsonl`。沒改過名的對話顯示工作資料夾名稱
  evidence: Story 2.5 的「這次不做」：不讀 SQLite（那個檔 Codex 自己在寫，而且要多帶一個讀 SQLite 的套件）。依據是 0.180.0 的原始碼，沒有真實紀錄核對過；要做之前先用真實紀錄確認自動標題到底有沒有寫進索引。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 的壓縮紀錄 `rollout-*.jsonl.zst`（7 天沒動的紀錄可能被壓縮）與 `~/.codex/archived_sessions/` 不讀。被壓縮的對話要等 Codex 把它解回 `.jsonl` 再寫入，才會出現
  evidence: Story 2.5 的「這次不做」。`src/main/detection/adapters/codex/paths.ts` 的 `isRollout` 只認 `.jsonl` 結尾；`archived_sessions/` 不在監看的根目錄 `~/.codex/sessions` 底下。實際影響小：超過 2 小時沒動的紀錄本來就不會出現。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: 不支援 `CODEX_HOME`：固定讀 `~/.codex`。把 Codex 的資料夾設到別處的使用者，健康列會是「Codex CLI：找不到」
  evidence: Story 2.5 的「這次不做」（沿用 2026-11-11 的決定）。`src/main/main.ts` 的 `createCodexAdapter` 寫死家目錄底下的 `.codex`；其他來源也都固定讀家目錄底下的預設位置。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 的 rollout 第一行（`session_meta`，內含整份系統提示）超過 1 MiB 時，這個檔不會被跟，它的 session 不出現，只寫一次警告
  evidence: Story 2.5 計畫已接受。上限是共用的 `FIRST_LINE_MAX_BYTES`（`src/shared/constants.ts`），讀第一行在 `src/main/detection/adapters/jsonl/reader.ts`。一般的第一行是幾十 KB；真的遇到再放寬上限，或改成只取需要的欄位。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 轉接器：系統時間往回調超過 60 秒時，可能在 session 離場後補送名稱而把它重新建出來（多顯示一列，留到下一次逾時）
  evidence: Story 2.5 實作與審查時確認（`workflow-records/2026-12-24-codex-adapter/report-v1.md` 的「已知的限制」與審查 B 低-1）。轉接器合約只給牆上時鐘（`src/main/detection/adapters/codex/names.ts`），判斷器用單調時鐘。low：不會顯示錯的狀態。做法之一是名稱合併發現時間變小時，把記下的時間一起往回調。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 轉接器：app 啟動（或 sessions 資料夾消失再回來）重播時，比根對話的檔更早停筆的子代理會先被讀到而略過；它如果正停在等批准，「要你批准（推測）」不會出現，要等它再寫一筆。修法是把被擋下、還開著的工具呼叫暫存起來，根對話讀到之後補送
  evidence: Story 2.5 審查 A 中-2、B 中-1（2026-12-31），兩位審查者都用假時鐘重現。位置是 `src/main/detection/adapters/codex/codex.ts` 的 `translate` 包裝（根對話開始前，子代理的事件不送）。即時讀取不受影響。這次沒修是因為要動重播的順序，不是小修；檔頭註解已列為已知限制，規格 `spec-v1.md` 的「審查後的更正」有說明。「子代理等批准時根對話還會繼續寫」是推論，先用真實紀錄確認。
- source_spec: `workflow-records/2026-12-24-codex-adapter/spec-v1.md`
  summary: Codex CLI 轉接器：Codex 程序在工具呼叫中途被關掉（關終端機、當掉）之後再 resume，舊的工具呼叫沒有結束紀錄，新一輪整輪都顯示「要你批准（推測）」，到這一輪結束才恢復。修法候選：轉接器在新一輪開始（`task_started`）時先替還開著的呼叫送結束；或共用狀態機的 `turn.start` 一律關掉還開著的工具（會影響所有來源，要另外評估）
  evidence: Story 2.5 審查 A 中-1（2026-12-31），用假時鐘重現。`src/main/detection/reducer.ts` 的 `turn.start` 不清 `openTools`；`src/main/detection/adapters/codex/translate.ts` 的主對話不記還開著的呼叫。這次沒修是因為規格的對照表沒有這一條，而且「被強制關掉時不寫 `turn_aborted`」是推論；先用真實紀錄確認再決定改哪一層。〈偵測〉裡 Story 2.2 推測部分審查 E2 的那一項（上一輪的 `turn.end` 漏寫、工具還開著時收到新的 `turn.start`）是同一件事在共用狀態機那一層的紀錄，這一項是 Codex CLI 會碰到它的具體情況。
