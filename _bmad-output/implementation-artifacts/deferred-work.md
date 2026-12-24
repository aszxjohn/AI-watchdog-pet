- source_spec: `_bmad-output/implementation-artifacts/spec-epic-4-5-retro-closeout.md`
  summary: `npm run e2e`、`npm run preview` 建置途中按 Ctrl+C，系統暫存資料夾會留下 `awp-e2e-package-*`
  evidence: 2026-12-22 收尾審查 B5（low，讀程式推論，沒有重現）。`scripts/e2e-build.mjs` 沒有處理訊號，中斷時不會執行刪除。可以照 `scripts/preview.mjs` 的 `removeLeftovers` 做。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: preload 檔名寫錯時沒有任何驗證會發現（VG2、E4）（已解決）
  evidence: preload 目前為空；Story 1.3 讓 preload 暴露 API 時，加上對 API 存在的斷言。Epic 1 回顧確認：Story 1.5 的 `PRELOAD_BUNDLES` 與 `forge.config.mts` 一致性測試（`test/main/windows-main.test.ts`）已涵蓋。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: oxlint 不展開 glob，新增根目錄 .mts 不會被 lint（B7、E14）（已解決）
  evidence: Story 1.3 新增 vitest／dependency-cruiser 設定並建 CI 時，一併調整 lint 範圍的維護方式。Epic 1 回顧確認：`scripts/lint.mjs` 已由 Story 1.3 改成動態列出根目錄設定檔（第 5、26 行）。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: renderer 名稱仍是模板的 main_window（B8）（已解決）
  evidence: Story 1.5／1.6 建立 panels 與 overlay 兩個 renderer 時決定命名與 `*_VITE_*` 宣告。已由 Story 1.5 改名為 `panels`。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: main、preload、renderer 共用一份 tsconfig，型別檢查擋不住跨 process 誤用（B10a）（部分解決）
  evidence: Story 1.3 建 preload API 時決定是否拆分各 process 的 tsconfig。Epic 1 回顧確認：renderer 已拆到 `tsconfig.web.json`（含 DOM）；main 與 preload 仍共用 `tsconfig.node.json`。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: 模板 main.ts 尚未符合 AD-24／NFR10：file:// 載入、未明寫 sandbox 等設定、沒有 CSP、沒有單一實例鎖、沒擋 window.open 與外部導覽、Squirrel 事件與載入失敗沒處理（B13b～d、E1、E3、E5～E7）（已解決）
  evidence: 這些都在 Story 1.5（選單列／面板視窗）的驗收條件內，屆時改寫視窗建立流程。已由 Story 1.5 的 `src/main/windows` 處理：`app://` 載入、明寫 webPreferences、CSP、單一實例鎖、擋開新視窗與導覽、Squirrel 時直接結束、載入失敗時記錄並關閉面板。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: README 還寫 main 沒有程式碼，缺開發入口說明（B17a）（已解決，2026-12-23 Epic 4、5 收尾）
  evidence: 本 story 禁止覆蓋 README；另開文件更新：`nvm use`／`npm ci`／`npm start`、lint 範圍、`npm_config_cache` 繞道。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-1-forge-project-scaffold.md`
  summary: package.json 宣告 MIT 但 repo 沒有 LICENSE 檔（B17c）
  evidence: LICENSE 需要著作權人名稱，由使用者決定後新增。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: preload bundle 名稱與 main 的期待沒有 CI 一致性檢查，CI 也沒有 build 步驟（VG3、B14）
  evidence: Story 1.5 新增 overlay 視窗時集中 bundle 名稱；Story 2.3 建 Playwright `_electron` 端到端測試時在 CI 一併建置並檢查 preload 產物只 require `electron`。Story 1.5 已加 `PRELOAD_BUNDLES` 與 `forge.config.mts` 的一致性測試；CI 建置與端到端仍在 Story 2.3。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: IPC 只有 invoke，沒有 main→renderer 推送的契約與驗證（B6）（已解決）
  evidence: Story 1.4 建 StageView 推送時，以 `src/shared` 同一套 schema 加 main 端 send 與 preload 端 subscribe。已由 Story 1.4 的 `IpcPushContract`、`src/main/ipc/push.ts` 與 `src/preload/stage-view.ts` 完成。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: IPC 允許清單不分通道、dev server 來源只認 main_window 且暫放在 register.ts（B7）（已解決）
  evidence: Story 1.5／1.6 建立 overlay 視窗時，把來源判斷搬到 `main/windows`，並依視窗限制可呼叫的通道。Story 1.4 已先把來源判斷從 `register.ts` 抽到 `src/main/ipc/origin.ts`，invoke 與推送共用。Story 1.5 已把環境判斷與來源規則集中到 `src/main/windows/environment.ts`。Story 1.6 完成依視窗限制：`registerIpcHandler`／`pushToRenderer` 必填 `renderers`，`environment.ts` 的 `rendererOfUrl` 認 `app://panels`、`app://overlay` 與兩個 dev server，其他 renderer 一律 `sender-rejected`。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: preload 以不含 DOM 的 lib 做型別檢查（B18a）
  evidence: preload 開始使用 DOM API 時，為 preload 開獨立 tsconfig（DOM＋Electron 型別）。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: 打包版以 file:// 載入，IPC 一律被拒（E4）（已解決）
  evidence: Story 1.5 改用 `app://` 後恢復；在那之前打包版面板顯示錯誤是預期行為。Story 1.5 改用 `app://` 後，打包版實測 IPC 正常。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: 第一次 `npm start` 曾出現沒有 renderer 的情況，原因未查明
  evidence: 之後 3 次都正常；再發生時保留當下的主程式輸出再追查。Story 1.5 開發時另觀察到一次「第一次開的面板約 3.6 秒後自行關閉」，可能相關，見下方新條目。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-shared-contracts-ipc-ci.md`
  summary: CI 尚未實際執行（已解決）
  evidence: 2026-11-05 推送 c938ea4 後，CI 在 macOS 與 Windows 都通過。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-4-settings-stageview-run-log.md`
  summary: Squirrel 安裝／更新／解除安裝事件時，main 仍會初始化運行紀錄並載入設定（B8、E1）（已解決）
  evidence: `if (started) app.quit()` 不會中止模組往下執行，`initRunLog`、`loadSettings`（可能改名、複製或寫回 `settings.json`）都會跑；Story 1.5 處理 Squirrel 事件時，要讓這些初始化在 `started` 時一律跳過。Story 1.5 在 `started` 或拿不到單一實例鎖時直接結束，不初始化任何東西。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-tray-entry-panel-window.md`
  summary: 第一次開的面板曾在約 3.6 秒後走一般 `closed` 路徑自行關閉，原因未確認（未驗證，若屬實為 medium）
  evidence: 只在開發代理的一次 `npm start` 出現，之後沒有重現；再發生時保留運行紀錄的 `windows` 行與 DevTools 狀態，確認是誰觸發關閉。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-tray-entry-panel-window.md`
  summary: 面板的 React 元件（錯誤訊息、訂閱的掛載與卸載、`aria-current`）沒有元件層級的自動測試
  evidence: Vitest 目前是 node 環境，元件測試需要 jsdom 或 happy-dom 等新套件；Epic 2 面板有實際內容時決定是否引入。hash 切頁邏輯已抽成純函式並測試。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-transparent-canvas.md`
  summary: 畫布換到縮放比例不同的螢幕時，PixiJS 的 `resolution` 不會跟著變
  evidence: overlay 只在初始化時取 `devicePixelRatio`；目前畫布沒有內容，看不出差別。Story 3.x 開始畫角色時，依 StageView `canvas.scaleFactor` 調整 renderer 的 resolution。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-transparent-canvas.md`
  summary: Windows／Linux 的穿透、透明與跨 DPI 螢幕 `setBounds` 只有單元測試
  evidence: 開發代理只能在 macOS 實測；Windows 上 Electron 在不同 DPI 螢幕間 `setBounds` 有已知的大小偏差問題。需在 Windows 實機確認，Story 2.3 的端到端測試可補 `getBounds()` 檢查。
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-transparent-canvas.md`
  summary: 畫布沒有處理 GPU 行程當掉、WebGL context lost／restored、renderer 無回應（B6）
  evidence: 目前只處理 renderer 行程當掉；overlay 以 `autoStart: false` 只畫一次，context 恢復後也不會重畫。Story 3.x 有節拍與繪製時，一起設計這些情況的偵測、記錄與重建。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-acceptance.md`
  summary: 選單列的佔位圖示（空心圓圈）很難認出來，使用者驗收時在選單列找不到 app（A1）
  evidence: 2026-11-06 打包版實機驗收：圖示確實存在（副螢幕選單列 x=3186），但要由 Claude 指出位置才找得到。正式圖示設計前，至少換成較容易辨認的佔位圖，或在第一次啟動時提示 app 在選單列。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-acceptance.md`
  summary: 使用者以為關掉面板就是結束 app，目前沒有任何提示說明 app 會繼續留在選單列
  evidence: 2026-11-06 驗收時，使用者回報「結束了」，紀錄卻只有 `panel closed`。常駐是 FR7 的預期行為；可考慮在第一次關掉面板時提示一次，或在面板上標示「關閉後仍在選單列執行」。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: 開發模式放行 dev server 時只看目標 URL，不看發起者；違反 AD-24「沙盒 iframe 與 pack:// 在任何環境都沒有例外」（R4）
  evidence: `src/main/windows/environment.ts:158-182`。現在還沒有沙盒，所以沒有實際暴露。Story 3.5 的驗收條件必須加上：只放行 overlay 或 panels 頂層框架發出的 dev server 請求，`pack://` 發出的一律 cancel，並附測試。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: 一次 settings:patch 產生兩個 StageView 增量（先 settings、後 canvas），中間有不一致的狀態；settings → StageView → watchDisplays → canvas 這條鏈沒有整合測試（R10）（已解決）
  evidence: `src/main/stage-view/stage-view.ts:96-101`、`src/main/windows/stage-sources.ts:187`。Story 3.6 讓 overlay 同時讀 settings 與 canvas 之前，要先合併同一次變更的增量；整合測試可以提早到 Story 2.3。 已由 `spec-3-6-effective-params.md` 完成：StageView 新增 `batch`，`settings:patch` 在批次裡執行，並補上 settings → watchDisplays → canvas 的整合測試。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: Windows 關機或登出不觸發 will-quit，500 ms 內的設定變更會遺失，紀錄也沒有結束行（R11，重提 1.4 E3）
  evidence: `src/` 沒有 `session-end`。1.4 當時拒絕的理由「視窗由 1.5 重寫」已經不成立。在 Windows 實機驗證時，於畫布視窗掛 `session-end`，同步寫設定、停止畫布並記一行。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: before-quit 時 canvas.stop() 之後無法恢復；若結束被取消，桌寵會消失（R12）
  evidence: `src/main/main.ts:153-156`、`src/main/windows/canvas-window.ts:251-252`。目前沒有任何東西會取消結束。Epic 2 加入編輯頁時二選一：面板不得阻擋卸載，或畫布提供恢復的方法。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: StageView 的 canvas 區段發佈的是要求的位置，不是實際位置；偏差只記一行（R13）
  evidence: `src/shared/stage-view.ts:62-76`、`src/main/windows/canvas-window.ts:213-234`。Story 3.x 開始畫角色時，和 DPI、setBounds 偏差的延後項目一起處理：把實際 bounds 寫回，或在契約加上偏差欄位。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: 設定只存 Display.id，換接埠或接擴充座後 id 可能改變（R14）
  evidence: `src/shared/settings.ts:28-34`，平台行為沒有實測。Epic 5 舞台設定時決定要不要存輔助資訊（名稱、尺寸）；在那之前，規格寫明「id 改變時退回主螢幕，需要使用者重選」。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: settings.json 無法寫入時改選螢幕，畫面顯示成功，重啟後卻回到舊值（R15，重提 1.4 B4）
  evidence: `src/panels/display-options.ts:154-167`。Epic 2 處理面板錯誤提示時，patch 結果回報是否已保存，沒保存就提示使用者。
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-11-06.md`
  summary: windows 區段只要一筆不合 schema，StageView 就會一直推不出去（R16，重提 1.6 B2／E7／E8）
  evidence: `src/main/stage-view/stage-view.ts:76-94`。觸發條件（重複的螢幕 id）沒有實際證據；之後新增區段時，改成先驗證再前進 rev。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-1-retro-closeout.md`
  summary: 面板開著、Dock 圖示出現時，Dock 圖示右鍵選單的「隱藏」，以及別的 app 的「隱藏其他」，仍會把整個 app 連同畫布藏起來（R2 同類，收尾 story 只處理本 app 選單的 ⌘H）（已決定：實測後接受隱藏）
  evidence: 兩者都走 macOS 的整個 app 隱藏（NSApplication hide），所有視窗都會被藏；收尾 story 審查 E5／B8 指出，沒有實測。2026-11-18 Story 3.6（下之一）實測（`spec-3-6-stability.md`）：在 app 被隱藏後對畫布呼叫 `showInactive()` 或 `moveTop()`，都會把整個 app 叫回來，面板也一起出現；焦點沒被搶走。使用者選擇接受隱藏：畫布跟著 app 藏起來，從選單列打開面板後角色回來。沒試過的方向：由 main 先把面板收起（`orderOut`）再叫回畫布；要做時需要原生程式碼或確認 Electron 的 `hide()` 在 app 隱藏狀態下的行為。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-1-retro-closeout.md`
  summary: 「關閉面板」（⌘H）與 ⌘W 都走 win.close()，之後若有頁面擋下卸載（Epic 2 編輯頁），關閉可能被取消或丟掉未存內容
  evidence: `src/main/windows/panel-window.ts` 的 `close()`；目前沒有任何頁面會擋。與 R12 同一類，Epic 2 編輯頁一起決定「未存內容時關閉面板」的規則。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-detection-event-contract-reducer.md`
  summary: 把 `doneMs`（預設 5 秒）、`idleMs`（預設 5 分鐘）、`errorHoldMs`（預設 30 秒，使用者 2026-11-09 決定）加進 `src/shared/settings.ts` 的設定 schema，含合理範圍，並修正測試裡寫死的完整設定值；判斷器改由設定取值
  evidence: Story 2.1 規格約 2,700 token，使用者 2026-11-09 選擇拆開；判斷器已改成由呼叫端傳入計時值，不依賴設定。建議併入 Story 2.2，與 `approvalInferMs`、`discoveryWindowMs`、`sessionExpireMs`、`syncTimeoutMs` 一起加，那時計時器才真正開始運作。Story 2.1 驗收條件中「設定 schema 的預設值」這一段隨之移過去。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-detection-event-contract-reducer.md`
  summary: 已結束的 session 在判斷器裡仍評估為 `waiting`、`nextChangeAt` 照常回報時間，同一個 key 之後的事件（含 `session.start`）都被忽略；Story 2.2 的 `sessions` 要丟掉已結束的條件物件，讓重用同一原生 id 的 session 從頭建立，也不顯示、不替它排計時器
  evidence: Story 2.1 審查 B6／E3／E4（`src/main/detection/reducer.ts` 的 `reduceSession`、`evaluate`、`nextChangeAt`）。未驗證，若呼叫端保留已結束的條件物件則為 medium：恢復的 session 永遠停在 `waiting`→`idle`。要確認的是 2.2 的 `sessions` 怎麼處理 `ended: true`，以及各工具恢復對話時是否重用原生 id。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-detection-event-contract-reducer.md`
  summary: 推測的 `approval.request`／`question.request` 若在同 id 的 `tool.end` 之後才送到判斷器，或 id 不在進行中的 tool 裡，會開出只有 `turn.end`／`session.end` 才能關的未決項目
  evidence: Story 2.1 審查 B4／E6（`src/main/detection/reducer.ts` 的 `withRequest`）。未驗證，若成立為 medium：沒有 turn 標記的來源會一直顯示「要你批准」。要在 Story 2.2 確認推測模組只對還開著的 tool 發出推測，且推測與 `tool.end` 的處理順序不會競態；否則在判斷器忽略 id 不在 `openTools` 裡的推測 request。
- source_spec: none
  summary: Story 2.2 的推測部分：各來源的能力表、`main/detection/inference`、`approvalInferMs`（預設 10 秒）設定欄位，以及推測 request 晚於 `tool.end` 送到的競態（上面 Story 2.1 審查 B4／E6 那一項）
  evidence: 使用者 2026-11-09 選擇把 Story 2.2 拆成兩個：先做 session 生命週期、啟動補讀與計時設定，推測是獨立模組，接著另做；兩者都完成，Story 2.2 才算全部完成。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: 同一個 session 的補讀事件若晚於即時事件送到，較舊的 `turn.start`／`tool.start` 會清掉即時的 `done`／`error`，較舊的 `session.end` 會結束正在跑的 session，較舊的 `session.meta` 會蓋掉新名稱
  evidence: Story 2.2 審查 B1／E1／E2／E3（`src/main/detection/reducer.ts`、`src/main/detection/sessions.ts` 的 `apply`）。未驗證，若成立為 medium。Story 2.4 Claude Code 轉接器要合併狀態檔（即時）與 transcript（補讀），屆時二選一：約定每個來源先送完補讀再送即時事件，或由 `sessions` 忽略比該 session 最後一筆即時事件還舊的補讀。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: 同步是一次性的，`syncTimeoutMs` 從 `createSessions` 起算；補讀超過期限、轉接器重啟或較晚啟動時，同步後才到的補讀會逐筆發布，狀態會亂跳
  evidence: Story 2.2 審查 B2（`src/main/detection/sessions.ts` 的 `startedAt`、`syncDeadlinePassed`；`test/main/detection-sessions.test.ts` 有一個測試把逐筆發布定為預期）。未驗證，若成立為 medium。Story 2.3 接線時確認：`createSessions` 要在轉接器啟動前一刻建立，並決定轉接器重啟或同步後仍送補讀時要怎麼處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-session-lifecycle-replay.md`
  summary: macOS 睡眠期間 `performance.now()` 與 Node 計時器都不前進，闔上筆電一整晚後，`idle`、逾時、`done`、`error` 都會晚一整晚
  evidence: Story 2.2 審查 B4／E6。libuv 的 `uv_hrtime` 在 macOS 用 `mach_absolute_time`，睡眠時不增加。`sessions` 的 `now` 是注入的，所以 Story 2.3 接線時處理：`now` 用 `performance.now()` 加上睡眠偏移量，偏移量在 `powerMonitor` 的 resume 時以牆鐘差補上（`src/main/windows/power.ts` 已有 suspend／resume），然後呼叫 `retime()`；並在實機闔蓋確認。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 擋掉轉接器送來的 `via: inferred` 事件（推測只能由 `main/detection/inference` 產生），並讓判斷器忽略 id 不在進行中 tool 裡的推測 request
  evidence: Story 2.2 推測部分的規格約 2,500 token，使用者 2026-11-10 選擇拆開。這兩項是防護：推測放在 `sessions` 的重算裡、只對還開著的 tool 推測，所以 2.1 審查 B4／E6 的競態在推測模組這邊不會發生；剩下的風險只有轉接器自己送出 `via: inferred`。目前沒有任何轉接器，建議在 Story 2.3 接上第一個轉接器（`demo`）時一起做。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 上一輪的 `turn.end` 漏寫、工具還開著時收到新的 `turn.start`，舊工具會被推測，新的一輪顯示 `approval` 而不是 `thinking`
  evidence: Story 2.2 推測部分審查 E2。判斷器依 AD-21 只在 `turn.end` 清空工具。未驗證，若成立為 medium。在轉接器 story（2.4～2.7）以真實紀錄確認各來源會不會寫出沒有 `turn.end` 的下一個 `turn.start`；會的話，決定 `turn.start` 是否清掉上一輪的工具，或推測略過 `turn.start` 之前開始的工具。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 同步期限過後才補讀到的 `tool.start`，在它的 `tool.end` 補讀到之前就被推測，發布 `approval` 後又撤回
  evidence: Story 2.2 推測部分審查 E3。與 2.2 上半審查 B2（同步是一次性的）同源。未驗證，若成立為 medium。Story 2.3 接線時一起決定補讀超過期限時的處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 推測 `approval` 之後，同 id 的 exact `question.request` 才到，推測的 `approval` 優先序較高，仍顯示 `approval`（`inferred`）
  evidence: Story 2.2 推測部分審查 E4。要同時滿足 approval 為 `none`、question 為 `exact`、工具不在提問類清單、question 晚於門檻才寫入（例如 cursor 延遲寫入）。未驗證，若成立為 medium。Story 2.6／2.7 依真實紀錄補提問類清單並確認時機；若會發生，依 AD-22「同 id 的 exact 事件取代推測」，讓 exact 的另一種 request 關掉同 id 的推測。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 能力表沒有「本來就會跑很久的工具」排除清單；`claude-code` 退回推測時，subagent、WebFetch 等都會被推測成 `approval`
  evidence: Story 2.2 推測部分審查 B1。原型（shelved 的 SessionWatcher）有 `Agent`、`Task`、`WebSearch`、`WebFetch` 等慢工具清單。未驗證，若成立為 medium；只有 Story 2.4 讓 `claude-code` 在狀態檔失效時退回推測才會遇到，由 2.4 決定是否在能力表加排除清單。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-inference.md`
  summary: 能力表沒有表達「讀不到每個工具的結束」與「寫入延遲」；cursor 若只在 `turn.end` 關工具，幾乎每個超過 10 秒的 turn 都會被推測成 `approval`
  evidence: Story 2.2 推測部分審查 B4。AD-4 寫 cursor 沒有 tool_result、以 step 為單位延遲寫入。未驗證，若成立為 medium。Story 2.7 確認 cursor 轉接器能否發出每個工具的 `tool.end`；不能的話，能力表加欄位、或該來源改用較長的門檻或不推測。
- source_spec: none
  summary: Story 2.3 的端到端測試：Playwright `_electron` 以 `demo` 轉接器為事件來源，斷言所有 renderer 只發出 `app://`、`pack://`（與開發時的 Vite dev server）的請求〔NFR5〕，並在 CI 加入建置步驟、檢查 preload 產物只 require `electron`
  evidence: 使用者 2026-11-10 選擇把 Story 2.3 拆開，先做偵測接線、示範模式與「管理 session」面板頁。端到端測試是獨立的測試基礎設施（要裝 @playwright/test 1.64.1、改 CI），可以單獨交付；Story 2.3 的第三條驗收條件（沒有角色包時照常運作、端到端測試）留給這一項。
- source_spec: none
  summary: 第一次使用的引導（Epic 1 回顧 A9）：認得出的選單列圖示，以及「關掉面板後 app 仍在選單列執行」的提示
  evidence: 使用者 2026-11-10 選擇把 Story 2.3 拆開，先做偵測接線、示範模式與「管理 session」面板頁。引導與 session 面板互不依賴，可以單獨交付。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: 「同步是一次性的」與「同步期限過後才補讀到的事件會逐筆發布、推測後又撤回」兩項，從 Story 2.3 改到 Story 2.4 決定
  evidence: Story 2.2 審查 B2 與 2.2 推測部分審查 E3 原本排在 2.3 接線時確認。2.3 只有示範轉接器，它不補讀、啟動就送 `sync.ready`，所以遇不到；第一個會補讀的是 2.4 的 Claude Code 轉接器，要在那時決定轉接器重啟、補讀超過 `syncTimeoutMs` 時的處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: Epic 2 驗收前，在畫布上做一個「方塊角色空殼」代表示範 session，對它按右鍵跳出選單選 8 種狀態（呼叫示範轉接器的 `setState`），供驗收用；Epic 3 角色上畫布後，右鍵角色選單沿用同一個機制
  evidence: 使用者 2026-11-10 決定示範模式不輪播，改成「指定狀態」，最終的選擇方式是對畫布上的角色按右鍵。Story 2.3 時畫布上還沒有角色，所以 2.3 先做機制並暫時從系統匣選；要做方塊與右鍵，需要畫布繪製、滑鼠穿透切換與畫布到 main 的請求通道，範圍另計。FR21「示範模式輪播 8 狀態」與 Story 3.x「示範假 session 照池子分配」的寫法要隨之更新。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: 系統匣「示範模式」的勾選由 Electron 自己管，不跟偵測的實際狀態同步；方塊角色空殼的右鍵選單成為第二個入口後，兩邊會不一致
  evidence: Story 2.3 審查 B5。`src/main/windows/menu.ts` 的子選單一開始勾「關閉」，之後不再依偵測狀態重建。未驗證，若成立為 medium。做方塊角色空殼時一起處理：依 `detection.onChange` 更新勾選，或重建系統匣選單；右鍵選單要呼叫 `detection.setDemo`，不要直接呼叫轉接器的 `setState`。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-demo-square-shell.md`
  summary: Epic 3 真角色上畫布後，移除示範方塊空殼（`src/overlay/demo-square.ts`、`src/overlay/main.ts` 裡畫方塊的部分、`main.ts` 只認示範 session 的右鍵選單），保留 `src/overlay/pointer.ts` 與 `canvas:set-hover`、`canvas:context-menu` 兩個通道
  evidence: 方塊只供 Epic 2 驗收（使用者 2026-11-10 決定）。穿透切換與右鍵選單的機制照 AD-14 做，Epic 3 的角色 hitbox 直接交給 `pointer.ts`；右鍵選單改成 AD-14 的角色選單（編輯頁、管理 session、暫停／顯示），`openCanvasMenu` 對非示範 session 目前只記 `windows` 警告、不跳選單。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: StageView 的 `adapters` 沒有「同步中」狀態；補讀期間面板會顯示「目前沒有偵測到 session」，轉接器卻顯示正常
  evidence: Story 2.3 審查 B11。來源送出 `sync.ready`（或 `syncTimeoutMs` 到期）前，它的 session 不會發布。未驗證，若成立為 medium。示範轉接器不補讀，遇不到；Story 2.4（第一個會補讀的轉接器）決定要不要加同步中的顯示。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: 「管理 session」頁的「推測」標示與空狀態提示沒有渲染層的測試，示範模式也產生不了推測狀態
  evidence: Story 2.3 審查 VG1。`test/panels/session-rows.test.ts` 只驗證 `row.inferred` 與字串常數，`src/panels/App.tsx` 在 Node 環境的測試中從未執行。端到端測試（Playwright，已記在上面）要包含：以帶推測狀態的 session 確認「推測」標示有出現、精確狀態沒有，以及空清單時的提示。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-demo-sessions-panel.md`
  summary: `idleMs` 不小於 `sessionExpireMs` 時，任何 session 都會先逾時、不可能變成「休息中」；設定沒有交叉檢查
  evidence: Story 2.3 審查 B1／E1。設定範圍允許 `idleMs` 與 `sessionExpireMs` 都是 1 小時。Story 2.9 做計時值設定頁時決定是否要求 `idleMs < sessionExpireMs`（面板擋下，`main/settings` 寫入時再驗一次）。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-demo-square-shell.md`
  summary: `idleMs` 與 `sessionExpireMs` 設成相同值（都是 1 小時，範圍允許）時，示範模式選「休息中」，示範 session 會立刻逾時：方塊消失、系統匣勾選跳回「關閉」，示範轉接器卻還在跑
  evidence: 方塊空殼審查 E5／E6。Story 2.3 的「休息中」把時間回推 `idleMs`，逾時點是 `lastEventAt + sessionExpireMs`，兩者相等時就是現在。low，只在兩個設定都調到極端值時發生；可以讓示範轉接器回推時取 `min(idleMs, sessionExpireMs − 1 分鐘)` 之類的值，或在設定加上 `idleMs < sessionExpireMs` 的約束（Story 2.9 做計時值設定時一起決定）。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: Claude Code 等批准時，狀態檔實際怎麼寫還沒有樣本；畫面上的確定「要你批准」、結束對話後的離場，也還沒有用真的 Claude Code 看過
  evidence: 狀態檔部分 2026-12-24 做完，使用者決定批准與離場兩項先跳過。「等你回覆」「要你決定」「工作中」已看過；批准與離場只有自動測試。確認方法：開一個會詢問權限的新對話，讓它執行要批准的指令並停在批准畫面，看桌寵是不是「要你批准」，同時記下狀態檔的 `status` 與 `waitingFor`；再封存那個對話，看角色是否離場。若批准時 `status` 不是 `waiting`，要改 `status-merge.ts`。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-codex-cli-adapter.md`
  summary: Story 2.5 Codex CLI 轉接器：規格草稿已寫好（含從 2.4 抽出共用讀檔模組），等使用者跑 Codex 樣本後，核對對照表、定稿、實作
  evidence: 使用者 2026-11-11 決定先做 2.6 Gemini，2.5 留在 draft。本機原本沒有 `~/.codex`；曾裝過 Codex CLI 0.167.1 但沒有執行，使用者要求後已移除（`~/.codex` 從未產生）。格式依據是 `openai/codex` commit `5228d94a27b7f84cae4854acbb5ea3b3e90dfeaf` 的原始碼調查，未經真實樣本驗證，尤其是「跳出批准時工具呼叫是否已寫進紀錄」（推測靠這點）。回來做時，照規格草稿裡的樣本清單跑（一般的一輪、等 15 秒的批准、Esc 中斷、`/rename`、`/plan` 提問、`/new`、可選的 subagent）。若 2.6 先抽出了共用讀檔模組，2.5 的 Code Map 要改成直接使用它。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-jsonl-adapter-core.md`
  summary: Story 2.6 本體：Gemini CLI 轉接器與推測一輪結束（`turn.reply`、推測的 `turn.end`、能力表新欄位），規格草稿在 `spec-2-6-gemini-cli-adapter.md`
  evidence: 使用者 2026-11-11 在規格約 4000 tokens 時選擇拆開，先做抽共用 JSONL 讀檔核心的重構；Gemini 那份規格的決定（含選 B：有文字的回覆 10 秒沒有新紀錄才推測一輪結束）已寫在草稿的 frozen 區塊，重構完成後接著做。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-jsonl-adapter-core.md`
  summary: 共用 JSONL 核心沒有防護來源提供的回呼丟例外：`follow` 在 chokidar 的 `ignored` 裡丟會讓初次掃描中斷、`sync.ready` 不送；`scan`／`locate`／`gate.allows` 在補讀時丟也不送 `sync.ready`；`translate` 丟會讓同一個檔永遠卡在同一行；`gate.read` 丟會讓該次讀到的事件遺失
  evidence: Story 2.6 前置重構審查 E1～E4（medium，未發生）。與重構前完全相同，claude-code 的回呼設計上不丟例外；2.4 在 Windows 上的 BigInt `TypeError` 就是第一類。Gemini 轉接器（第二個使用核心的來源）時一併決定：每個回呼包 try/catch、記代碼、跳過該檔或該行，並各加一個丟例外的測試。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-turn-end-inference.md`
  summary: Story 2.6 Gemini CLI 轉接器本體（共用核心讀第一行與回呼防護、`adapters/gemini/`、去識別化 fixture、接線），規格草稿在 `spec-2-6-gemini-cli-adapter.md`
  evidence: 使用者 2026-11-11 在 Gemini 規格約 4800 tokens（字數粗估）時選擇再拆一次：推測一輪結束（`turn.reply`、推測的 `turn.end`、能力表「一輪結束」欄位）是判斷層的純函式改動，先做、單獨審查；轉接器本體依賴它，接著做。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-turn-end-inference.md`
  summary: 架構文件的 AD-21 事件清單還沒有 `turn.reply`，AD-22 推測範圍還沒有「一輪結束」與能力表的「一輪結束」欄位
  evidence: Story 2.6 推測一輪結束審查 B10c。規格 Design Notes 決定留到 Epic 2 回顧時一起對齊；程式註解已引用 AD-21／AD-22 說明新事件與新推測，架構文件仍是 13 種事件、只推測請求。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-gemini-cli-adapter.md`
  summary: 只補讀檔尾 2 MiB 時，檔尾之前的名稱與 session id 紀錄讀不到：Gemini 的 `$set.summary`、`$set.sessionId`，claude-code 的標題紀錄同樣
  evidence: Story 2.6 Gemini 審查 B4／VG-O1（medium）。app 重啟後，超過 2 MiB 的 chat log 名稱退回專案資料夾名，`$set.sessionId` 之後的事件掛在 header 的舊 id。來自 2.4 起的「補讀最後 2 MiB」規則；修法是補讀時另外掃檔尾之前的 `$set`（或標題）行，只取最新值。已列在 `gemini.ts` 的已知限制。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-6-gemini-cli-adapter.md`
  summary: Gemini 的 `error` 紀錄一律送 `error`＋`turn.end`，若 Gemini CLI 出錯後自動重試、同一輪接著回覆，這一輪會被提早結束
  evidence: Story 2.6 Gemini 審查 B7（未驗證，若成立為 medium）。本機 3 個樣本都沒有 `error`；要一筆「出錯後自動重試」的真實紀錄，確認 `error` 之後還會不會有同一輪的 `gemini` 訊息。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: Cursor 的推測批准／提問假設 assistant 那筆在工具執行、跳出批准、`AskQuestion` 被回答之前就寫入；若「step 寫完」包含工具跑完，推測會兩個方向都錯
  evidence: Story 2.7 審查 B2（未驗證，若成立為 medium）。結構調查看不出寫入時機。要在 Cursor 觸發一次需要批准的 `Shell` 和一次 `AskQuestion`，確認回答之前面板就已經顯示「要你批准」／「要你決定」。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: Cursor 可能有 `TodoWrite`、`ReadLints`、`SemanticSearch`、`LS` 這類不會跳批准的工具，以及 `CreatePlan`、`SwitchMode` 這類可能要使用者決定的工具，目前不在不推測清單或提問清單
  evidence: Story 2.7 審查 B3（未驗證，若成立為 medium）。本機 12 個 transcript 都沒出現這些工具名，名單出自去識別化腳本的 `CURSOR_TOOLS`（開發代理依一般知識列的）。實機驗收看到這些工具時，再請使用者決定要不要加進 `sources.ts` 的清單。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: 共用 watcher 跟住所有歷史 session 資料夾、數量沒有上限；Cursor 一個 session 一個資料夾，被 watch 的資料夾數會隨使用歷史一直增加
  evidence: Story 2.7 審查 B6（未驗證，若成立為 medium）。共用 `shouldFollow` 對資料夾不看新舊，claude-code 的 `<id>/`、`subagents/` 從 2.4 起就是這樣。要量幾百個 session 資料夾時的 watch handle 數與啟動 scan 時間才知道有沒有問題；可能的修法是發現 session 資料夾時先 stat 它的 transcript，不在 discovery window 內就不跟。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-7-cursor-adapter.md`
  summary: 補讀到停在 step 中間、最後是可推測工具的 transcript（例如 Cursor 當掉）時，會一直顯示「要你批准（推測）」直到 session 過期
  evidence: Story 2.7 審查 B7（low）。這是 2.6 推測機制的既有設計：補讀的工具呼叫從回填的開始時間起算，同步時就推測（`inference.ts` 模組註解），gemini 也一樣。可能的修法是補讀時對已經很舊的開啟工具不做推測。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-8-session-release.md`
  summary: 面板的 React 這一層（`App.tsx` 把狀態畫成 class、標記、按鈕停用、點擊與錯誤區）沒有自動測試，repo 也沒有 DOM 測試環境
  evidence: Story 2.8 審查 VG1／B9。面板邏輯刻意放在純 `.ts` 用 node 環境測（`sessionRows`、`createReleaseToggle`；1.6 的 `StageSettings` 搭 `createDisplayChooser` 也一樣），`App.tsx` 寫反條件或漏畫錯誤區時 CI 仍全綠。目前靠使用者驗收目視確認；要補時需引入 jsdom／happy-dom 或 Playwright 端到端（epic context 已列「面板有實際內容時決定」）。
- source_spec: `_bmad-output/implementation-artifacts/spec-2-9-timing-settings.md`
  summary: 舞台設定頁「計時」區與兩區提示的 React 這一層（沒存到提示、已儲存／錯誤的 `role` 與樣式、成功後清草稿、送出中停用）沒有自動測試
  evidence: Story 2.9 審查 VG1／B12。`vitest` 是 node 環境，沒有測試 import `App.tsx`；拿掉 `StageSettings` 的 `state.notice` 區塊或不分 `outcome.kind` 渲染，CI 仍全綠，R15 會悄悄回來。邏輯已放在 `timing-fields.ts`、`display-options.ts` 用純 `.ts` 測；渲染層與 2.8 那筆同樣需要 jsdom／happy-dom 或 Playwright 端到端。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-pack-api-contract.md`
  summary: Story 3.1 下半段：`test/packs/contract-pack/` 契約測試包（不含角色名稱、至少 2 個角色、只實作部分狀態並宣告 `fallback`、每種參數型別各一個，入口在沒有 `Date`、`Math.random`、計時器的 `node:vm` 求值後回傳的 `draw` 通過契約）、`src/` 字面值掃描測試，以及繁中角色包作者文件 `docs/pack-api-v1.md`（含禁用全域與移除的 intrinsics 清單）
  evidence: 使用者 2026-11-13 在 3.1 規格約 4000 tokens（字數粗估）時選擇拆兩段；上半段先做 `src/shared/pack-api/` 的 schema，下半段依賴它，接著做。原規格的 Code Map 已寫好契約包的結構與禁用清單的來源（`sandbox-prototype-report.md`、`prototypes/sandbox/web/sandbox/worker-bootstrap.js:10-21`）。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-pack-api-contract.md`
  summary: `draw` 的 `particles.preset` 在 API v1.0 先接受任何 id 格式字串；3.6 定好粒子 preset 正式清單後，收緊成只接受清單裡的名稱
  evidence: Story 3.1（上）規格 Code Map 的決定。schema 在 `src/shared/pack-api/draw.ts` 的 `particlesCommandSchema`（測試 `test/shared/pack-api/draw.test.ts` 的「any id-style preset (v1.0)」案例到時要改）。依 epic context，清單由 renderer 一處定義、放在 `src/shared/pack-api` 的常數。收緊時要一併決定：照 1.0 寫、送出清單外名稱的包，是整則 `draw` 丟棄還是只略過該指令。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-pack-api-contract.md`
  summary: 3.6 執行 `draw` 時要做的檢查：parse 前先擋位元組數與指令數（決定上限常數放在 `src/shared/constants` 還是 pack-api，以及 depcruise 規則怎麼開例外）、只接受己方 `actorId`、sprite 的 `asset` 必須在該包 manifest 裡且 `frame` 與素材種類相符、`bitmap` 只限 `advancedBitmap` 角色
  evidence: Story 3.1 審查 B12（medium）、E11（medium）、E12（low）。契約層的 schema 不知道是哪一包、哪些 actor 是己方，也不引用上限常數；`draw` 來自不受信任的包程式，overlay 先完整 parse 才計數會被超大訊息卡住。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: 3.5 在 `src/sandbox` 建立 API 移除清單與「SES 尚未認得的 intrinsics」清單時，加一個測試確認兩份清單與作者文件 `docs/pack-api-v1.md` 第 10 節「包程式裡不能用的東西」一致
  evidence: Story 3.1（下）規格 Code Map 的決定。作者文件的禁用清單目前照原型 `prototypes/sandbox/web/sandbox/ses-unknown-intrinsics.js` 與 `worker-bootstrap.js:10-21` 手寫；`test/packs/contract-pack.test.ts` 的 `MISSING_GLOBALS` 也是同一份名單的手寫副本（vm 裡刪掉的全域）。正式清單搬進 `src/sandbox` 後，任一方增減而另一方沒跟上，CI 不會發現。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: 3.2 的 `pack://` 處理器要把已宣告 spritesheet 的 `meta.image` 算成已宣告的素材；3.6 定 spritesheet JSON 支援的欄位（`rotated`、`trimmed`、`animations`、`meta.scale` 的意思、多張圖）並放進 `src/shared/pack-api`
  evidence: Story 3.1 下半段審查 B4、B5、E3（medium）。作者文件 §2.1 說 spritesheet 的圖不用列進 `assets`，但 AD-24 規定 `pack://` 只回應宣告過的素材與入口；spritesheet 的格式目前只在契約包測試裡定義。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: 3.2 路徑安全檢查一併處理：路徑段不得是 Windows 裝置名（`con.png`、`nul.js` 這類第一個 `.` 之前是裝置名的段）、manifest 與 zip 裡只差大小寫的路徑視為衝突、包 id 也擋 `com0`／`lpt0`
  evidence: Story 3.1 下半段審查 E14、E15、E16、B12（medium）。macOS 與 Windows 預設檔案系統不分大小寫；Microsoft 的保留名稱清單含 COM0、LPT0；要改 `src/shared/pack-api`，超出下半段範圍。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: 3.4 產生 `actorId` 時，`actorIdSchema` 一併拒絕 `__proto__`（已解決）
  evidence: Story 3.1 下半段審查 E6（low）。包常用 `draw[actorId] = …` 組回傳值，`__proto__` 會改到原型；`main/pool` 產生的 id 不會是它，但契約應該擋掉。已由 `spec-3-4-pool-assignment.md` 完成。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-contract-pack.md`
  summary: `src/main/detection/adapters/cursor/project-name.ts` 第 6、15 行註解的範例路徑含系列名稱，可能違反 NFR7；換成中性的範例路徑，並考慮讓字面值掃描加入從 `characters/` 產生的禁用名單
  evidence: Story 3.1 下半段審查 B17（medium）。2.7 寫入的既有註解，不是下半段造成；下半段的字面值掃描只比對契約包的 id。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-core.md`
  summary: Story 3.2 下半段：「角色包」頁的匯入按鈕（main 開選檔對話框）、匯入進度與結果（中文拒絕原因，依拒絕代碼與 `PACK_API_ISSUE_RULES` 對照）、同 packId 的替換確認（顯示新舊名稱與版本）與降版警告、第二實例參數與 macOS `open-file` 帶來的 `.awpet` 走同一個匯入流程（打開面板到「角色包」頁）（已解決）
  evidence: 使用者 2026-11-16 選擇把 3.2 拆兩段，先做核心（檢查、安裝、`pack://`、StageView `packs` 區段）。IPC 的 10 秒逾時（`IPC_HANDLER_TIMEOUT_MS`）讓選檔、確認不能卡在一次呼叫裡，匯入狀態要放在 main 經 StageView 發佈；第二實例沒有面板可回覆，要打開面板。已由 `spec-3-2-pack-import-entry.md`（Story 3.2 下半段）完成。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-core.md`
  summary: `.awpet` 的檢查與安裝在 Electron main thread 同步進行（`vm.Script` 編譯最多 64 MiB 的入口、同步寫入最多 512 個檔），而且所有檔案在讀 manifest 之前就全部解壓；考慮先讀 `manifest.json` 再解其他檔、替入口大小設上限，或把檢查移到 utilityProcess／worker（已解決）
  evidence: Story 3.2 上半段審查 B11（未量測，若成立為 medium）。期間 tray、IPC、StageView 推送都會卡住，V8 parser 的攻擊面也落在權限最高的 process；下半段接上匯入按鈕前要量一次 64 MiB 包的檢查時間。已在 `spec-3-2-pack-import-entry.md` 量測（數字見其 Implementation Notes）；main thread 卡住的問題延續到 source_spec 為 `spec-3-2-pack-import-entry.md` 的那一筆。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-entry.md`
  summary: 接近上限的 `.awpet` 匯入會讓 main thread 卡 2 秒以上：512 個檔時 `installPack` 約 2.0～2.1 s（每個檔 fsync），約 64 MiB 的入口時 `inspectPack` 約 2.1～2.3 s（`vm.Script` 編譯約 1.9 s）。建議：(1) 替入口加大小上限（例如 4～8 MiB，編譯時間大致隨大小線性），最便宜；(2) 檢查與安裝移到 `utilityProcess` 或 `worker_threads`（main 只收計畫或結果），期間 tray、IPC、StageView 照常；(3) 安裝改成先寫完所有檔、再逐一 fsync（或只在寫 `index.json` 前統一 fsync），減少寫入與 fsync 交錯的成本，要另外量
  evidence: Story 3.2 下半段量測（上半段審查 B11 延後的量測），Apple M4、本機 Node 的 vitest，`AWP_MEASURE_IMPORT=1 npx vitest run test/main/packs-import-timing.test.ts` 可重跑；數字記在 `spec-3-2-pack-import-entry.md` 的 Implementation Notes。Electron 內的 V8 版本不同，數字可能有差。目前匯入期間面板只顯示「讀取中…」，卡住時連這行都要等推送恢復才會更新。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-pack-import-entry.md`
  summary: 選檔對話框的 promise 若永遠不 settle（例如面板在 sheet 開著時被銷毀），`packImport` 會卡在「讀取中」，之後的匯入都被忽略，直到重啟
  evidence: Story 3.2 下半段審查 E1（maybe-false，若成立為 medium）。macOS 視窗掛著 sheet 時關閉鈕停用，面板只在使用者關閉或結束 app 時銷毀，日常大概碰不到；要確認的是 Electron 45 在父視窗銷毀時 `dialog.showOpenDialog(parent, …)` 會不會回 `canceled`。若不會，importer 需要在面板關閉時把 `reading`（選檔中）退回原狀態。
- source_spec: none
  summary: Story 3.3 下半段：「角色包」頁每一列的「匯出」（main 開存檔對話框，用 yazl 3.3.1 把已安裝的包壓成只含角色包本身、不含使用者調整的 `.awpet`；yazl 從 devDependencies 移到 dependencies）與「移除」（確認後從 `packs/index.json` 與資料夾刪除，並決定該包留在 `settings.json` 的上場、加入池子值怎麼處理）
  evidence: 使用者 2026-11-16 選擇把 3.3 拆兩段，先做已安裝清單、上場、加入池子與身高提示（3.4 只依賴這些設定）；匯出與移除都是清單每一列上的按鈕，彼此獨立，可以分開交付。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-pack-list.md`
  summary: 「角色包」頁的勾選框受控（`checked` 只依 StageView）、送出中 `disabled`、patch 的 `baseRev` 用 settings rev，都只寫在 `src/panels/App.tsx`，沒有任何測試渲染它；改成 `defaultChecked`、漏接 `disabled` 或誤用 `snapshot.rev` 都不會被 CI 發現
  evidence: Story 3.3 上半段審查 VG1、B10（medium）。AD-25 與 `vitest.config.mts`（`environment: 'node'`、只收 `.test.ts`）只測純邏輯，整個 repo 沒有 React 渲染測試，2.8、2.9、3.2 的面板也一樣；和 Epic 2 回顧 B8（端到端測試承接）一起決定要不要引進 DOM 或 Playwright 測試。目前由使用者實機驗收把關。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-pack-export-remove.md`
  summary: 「角色包」頁的匯出狀態行（匯出中／已匯出／無法匯出）、匯出中停用每列「匯出…」、移除確認區都只寫在 `src/panels/App.tsx`，沒有測試渲染它；開發代理實機也沒按過「匯出…」
  evidence: Story 3.3 下半段審查 VG1、B8(c)（medium）。純函式 `packExportStatus`、`packRowControls` 有測，但 App.tsx 的接線（狀態行的條件、傳給 `packRowControls` 的 `packExport`）改壞也不會被 CI 發現；和 3.3 上半段那筆一樣，交給 Epic 2 回顧 B8（端到端測試承接）。實機驗收時要看：按「匯出…」出現「匯出中…」且每列「匯出…」停用；存檔後出現「已匯出：名稱 版本」；取消對話框後狀態行回到原本。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-pool-assignment.md`
  summary: 3.9 換角色之前，StageView 的 `actors` 可能指向已移除、已停用（沒上場）或新版本已不存在的角色；3.5 建沙盒、3.6 畫角色時要能處理找不到包或角色的 actor（例如改演佔位、記一行），不能因此出錯
  evidence: Story 3.4 審查 B12（low）。3.4 決定池子在執行中變小時已分配的不動，換角色留給 3.9；`session-rows.ts` 找不到角色名時退回顯示 key。這是給 3.5、3.6 的交接條件。
- source_spec: none
  summary: Story 3.5 下半段：Electron 請求限制（`webRequest` 只放行 `app://`、`pack://`；開發時 Vite dev server 只放行 overlay、panels 頂層框架發出的請求，`pack://` 與沙盒發出的一律 cancel，Epic 1 回顧 A8）、Playwright `_electron` 沙盒安全測試（`@playwright/test` 1.64.1；fetch、XHR、WebSocket、EventSource、importScripts、巢狀 Worker、parent／top、indexedDB、`Date.now`、`Math.random`、OffscreenCanvas webgl 全部失敗，加上正向對照、lockdown 期間 console 0 行、清單每條已移除；CI 的 macOS 與 Windows 都要過），以及移除清單與作者文件 `docs/pack-api-v1.md` 第 10 節一致的測試
  evidence: 使用者 2026-11-17 選擇把 3.5 拆兩段，先做沙盒載入鏈（上半段，單元測試驗證）；安全測試要有載入鏈才測得到逃逸，新增依賴與 Windows CI 可能要來回修，和請求限制一起作為安全把關的下半段。下半段完成前不匯入第三方角色包。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-5-sandbox-chain.md`
  summary: 3.5 下半段一併決定：沙盒文件的 CSP 是否加 `sandbox allow-scripts`（不靠嵌入端 iframe 屬性也強制 opaque origin）與 `frame-ancestors`（只讓 overlay 嵌入）
  evidence: Story 3.5 上半段審查 B9（low）。目前沒有途徑在沒有 `sandbox` 屬性的框架載入 `pack://_stage/sandbox.html`，但 `will-frame-navigate` 放行任何 `pack://`；上半段凍結的 CSP 內容是「沿用原型」，要改需使用者同意，放在安全把關的下半段一起決定。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-5-sandbox-chain.md`
  summary: 3.5 下半段的 Playwright 測試要斷言實際組出來的那條鏈：`sandbox.html` 的 inline script（`startIframe`）、組好的 Worker 字串（`workerSource` 的拼接、`countConsole` → `run()` 的接線、`structuredClone`），在真 Electron 裡跑到 `sandbox.ready`
  evidence: Story 3.5 上半段審查 B10（medium）。上半段的正向對照在 Node 主 context 分別載入 bootstrap 與 SES 再呼叫 `boot()`，組好的字串只有字串比對與假物件的單元測試；開發代理在 `npm start` 與打包版實際看到 sandbox ready，但沒有自動測試鎖住。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-5-sandbox-security.md`
  summary: 開發時 dev server（含 HMR）只放行 overlay、panels 頂層框架的規則，沒有任何自動測試在真 Electron 裡跑過；要的話在 e2e 加一個啟動 Forge Vite dev server 的模式，斷言 renderer 正常載入、HMR 連得上、沒有 `request blocked`
  evidence: Story 3.5 下半段審查 VG2（medium）。目前只有單元測試的手寫 details 與一次手動 `npm start`；壞了會在下次 `npm start` 立刻看到 renderer 載不出來，並有 `request blocked` 的 log。
- source_spec: none
  summary: Story 3.6 中段：節拍與繪圖核心——`overlay/world` 以 `tickHz` 推進、舞台→包的 `init`／`spawn`／`despawn`／`params`／`meta`／`frame`（每包最多一則在途、沒回就跳過、睡眠或鎖定暫停）、PixiJS 依 `draw` 畫 sprite（`pack://` 素材載入與快取、畫面底部排列、固定參數「大小」、依 y 排序、`bounds` 裁切）、`draw` 執行時的上限檢查與 spritesheet 支援欄位、actor 指向找不到的包或角色時的處理（3.4 交接條件）、換螢幕時依 `canvas.scaleFactor` 調 resolution、真角色上畫布後移除示範方塊空殼
  evidence: 使用者 2026-11-17 選擇把 3.6 拆三段：上段先做 `main/settings` 的有效參數（中段的 `spawn` 要帶完整有效參數），中段是角色第一次出現在畫布上的核心，下段是特殊繪圖指令與 GPU 穩定性。
- source_spec: none
  summary: Story 3.6 下段：特殊繪圖與穩定性——`particles`（同一個 `emitterId` 跨 frame 持續發射、下一則沒出現就停、每包 emitter 數上限、收斂 preset 清單）、advancedBitmap（`stage.canvas` 只給宣告的角色、只允許 2d、ImageBitmap 以 transfer 傳送、尺寸與每秒張數上限）、WebGL context lost／GPU 行程當掉／renderer 無回應的處理、macOS 整個 app 被隱藏時畫布被藏起來的做法（角色上台前要決定，需在實機確認）
  evidence: 使用者 2026-11-17 選擇把 3.6 拆三段；中段交付時，用到粒子或 bitmap 的 `draw` 指令會被丟棄並記錄，下段才畫得出來；GPU 失效的處理要有真的繪圖才測得出來。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-tick-and-draw.md`
  summary: 3.6 下段開放 bitmap 時，`draw` 的位元組檢查（`rules.ts` 的 `jsonBytes`）遇到 `bitmap.image` 是 ImageBitmap 會回 null，整則 draw 被當成不合規丟掉；要讓 bitmap 指令另外計算
  evidence: Story 3.6 中段審查 B8（low）。目前 `stage.canvas` 是 null 碰不到；測試只用 `image: {}`。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-tick-and-draw.md`
  summary: 角色在畫面底部的排列只用整個螢幕加固定邊距（24／96 DIP），不看工作區；Dock 或工作列在側邊、上方時，角色與它的 hit area 會壓在上面、擋住點擊。StageView 的 canvas 要帶工作區，排列以它為準
  evidence: Story 3.6 中段審查 B10（medium）。使用者選了角色接住滑鼠，壓在工作列上會擋掉點擊；Epic 4 的遊走與排列一起處理，在那之前是已知限制。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-tick-and-draw.md`
  summary: 同版本覆蓋安裝後，overlay 的 manifest、素材快取與沙盒仍是舊的（都以 `packId@version` 為 key）；3.9「包更新後卸除舊沙盒、重載」要一併處理同版本覆蓋，例如在 index 與 StageView 帶一個每次安裝都會變的識別
  evidence: Story 3.6 中段審查 E2（medium）。3.2 允許同版本重裝（經確認），新的素材 key 會被當成 unknown-asset 丟掉。
- source_spec: none
  summary: Story 3.6 下段之二（繪圖指令）：`particles`（自己寫的發射器，用 PixiJS `ParticleContainer`；同一個 `emitterId` 跨 frame 持續發射、下一則沒出現就停、每包 emitter 數上限、preset 正式清單放 `src/shared/pack-api`，並決定清單外的 preset 是略過那一條還是整則丟棄）與 advancedBitmap（`stage.canvas` 只給宣告的角色、只允許 2d、ImageBitmap 以 transfer 傳送、尺寸與每秒張數上限、`draw-size` 對 ImageBitmap 的計算；先用小實驗確認 opaque origin 的 blob Worker 能把 OffscreenCanvas 畫好的 ImageBitmap 傳給 overlay 當貼圖）
  evidence: 使用者 2026-11-18 選擇把 3.6 下段再拆兩段，先做穩定性（GPU 與畫布失效、macOS 隱藏），這兩件影響每天使用的新版；粒子與 bitmap 都是繪圖指令，放在一起，bitmap 的可行性在那段先確認。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-particles.md`
  summary: Story 3.6（下之三）bitmap 繪圖指令：`stage.canvas(actorId, width, height)` 回傳該 actor 的 2d context（只給 `advancedBitmap` 角色，尺寸 1～`BITMAP_MAX_SIDE` 512 的整數，否則丟 `TypeError`）、`stage.snapshot(actorId)` 回傳 ImageBitmap；Worker 送 `draw` 時把 ImageBitmap 放進 transfer list；`draw-size` 把 ImageBitmap 當固定小物件計算；overlay 檢查 `advancedBitmap`、`instanceof ImageBitmap`、寬高、每 actor 每則 1 張、每 actor 1 秒滑動視窗最多 `BITMAP_MAX_PER_SECOND` 30 張，違規整則丟棄並 `close()`；renderer 用 `new ImageSource({ resource, autoGarbageCollect: false })`，新圖畫上去後才 `close()` 舊圖
  evidence: 使用者 2026-11-18 在粒子與 bitmap 合寫的規格約 4,500 token 時選擇拆開，先做粒子（契約測試包已在用）。可行性小實驗已確認可行（刪除清單與 `lockdown()` 後 Worker 仍有 `OffscreenCanvas`；ImageBitmap 從 opaque origin 的 Worker transfer 到 overlay，PixiJS 8.22 畫出來顏色正確、沒有 SecurityError；256×256 一張約 1 ms），實驗檔在 scratchpad 的 `spike-bitmap/`（會被清掉，結論以此為準）。實驗指出的坑：原始 ctx 的 `canvas` 能拿到 `OffscreenCanvas` 建構式並開 webgl2，所以 bootstrap 要在 `lockdown()` 前移除 `OffscreenCanvasRenderingContext2D.prototype` 的 `canvas` getter，包只拿得到 2d context；`advancedBitmap` 的 characterId 清單由 pack-host 在 `init` 前用沙盒內部訊息交給 bootstrap；`Texture.from` 會進全域快取；`transferToImageBitmap()` 後 canvas 變空，包每格要整張重畫；已 `close()` 的 bitmap 重新上傳會安靜地變空白。也一併處理 `spec-3-6-tick-and-draw.md` 那筆「`jsonBytes` 遇 ImageBitmap 回 null」。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-bitmap.md`
  summary: 包可以跨格囤積 `stage.snapshot` 的 ImageBitmap（每格每 actor 一張、留著不送），佔用大量記憶體；目前沒有每包的記憶體上限。
  evidence: 2026-11-19 審查 E5。`stage.snapshot` 改成每格每 actor 一次後，產生速度有了上限，但留著不送的圖仍會累積（512×512 一張約 1 MiB）。這跟包自己配置大陣列同類，原本就沒有限制，適合跟 3.7～3.9 的失敗判定一起處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-6-bitmap.md`
  summary: 限制每個 actor 留著沒送出的 `stage.snapshot` 圖（例如最多 4 張，再拍就 close 最舊的），避免包囤圖吃掉 Worker 外的記憶體。
  evidence: 2026-11-19 第 2 輪審查 B8、E5。ImageBitmap 的像素不在 JS heap（在 Blink 或 GPU），之後若加 JS heap 類的上限也算不到它；512×512 一張約 1 MiB，每秒每 actor 可拍 30 張。使用者當天選擇先不管，跟 3.7～3.9 的失敗判定一起處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-demo-mode-pick-character.md`
  summary: （待討論）同版本號重新匯入角色包時，畫布要不要即時重載：現在 overlay 的沙箱、外觀、貼圖都以版本號當 key，同版本重匯後 StageView 的 `packs` 一模一樣，畫布不重建沙箱、不重讀素材
  evidence: 使用者 2026-11-24 要求示範模式在開發中能即時重載，並指定這一項先記為待討論、另外處理。暫時的做法：重新匯入時把版本號加 1，pack-host 會拆掉舊沙箱、以新版本重建，素材 URL 也帶新版本。要做的話會動到 `src/shared/packs.ts`（StagePack 帶一個每次安裝都不同的值）、`main/packs` 的 store，以及 overlay 的 pack-host、looks、textures。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: Story 3.7 的契約測試包 e2e 驗收：`test/e2e/helpers.ts` 的 `SyntheticTurn` 加 `'error'`（assistant 紀錄帶 `isApiErrorMessage: true`）；`test/e2e/stage.spec.ts` 的探針在 actor 的 `frame` 狀態改變時多寫一行 `awp-stage state <state>`；新增「過場」（prompt 加 answer，以 append 前的時間 T 為準：T + 5000 之前看得到 `done`，`waiting` 最早在 T + 5000 出現，probe-one 兩段收到的都是 `waiting`、`drawnPlaceholders` 維持 0）與「佔位」（error 紀錄：`drawnPlaceholders` 為 1、`drawnSprites` 為 0、`hitAreas` 為 1，探針收到 `error`），放在「加入與移出」之前；並驗證佔位顯示中 WebGL context lost 再還原後照常
  evidence: 使用者 2026-11-24 在 3.7 規格約 2,800 token 時選擇拆出 e2e 驗收，先做佔位繪製與單元測試。3.7 的 AC 要求用契約測試包驗收「一輪結束先演 done 5 秒再轉 waiting」，這段做完 3.7 才能標 done。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: `src/overlay/main.ts` 的 `drawFrame` 用 `particleActorsOf(scene)` 把佔位 actor 排除在 `particles.sync` 之外，這段接線沒有任何測試經過；改回 `particles.sync(scene.actors)` 時單元測試全過，粒子會在佔位上淡出而不是立刻移除
  evidence: 2026-11-24 Story 3.7（上）審查 V1、B7（medium）。單元測試只直接測 `particleActorsOf` 與 particles.ts。做 3.7 的 e2e 時加一條：先 prompt（thinking，有 sparkle），再送 error 紀錄，斷言 `drawnPlaceholders` 第一次為 `'1'` 的同一份 body data 裡 `particleEmitters`、`drawnEmitters` 都是 `'0'`；或把過濾移進 particles.ts 讓單元測試涵蓋。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: `src/overlay/main.ts` 的 `drawFrame` 把 render loop 的 `dtMs` 傳給 `drawing.draw(scene, dtMs)`（佔位透明度起伏），沒有任何驗證；拿掉後佔位停在最亮、不起伏，測試全過
  evidence: 2026-11-24 Story 3.7（上）審查 V2（medium）。pixi-stage.test 直接給時間，不經過 main.ts；main.ts 沒有輸出佔位透明度的 data 屬性。做 3.7 的 e2e 時可讓 `drawFrame` 輸出佔位 alpha（或累計時間）的 data 屬性並斷言兩次輪詢之間有變化；在那之前靠使用者手動驗收時看佔位有沒有起伏。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: （未驗證，若屬實為 medium）`advancedBitmap` 角色停在佔位時，包每格送的 ImageBitmap 從不顯示、被下一則取代，全部交給 GC（`host.ts` 的 3.6 規則），可能在幾分鐘的佔位期間堆積記憶體
  evidence: 2026-11-24 Story 3.7（上）審查 E2、B5（maybe-false）。要確認：在真 Electron 讓一個每格 snapshot 512×512 的 bitmap 包停在對應不到的狀態幾分鐘，量 overlay 行程與 GPU 記憶體是否持續上升；若會，舞台在取代佔位 actor 的 draw 時主動 `close()` 那些圖，並在作者文件勸包佔位期間回空陣列。可與 3.6 那兩筆 snapshot 囤積的記憶體上限一起處理。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-7-state-placeholder.md`
  summary: `test/e2e/stage.spec.ts` 約 `:238-240` 的 `mapped` 算法在狀態對應不到時得到 `undefined`，跟 3.7 定案的規則（送原狀態）不一致，做 3.7 的 e2e 時要一起改
  evidence: 2026-11-24 Story 3.7（上）審查 B16（low，既有程式）。目前 e2e 起始狀態都對應得到，所以還沒出錯；3.7 的 e2e 會讓 actor 進入 `error`。
- source_spec: none
  summary: Claude Code 的 transcript 被刪除（例如在 Claude 桌面 app 刪掉 session，資料夾留下 `<sessionId>.desktop-released.json`、`reason: "delete"`）時，偵測端立刻結束那個 session，讓它離開清單、收回角色，不要等 `sessionExpireMs`（預設 2 小時）過期
  evidence: 使用者 2026-11-24 實機看到：13:56 刪掉的 session 在面板上一直是「休息中」，而且佔著池子裡唯一的角色（其他 session 都已釋放），直到過期才會消失。原因是 `src/main/detection/adapters/jsonl/log-adapter.ts:76` 規定轉接器從不自己送 `session.end`，transcript 不見只會「forgetting a transcript」（同檔約 `:923`）。要改的話會動到 Epic 2 這條設計：決定是只認 `.desktop-released.json` 這個標記，還是任何 transcript 被刪都算結束，以及其他來源（Gemini、Cursor、Codex）要不要比照。使用者選擇記下來之後再排，不在 3.7 處理。 2026-12-24 補充：Story 2.4 後半做完後，行程結束或狀態檔被刪時 session 會馬上離場；2026-12-23 的樣本顯示桌面 app 結束 session 時會刪掉狀態檔，所以預期這項已經解決，但還沒有實機看過。實機確認封存、刪除都會離場後，這項可以關掉。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-8-badges.md`
  summary: 「名牌畫在所有角色之上」只靠 `src/overlay/main.ts` 的 `app.stage.addChild(layer, badgeLayer)` 順序，沒有任何測試鎖住；順序寫反或 badgeLayer 掛到別處，所有測試照過，名牌會被角色或粒子蓋住
  evidence: 2026-11-24 Story 3.8 審查 V2、B6（medium）。`pixi-stage.test.ts` 的兩個圖層沒有共同 parent，e2e 只讀 body data 屬性。要鎖住的話：讓 `createPixiStage` 自己在 `layer.parent` 上建立名牌圖層（再由 pixi-stage 單元測試斷言順序），或新增一個 DevTools data 屬性回報圖層順序。屬於圖層組裝方式的調整，不在 3.8 順手做。
- source_spec: none
  summary: Story 3.9（下）角色包當掉偵測與自動重啟：心跳（`heartbeatTicks`，`sandbox.ping`／`sandbox.pong`）、連續 `drawTimeoutMs` 沒有有效 `draw`（含永遠不回的 `frame`）、定義哪些超限算失敗、未捕捉例外；失敗與重建期間該包 actor 改演佔位；新 IPC `packs:runtime-failed`（packId、version、原因）；自動重建沙盒並以原 `actorId` 重新送出，同一包本次執行最多重啟 3 次（次數由 main 記，畫布重載不歸零）；第 4 次失敗由 `main/packs` 把該版本標為失敗（只存在記憶體，不寫回 index.json，視同停用、排出池子，接上 3.9（上）的換角色），角色包管理頁顯示原因
  evidence: 使用者 2026-11-25 選擇把 3.9 拆兩段，先做換角色。調查結果：四種觸發只有未捕捉例外已有（`host.ts` 的 `fail()`），心跳與 `drawTimeoutMs` 完全沒有，超限只丟訊息不判失敗；失敗後沙盒留在 map 不重建（`host.ts:29-30`）；`shared/packs.ts:120` 的註解打算把失敗標記放進 index 項目，會被 `save()` 寫回檔案，跟「只存在記憶體」衝突。另要決定：開機失敗（`boot-timeout`、`entry-threw`）算不算重啟次數、計時用 world tick 不用牆鐘、失敗的包示範模式還能不能選。「包更新後重載」現有程式已做到（`onView` 換版本時拆舊建新、`init` 帶全部現有 actorId），同版本覆蓋安裝仍是另一筆待討論。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-swap-character.md`
  summary: Story 3.9 第三條 AC「包更新後以原 `actorId` 重新送出」沒有測試鎖住：`test/overlay/pack-host.test.ts` 約 `:903` 只驗證舊沙盒移除、新沙盒的 `load` 來源，`test/overlay/pack-host-draw.test.ts` 約 `:860` 只驗證舊 draw 清掉；沒有斷言新沙盒第一個 tick 的 `init` 帶著原來的 actorId
  evidence: 2026-11-25 3.9（上）審查第 6 條（medium，測試缺口，行為本身由 `stage-messages.ts` 的 `composeTick` 在新 stage state 第一個 tick 送 `init`、內容是當下所有 actor 而來）。適合在 3.9（下）改 pack-host 重建流程時一起補，因為重建後同樣要以原 actorId 重送。
- source_spec: none
  summary: Story 3.9（下）第 4 次執行失敗的後果：`main/packs` 把該版本標為失敗（只存在記憶體，不寫回 index.json；合併進 StageView 的 `StagePack`，在 `stageView.batch` 裡發佈），`poolOf` 排除失敗的包（走 3.9（上）的換角色），角色包管理頁顯示失敗原因，重新匯入清除標記並讓 overlay 重建停住的沙盒，決定示範模式遇到失敗的包要怎麼處理
  evidence: 使用者 2026-11-25 選擇把「當掉處理」再拆兩段，先做 3.9（中）偵測與自動重啟（spec-3-9-crash-restart.md）：中段第 4 次失敗只停止重啟、角色留在佔位。`shared/packs.ts:120` 註解打算把失敗標記放進 index 項目，會被 `save()` 寫回檔案，跟「只存在記憶體」衝突，要改放 store 內的 Map、在 `stagePackOf`（`store.ts:217`）合併；overlay 發佈失敗標記不能走沒包 batch 的 `packs:log`（`main.ts:387`）。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-crash-restart.md`
  summary: Story 3.9（中）的 e2e：用 `writeProbePack` 做一個收到 `frame` 就讓 Worker 出現未捕捉錯誤或 rejection 的探針包，在 CI 斷言 run log 有 4 行 `sandbox failed`、main 第 4 次記「不重啟」、畫面有佔位；`probeSandboxTrouble`（`test/e2e/helpers.ts:654`）要讓這個測試可以預期失敗，其他 e2e 照樣把任何失敗視為故障
  evidence: 使用者 2026-11-25 在規格約 2000 token 時選擇把 e2e 拆出去（比照 3.7 的上下段）。中段交付時只有單元測試；IPC `packs:runtime-failed` 與 bootstrap 回 `pong` 的實際接線，以及「健康的包不被心跳誤判」，暫時只靠現有 e2e 把任何 `sandbox failed` 視為故障來間接驗證。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-crash-restart.md`
  summary: （未驗證，若不成立為 high）卡死在包程式裡的 Worker（例如 `frame` 進無窮迴圈）是否真的會因為移除 iframe 而停止；3.9（中）的探針 e2e 要加一個 `frame` 內 `while (true) {}` 的案例，斷言出現 `heartbeat-timeout`、重建成功，而且沒有殘留的 Worker 持續吃 CPU
  evidence: 2026-11-26 3.9（中）審查 B6。「移除 iframe 連帶終止 Worker」是架構文件（AD-7）的假設，單元測試只用假的 frame 與 port；原本記下的探針 e2e 只用未捕捉例外，走不到心跳逾時。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-crash-restart.md`
  summary: 決定 `stage.*` 訊息洪水能不能經由 `draw` 被限速而讓包判 `draw-timeout`：現在 `draw` 與 `stage.*` 共用每包訊息額度（`PACK_MESSAGE_RATE_LIMIT` 120 則／秒，3.6 起），一直塞滿額度的包 10 秒後會失敗重啟；若不應該，回答 `frame` 的那則 `draw` 不計入額度（會改到 `pack-host-draw.test.ts` 3.6 的「在途」測試）
  evidence: 2026-11-26 3.9（中）審查 B7、E5、VG-2（medium）。使用者定案「`stage.*` 訊息超過頻率照舊只丟、不判失敗」；文件已改寫成實際行為（`stage.*` 本身只丟，但會連帶擠掉 `draw`），行為是否要改留給使用者決定。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-failure-mark.md`
  summary: 角色包頁的「執行失敗，這次執行已停用：<原因>…」提示（`App.tsx` 的 `.pack-runtime-failed`）沒有任何渲染測試；3.9 的探針 e2e 應一併斷言第 4 次失敗後角色包頁出現這段提示，重新匯入後消失
  evidence: 2026-11-27 3.9（下）審查 VG-2／B11。repo 的 panels 測試只測 `packListView` 純函式（vitest 只跑 node 環境），e2e 不檢查列表 DOM；使用者 2026-11-27 選擇跳過實機預覽，畫面上的提示還沒有人實際看過。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-failure-mark.md`
  summary: overlay 的 `looks.ts` 只以版本判斷外觀是否過期；同版本重新匯入、manifest 或 spritesheet 有改時不會重讀，3.9（下）的同版本重建會用舊外觀檢查新沙盒的 `draw`，可能整則丟棄而再判 `draw-timeout`
  evidence: 2026-11-27 3.9（下）審查 E3。`looks.ts` 的 `onView` 只在 `installed.get(packId) !== entry.version` 時刪掉項目；main 端（`settings/characters.ts`、`packs/manifest.ts`）已經會在同版本重新匯入時重讀 manifest，overlay 這邊沒有。修法需要 StagePack 帶出「安裝代號」之類的識別。
- source_spec: `_bmad-output/implementation-artifacts/spec-session-bulk-lock.md`
  summary: 「管理 session」頁的工具列（全部釋放與確認、全部顯示、鎖定展示開關）、每列的鎖定勾選框，以及鎖定展示開著時釋放鈕停用，這些 `App.tsx` 接線沒有任何測試；補一個在頁面上實際按這些控制項、再用 StageView 斷言結果的 e2e
  evidence: 2026-11-27 插單審查 VG-1／B10。repo 沒有 React 渲染測試（vitest 只跑 node 環境），現有 e2e 只直接呼叫 `awp.pool.setReleased`；把開關誤接成送出目前值、或釋放鈕停用條件改回舊的，所有測試仍會通過。使用者 2026-11-26 實機預覽時手動確認過。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-9-probe-e2e.md`
  summary: 「管理 session」頁的 e2e：2 個 session，在頁面上實際按「全部釋放（N）」與確認、「全部顯示（M）」、每列的鎖定勾選框與「鎖定展示」開關，用 StageView 與 DOM 斷言結果（含鎖定展示開著時釋放類按鈕全部停用、取消最後一勾時鎖定自動關掉）
  evidence: 使用者 2026-11-27 原本選擇併入 Story 3.9 探針 e2e，spec 寫完約 3,700 token，改選拆開。規劃時的做法可沿用：面板操作用 `locator.dispatchEvent('click')`（舞台視窗蓋在面板上，`click()` 的 rAF 穩定檢查可能卡住）、換頁用 `location.hash = panelPageHash('sessions')`、兩個 session 名稱可能相同所以用 `sessionRows(view)` 算出第幾列再定位、標籤從 `src/panels/session-rows.ts` import；工具列在 `App.tsx:384-470`、表格列在 `:547-610`。
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-character-edit-fixed-params.md`
  summary: Story 5.1（下）：角色編輯頁的遊走偏好四欄（是否遊走、九宮格偏好區域可多選、活動量、速度），含逐欄來源、還原預設、儲存與離開前確認，並把 `wander` 加進 `fixedOverrides`、`setFixed` 與 `fixedSources`
  evidence: 使用者 2026-12-01 選擇把 5.1 拆兩段：遊走欄位最複雜（九宮格、逐欄來源），畫面上的效果也要等 A 線 4.1；上段先做編輯頁、三個入口，以及大小、加入池子、名牌與標記。
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-character-edit-fixed-params.md`
  summary: settings.json 沒有向前相容：舊版 build 讀到新版加的 `fixedOverrides` 欄位（5.1 的 `scale`、`badges`），會把整個 `fixedOverrides` 當壞欄位退回預設（另存 `.broken-` 備份），連「加入池子」也一起不見
  evidence: 5.1 審查 E6。舊版的 `fixedOverrideSchema` 是 strictObject；升 `schemaVersion` 只會讓舊版把整個檔當壞檔。兩線並行時最容易遇到：A 線 worktree 的 build 還沒合併 5.1，用同一個 userData 啟動就會觸發。可選做法：載入時對 keyed 設定逐項驗證、只丟壞掉的項目，或保留不認得的欄位原樣寫回。
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-character-edit-fixed-params.md`
  summary: `display-options.test.ts`、`pack-list.test.ts`、`timing-fields.test.ts` 各有一份 `manualPatch`，改用 5.1 新增的 `test/helpers/manual-patch.ts`
  evidence: 5.1 審查 B11。`pack-list.test.ts` A 線 4.1 也在改，兩線都合併後再統一，避免合併衝突。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-1-wander.md`
  summary: 角色遊走後，畫面更新仍限每秒 30 格(`src/overlay/renderer/display.ts` 的 `capFrameRate`)，走路是 30 fps;要不要在有角色移動時提高上限(例如 60),需先量 CPU／GPU 預算
  evidence: Story 4.1 審查 B5(low)。上限原本的理由是「包的 draw 每 tick 最多變一次」，遊走後位置在兩個 tick 之間也會變;使用者 2026-12-01 預覽時接受目前的走路效果。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-cursor-hit-passthrough.md`
  summary: README「現況」表的 `main` 列仍寫「目前只有 BMAD 與這份 README，還沒有程式碼」，與 4.2 新增的「已知限制」段落（描述會跑的桌寵）矛盾
  evidence: Story 4.2 審查 B7（low）。既有問題，與 B17a 同一處；4.2 只新增段落、未改現況表。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-enter-leave-proximity-broadcast.md`
  summary: 狀態廣播 `state-broadcast`(epics.md Story 4.5 第三條 AC):pack-host 每個 tick 比對 StageView 各 actor 的狀態，變了就在下一則 `frame` 送 `{ type:'state-broadcast', actorId, state }`(原本的 8 狀態碼，不經 `fallback`),API 1.1,1.0 包收不到;送給所有有己方 actor 的包，同包不過濾;要有隱私測試(不帶別包 `packId`、`characterId`、顯示名稱、`sessionKey`)
  evidence: 使用者 2026-12-11 選擇把 4.5 拆成兩個 story,先做進場離場與靠近碰撞。已定案：新角色進場時**不**廣播它當下的狀態，只在之後狀態改變時送。規劃時的做法：新增純邏輯 `src/overlay/pack-host/broadcast.ts`(記每個 actorId 上次的狀態),在 `host.ts` 的 `tick()` 開頭、沙盒迴圈外每 tick 算一次，接在 world 事件後交給 `composeTick`;`stage-messages.ts` 的 `eventsFor` 依版本濾掉;文件第 7 節「`init` 裡別包狀態之後不會更新」要改寫。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-enter-leave-proximity-broadcast.md`
  summary: 規劃文件還寫著 4.5 之前的設計，要更新:`ARCHITECTURE-SPINE.md` AD-18 的「`near` 半徑是舞台常數」改成「由角色包在 manifest 的角色 `near` 宣告 1～8 個框」,manifest 欄位清單補 `near`;`epics.md` Story 4.5 的「靠近半徑」與 `state-broadcast` 那條 AC
  evidence: 4.5 審查 BH(medium)。使用者 2026-12-11 決定靠近範圍由包定義、狀態廣播拆出去;4.6、4.7 會照這些文件規劃。`epics.md` 怎麼改要等使用者決定狀態廣播排進哪個 story,所以沒有在 4.5 一起改;改了之後 `epic-4-context.md` 也要重新產生。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-enter-leave-proximity-broadcast.md`
  summary: 上面兩條 4.5 的延後項目已處理：狀態廣播排成 Story 4.10(在 4.7 之前做，規劃時的做法仍看上面那條);`ARCHITECTURE-SPINE.md`、`epics.md`、`epic-4-context.md` 已更新
  evidence: 2026-12-16 隨 4.5 完成標記一起改。注意:`epics.md` 的 4.5 標題改了，`sprint-status.yaml` 的 key 沿用原標題(主 session 與 A 線商定);之後重跑 sprint-planning 會把它當成改名，要把 `done` 帶到新 key。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-10-state-broadcast.md`
  summary: 1.1 的包在真的沙盒裡收到 1.1 事件的 e2e(留給 Story 4.7):`test/e2e/stage.spec.ts` 的測試包改宣告 `apiVersion: '1.1'`,入口把每則 `state-broadcast` 用 `stage.log` 寫回，斷言順序、狀態碼沒經過 `fallback`、欄位只有 `type`、`actorId`、`state`
  evidence: 使用者 2026-12-16 選擇從 4.10 拆到 4.7(4.10 只有單元測試;4.4 的 `grab`、4.5 的 `proximity` 也沒在真的沙盒測過)。規劃時的做法：只動這一個檔，契約包與其他 e2e 測試包維持 1.0。在 `frame` 處理函式裡、寫狀態那行之前，每則事件寫一行 `awp-stage broadcast <JSON>`。`過場` 測試現成會走 `thinking`→`done`→`waiting`,而 probe-one 把 `done` 對應成 `waiting`,所以包的 `frame` 狀態沒有 `done`、廣播有，正好驗出沒經過 `fallback`;等到 `thinking` 那行之後記下廣播行數，只比對之後新增的(前一個測試的 `waiting` 可能晚到)。宣告 1.1 後 `frame` 會帶 `motion`,`隱私` 測試的禁止清單要拿掉 `motion`。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-10-state-broadcast.md`
  summary: 新 story(還沒排編號):指向的互動 — 角色主動對指定的一隻或多隻角色做互動(例如打招呼),不是狀態改變才觸發;要新增舞台功能(例如 `stage` 的新方法)與一種新的 1.1 事件
  evidence: 使用者 2026-12-16 審 4.10 spec 時提出：互動有兩種模式，「廣播的」和「指向的」;指向的「可能是要針對自己那包去做互動」,「可以單體可以多體」。說明過「同包的話，包收到廣播後自己挑對象就做得到」之後，使用者選的是「角色主動指定對象」(選項寫明也可以指向別包的角色、另開一個 story、4.10 照原本的做)。規劃時要問清楚：能不能指向別包的角色;互動內容由舞台定一份固定清單，還是包自訂代碼(自訂代碼跨包時，可能讓包認出對方是哪一包，違反 AD-18 的隱私規則);包怎麼知道要指誰(現在只有 `actorId`,己方的另有 `characterId`);有沒有距離限制與每秒次數上限;排在 4.7 之前、之後，還是併進 4.7。4.10 的 `state-broadcast` 不受影響。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-10-state-broadcast.md`
  summary: 上面那條「指向的互動」已處理：排成 Story 4.11(4.6 之後、4.7 之前),`epics.md`、`sprint-status.yaml`、`epic-4-context.md` 已加;還沒定的幾題列在 `epics.md` 該 story 的「寫 spec 時要問使用者」
  evidence: 2026-12-16 主 session 轉達的排序，隨 4.10 一起改。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-b7-adapter-cleanup.md`
  summary: Epic 2 回顧 AV3 剩下的小重複還沒整理：`same()` 一類的比較、`compareKeys`、`failedFields`、面板三個「送出中」狀態機、認示範 session 的兩種寫法
  evidence: B7 只整理轉接器、各 store 的讀檔與延遲寫入，以及 detection 測試的 `fakeSettings`。剩下的分散在 `src/main/windows/`、`src/main/packs/`、`src/panels/`，B7 進行時 A 線正在改其中幾個資料夾（low）。之後動到該檔時順手抽出即可，不必另開一段。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-b7-adapter-cleanup.md`
  summary: 已過期的 session 只被寫入一筆標題（`/rename`、離開或叫回時工具重寫的 `custom-title`），會重新出現在清單與舞台上，顯示「等你回覆」，最久到 `sessionExpireMs`（預設 2 小時）
  evidence: 2026-12-16 B7 審查 VO1（medium）。即時的 `session.meta` 進 `src/main/detection/sessions.ts` 的 `apply` 時，過期的條件當成沒有，`reducer.ts` 用空條件從現在算起，`evaluate` 給 `waiting`。app 一直跟著的 session 原本就會這樣；B7 修 F4 之後，啟動時太舊而沒補讀的也一樣（之前整段標補讀，不會出現）。可能的做法：沒有現存條件時，只有 `session.meta` 不建立 session；要先決定「叫回舊 session 但還沒輸入」要不要顯示。B7 的核准範圍不含 `sessions.ts`。
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-2-b7-adapter-cleanup.md`
  summary: `_bmad/custom/bmad-build.toml` 的並行規則還留著已完成的 Story 5.3 提醒，檔頭註解也還寫兩條線是 Epic 4 與 Epic 5
  evidence: 2026-12-16 B7 審查 B13（low）。`:55` 同一行先說 Epic 5 已完成，後面仍要求「Story 5.3 … before writing its spec, check lane A's changes」；`:8-9` 的說明也過時。規則檔由主 session 更新時一起改。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-6-fire-and-hit.md`
  summary: 圖層順序「角色 → 飛行物件 → 名牌」只靠 `src/overlay/main.ts` 的 `app.stage.addChild(layer, flightLayer, badgeLayer)`，沒有任何測試鎖住；順序寫反時飛行物件會畫在角色後面或蓋住名牌，所有測試照過（3.8 那條「名牌畫在所有角色之上」是同一個原因，現在多了一層，可以一起處理）
  evidence: Story 4.6 審查 BH16、VG1（medium）。`projectile-layer.test.ts` 只有單獨一個圖層，`fire.spec.ts` 只看畫了幾個、圖有沒有交給 WebGL，跟順序無關。做法：把三個圖層的組裝抽成一個小函式，單元測試斷言 `parent.children` 的順序（PixiJS 在 Node 下就能跑）。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 預設角色包之後出新版時，已經裝過的使用者拿不到；移除後也沒有地方可以裝回來（`.awpet` 只在 app 裡面，移除確認文字說的「重新匯入同一包」做不到），`index.json` 壞掉被改名後也不會自動補回。需要一個「更新／重新安裝內建角色包」的做法，並決定會不會蓋掉使用者自己匯入的版本
  evidence: 3.10 審查 B5、E2（medium）。3.10 照使用者要求只自動裝一次，記號檔 `packs/default-pack.json` 已存下當時的 `packId` 與 `version` 供之後使用。目前的替代做法：移除前先按「匯出…」。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 4.8 的 `stage.hold` 合併後，讓睡著的膠囊小人停在原地睡，不再閉著眼走
  evidence: 3.10 代決第 10 項。改 `resources/default-pack/default-buddies/entry.js`，狀態變成 `idle` 時 `hold`、離開時放開。
- source_spec: `_bmad-output/implementation-artifacts/spec-3-10-default-pack.md`
  summary: 需求與註解還寫著沒有預設角色包的舊行為：`SPEC.md` CAP-18 的成功條件「全新安裝啟動後，畫布是空的」；`src/main/packs/store.ts` 檔頭說只有它寫 `userData/packs/`（現在 `default-pack.ts` 也在那裡寫記號檔）
  evidence: 3.10 審查 B15（low）。`SPEC.md` 不在這次允許修改的範圍；`store.ts` 當時 B7 正在改，等合併後再補。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-11-targeted-interact.md`
  summary: 角色包作者文件 `docs/pack-api-v1.md` 補上 Story 4.11：第 7 節 `events[]` 的 `interact`（欄位、誰收得到、1.0 收不到）、8.2 表格與「`stage.interact`（定案）」一段（固定清單、要靠近的三種與「靠近」的定義、每隻 2 秒一次、1～8 個對象、跳過規則、1.0 可發起、範例）、8.4 的頻率句、第 9 節「目前只實作了」、第 11 節 `stage` 已定案清單（已解決，2026-12-23 Epic 4、5 收尾）
  evidence: 使用者 2026-12-17 在 4.11 spec 超過 1,600 token 時選「拆小」。文件沒有測試綁住程式清單，可以在程式合併後單獨做（只改文件，可走 oneshot）；定案內容照 4.11 spec 的凍結段與 Code Map 的「靠近」代決。
- source_spec: `_bmad-output/implementation-artifacts/spec-4-7-same-pack-interaction.md`
  summary: 4.10 留給 4.7 的「1.1 的包在真的沙盒裡收到 `state-broadcast` 的 e2e」已處理
  evidence: 2026-12-22 補進 `test/e2e/stage.spec.ts` 的 `過場`；`proximity` 由新的 `test/e2e/pair.spec.ts` 驗。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: Claude Code 的狀態檔若改了檔名規則或不再寫，桌寵啟動時對話不會出現，轉接器健康仍是「正常」
  evidence: 2.4 後半審查 A2（medium，已重現）。資料夾讀得到但沒有符合 `<pid>.json` 的檔，和「真的沒有程式在跑」分不出來。可能的做法：有對話正在寫新的一輪、卻一直對不到狀態檔時標 `degraded`；要先確認不寫狀態檔的正常用法有哪些。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: 等批准期間主對話先寫了一輪結束（例如背景 subagent 在等批准）時，那次等待不再顯示「要你批准」
  evidence: 2.4 後半審查 A4(b)／B M3(B)（medium，未驗證 Claude Code 會不會這樣寫）。計畫規定同一個 `statusUpdatedAt` 的等待被一輪結束關掉後不重開；要有真實樣本才改。
- source_spec: `workflow-records/2026-12-23-claude-status-file/spec-v1.md`
  summary: 同一個等待超過 `sessionExpireMs`（預設 2 小時）後，session 逾時離場；等待中若又有新紀錄，回來時顯示「等你回覆」而不是「要你決定」
  evidence: 2.4 後半審查 A5（medium，已重現）。逾時離場是既有規則；合併層不知道 session 已逾時，以為請求還開著。逾時後憑空出現沒名字的 session 已修。
