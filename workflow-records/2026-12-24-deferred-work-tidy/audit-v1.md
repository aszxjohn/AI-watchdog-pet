# 延後清單逐項核對（v1）

- 核對日期：2026-12-24，對照 `main` 的 `1f7e397`。
- 對象：`_bmad-output/implementation-artifacts/deferred-work.md`，420 行、140 項（每項 3 行；第 N 項從第 3N−2 行開始）。
- 「行」是該項第一行（`source_spec`）在原檔的行號。
- 依據都是這次實際搜尋或讀到的位置。沒查的地方直接寫「還沒查」或「沒有另外核對」。
- 架構文件指 `_bmad-output/planning-artifacts/architecture/` 底下的 `ARCHITECTURE-SPINE.md`；`epics.md` 在 `_bmad-output/planning-artifacts/`；沒寫資料夾的 `spec-*.md`、`epic-*.md`、`sprint-status.yaml` 都在 `_bmad-output/implementation-artifacts/`。

## 統計

| 分類 | 項數 | 說明 |
|---|---|---|
| 已解決 | 73 | 其中 16 項原檔已標記，57 項是這次核對出來的；含 5 項「已決定不做或接受現況」 |
| 仍然有效 | 52 | 其中 6 項部分解決、5 項有其他 session 正在做 |
| 重複 | 14 | 同一件事記了不只一次，或是「上面那條已處理」的轉記 |
| 過時 | 1 | 前提已經不存在 |
| 合計 | 140 | |

沒有任何一項是「還沒查」。只有部分內容沒查的，寫在該項的依據裡（第 14、17、57、138～140 項）。

## 逐項

| # | 行 | 摘要（短） | 分類 | 依據 |
|---|---|---|---|---|
| 1 | 1 | `npm run e2e`、`npm run preview` 建置途中按 Ctrl+C 會留下暫存資料夾 | 仍然有效 | `scripts/e2e-build.mjs:36` 建暫存資料夾，整個檔沒有訊號處理（沒有 `process.on`）；`scripts/preview.mjs:97,155-157` 有，可以照做 |
| 2 | 4 | preload 檔名寫錯沒有驗證 | 已解決（原已標） | `test/main/windows-panel-window.test.ts:630`。原文寫的 `windows-main.test.ts` 現在不是這個測試的位置 |
| 3 | 7 | 新增根目錄 .mts 不會被 lint | 已解決（原已標） | `scripts/lint.mjs:26-32` |
| 4 | 10 | renderer 名稱還是模板的 | 已解決（原已標） | `forge.config.mts:54,60` |
| 5 | 13 | main、preload、renderer 共用 tsconfig | 仍然有效（部分解決） | renderer 已拆（`tsconfig.web.json:8-13`）；main 與 preload 仍是同一份（`tsconfig.node.json:8-9`）。跟第 12 項是同一件事 |
| 6 | 16 | 模板 main.ts 不符合 AD-24、NFR10 | 已解決（原已標） | `src/main/main.ts:169-172`、`src/main/windows/protocols.ts:53,240`、`src/main/windows/security.ts:40,71,99` |
| 7 | 19 | README 沒有開發入口說明 | 已解決（原已標） | `README.md:9,42-43` |
| 8 | 22 | repo 沒有 LICENSE 檔 | 仍然有效 | 根目錄沒有 `LICENSE`；`package.json:8` 是 MIT。第 8 項 session 正在做 |
| 9 | 25 | preload bundle 名稱沒有 CI 檢查、CI 沒有建置步驟 | 仍然有效（部分解決） | 名稱一致：`test/main/windows-panel-window.test.ts:630`。CI 建置：`.github/workflows/ci.yml` 的 e2e job 跑 `npm run e2e`，`scripts/e2e-build.mjs:25-34` 檢查產物都在。剩「preload 產物只 require `electron`」沒有檢查（`test/`、`scripts/` 搜尋不到） |
| 10 | 28 | IPC 沒有 main 推給 renderer 的契約 | 已解決（原已標） | `src/shared/ipc.ts:112`、`src/main/ipc/push.ts:48`、`src/preload/stage-view.ts` |
| 11 | 31 | IPC 允許清單不分通道 | 已解決（原已標） | `src/main/windows/environment.ts:130`、`src/main/ipc/register.ts:43,59` |
| 12 | 34 | preload 用不含 DOM 的 lib 檢查型別 | 仍然有效（條件還沒發生） | `tsconfig.node.json:4,9`；`src/preload/` 沒有用到 DOM API（搜尋 `document.`、`window.`、`addEventListener` 只命中註解）。跟第 5 項是同一件事 |
| 13 | 37 | 打包版用 file:// 載入、IPC 被拒 | 已解決（原已標） | `src/main/windows/protocols.ts:240` |
| 14 | 40 | 第一次 `npm start` 曾經沒有 renderer | 仍然有效（觀察項） | 沒辦法由程式核對。文件裡沒有再發生的紀錄（搜尋只命中原規格）。之後有沒有再發生：還沒查，要問使用者 |
| 15 | 43 | CI 還沒實際跑過 | 已解決（原已標） | commit `c938ea4`；`.github/workflows/ci.yml` |
| 16 | 46 | Squirrel 事件時仍會初始化 | 已解決（原已標） | `src/main/main.ts:169-172` |
| 17 | 49 | 面板曾在約 3.6 秒後自己關掉 | 仍然有效（觀察項） | 同第 14 項；只有 `spec-1-5-tray-entry-panel-window.md:210,235` 的原始紀錄 |
| 18 | 52 | 面板的 React 元件沒有自動測試 | 仍然有效 | `vitest.config.mts:7-8`（node 環境、只收 `.test.ts`）；`package.json` 沒有 jsdom 或 happy-dom；沒有測試 import `App.tsx`。e2e 已涵蓋：編輯頁（`test/e2e/character-edit.spec.ts:156-353`）、角色包頁的失敗提示與匯入取代（`test/e2e/crash.spec.ts:335,358`）、移除（`test/e2e/default-pack.spec.ts:201`）。第 5 項 session（D7）正在做 |
| 19 | 55 | 換螢幕時 PixiJS 的 resolution 不變 | 已解決 | `src/overlay/renderer/display.ts:36-49`；e2e `test/e2e/stage.spec.ts:461` |
| 20 | 58 | Windows、Linux 的穿透、透明、跨 DPI 只有單元測試 | 仍然有效 | `epic-1-acceptance.md:101-105` 仍是「未驗證（沒有 Windows 機器）」；`test/e2e/` 沒有 `getBounds`。CI 的 Windows e2e 只證明能啟動、能畫 |
| 21 | 61 | 畫布沒處理 GPU 當掉、context lost、無回應 | 已解決 | `src/main/windows/gpu.ts:61`、`src/overlay/context-loss.ts`、`src/main/windows/canvas-window.ts:47-66`；e2e `test/e2e/stability.spec.ts:185,209` |
| 22 | 64 | 選單列的佔位圖示很難認 | 仍然有效 | `src/main/windows/tray-icon.ts:45,85` 仍是圓環。第 3 項 session（A9）正在做 |
| 23 | 67 | 關掉面板沒有「app 仍在選單列」的提示 | 仍然有效 | `src/` 搜尋「仍在」「繼續執行」沒有命中。A9 正在做 |
| 24 | 70 | 開發時放行 dev server 只看目標網址 | 已解決 | `src/main/windows/environment.ts:334-371`（沙盒發出的一律不放；dev server 只給 renderer 的頂層框架）；e2e `test/e2e/sandbox.spec.ts:398` |
| 25 | 73 | 一次 settings:patch 產生兩個增量 | 已解決（原已標） | `src/main/stage-view/stage-view.ts:15,302` |
| 26 | 76 | Windows 關機或登出不觸發 will-quit | 仍然有效 | `src/` 沒有 `session-end`（搜尋無命中） |
| 27 | 79 | before-quit 之後畫布無法恢復 | 已解決（已決定） | 該項寫「面板不得阻擋卸載，或畫布提供恢復」二選一。Story 5.1 定案關掉面板不擋（`spec-5-1-character-edit-fixed-params.md:26,96`），`src/` 沒有 `beforeunload`；`src/main/main.ts:561-562` 照舊 |
| 28 | 82 | StageView 的 canvas 發佈的是要求的位置 | 仍然有效 | `src/main/windows/canvas-window.ts:343-353`：有偏差只記一行警告 |
| 29 | 85 | 設定只存 Display.id | 仍然有效 | `src/shared/settings.ts:118`；Epic 4、5 的回顧與收尾文件沒有相關決定（搜尋無命中） |
| 30 | 88 | 設定寫不進去時畫面仍顯示成功 | 已解決 | `src/shared/settings.ts:460`、`src/main/settings/store.ts:564,576`、`src/panels/display-options.ts:187-188` |
| 31 | 91 | 一筆不合 schema，StageView 就一直推不出去 | 已解決 | `src/main/stage-view/stage-view.ts:226-235,258`：先驗證，不合的那筆丟掉，rev 不動 |
| 32 | 94 | Dock 的「隱藏」會把畫布一起藏起來 | 已解決（原已標：已決定接受） | e2e `test/e2e/stability.spec.ts:249` |
| 33 | 97 | 關閉面板可能丟掉未存內容 | 已解決（已決定） | 同第 27 項：`spec-5-1-character-edit-fixed-params.md:26,96`（關掉面板直接丟掉、不問） |
| 34 | 100 | 把 doneMs、idleMs、errorHoldMs 加進設定 | 已解決 | `src/shared/settings.ts:124-128,237-239` |
| 35 | 103 | 已結束的 session 仍被評估 | 已解決 | `src/main/detection/sessions.ts:12-13,278-279` |
| 36 | 106 | 推測的 request 晚於 tool.end 才到 | 已解決 | `src/main/detection/reducer.ts:272-277` |
| 37 | 109 | Story 2.2 的推測部分 | 已解決 | `src/main/detection/inference.ts`、`src/shared/sources.ts:138-185`、`src/shared/settings.ts:134`；`sprint-status.yaml` 的 2-2 是 done |
| 38 | 112 | 補讀事件比即時事件晚到 | 仍然有效（部分解決） | 已處理：較舊的 `tool.start`、request 不再重開已結束的一輪（`src/main/detection/reducer.ts:18-25`）；transcript 還沒讀過的 session 不送狀態檔的事件（`src/main/detection/adapters/claude-code/status-merge.ts:39`）。沒處理：較舊的 `turn.start`（`reducer.ts:317-324`）、`session.meta`（`src/main/detection/sessions.ts:286-289`）不分補讀或即時 |
| 39 | 115 | 同步是一次性的 | 仍然有效 | `src/main/detection/sessions.ts:15-18,233-238,372-374`；資料夾後來才出現時照樣補讀、不再送 `sync.ready`（`src/main/detection/adapters/jsonl/log-adapter.ts:19-23`） |
| 40 | 118 | macOS 睡眠期間計時不前進 | 仍然有效（部分解決） | 程式已做：`src/main/detection/clock.ts:1-16`、`src/main/detection/detection.ts:478-494,568-578`。該項另外要求實機闔蓋確認：驗收文件沒有紀錄（搜尋無命中） |
| 41 | 121 | 擋掉轉接器送來的 inferred 事件 | 已解決 | `src/main/detection/sessions.ts:423`、`src/main/detection/reducer.ts:272-277` |
| 42 | 124 | 上一輪漏寫 turn.end 時，舊工具會被推測 | 仍然有效 | `src/main/detection/reducer.ts:317-324`（`turn.start` 不清工具）。要有真實紀錄才能確認 |
| 43 | 127 | 同步期限後才補讀到的 tool.start 被推測又撤回 | 仍然有效 | 跟第 39 項同一個原因；`src/main/detection/inference.ts:29-32` |
| 44 | 130 | 推測 approval 之後才到 exact 的 question | 仍然有效 | `src/main/detection/reducer.ts:372-380`（exact 的 question 不會關掉同 id 的推測 approval）、`:418`（approval 優先） |
| 45 | 133 | 能力表沒有「本來就跑很久的工具」清單 | 已解決 | `src/shared/sources.ts:146-154`、`src/main/detection/inference.ts:25-26` |
| 46 | 136 | 能力表沒有表達寫入延遲（cursor） | 已解決 | Story 2.7 改用「不推測的工具」清單處理：`src/shared/sources.ts:124-133,168-177`。還沒實機驗證的部分另記在第 65、66 項 |
| 47 | 139 | Story 2.3 的端到端測試 | 已解決 | `test/e2e/`（14 個 spec 檔）、`.github/workflows/ci.yml` 的 e2e job、`test/e2e/sandbox.spec.ts:469`。剩下的「preload 產物只 require electron」在第 9 項 |
| 48 | 142 | 第一次使用的引導（A9） | 重複（第 22、23 項） | A9 正在做 |
| 49 | 145 | 兩項同步問題改到 2.4 決定 | 重複（第 39、43 項的轉記） | 2.4 只決定不加「同步中」（`spec-2-4-claude-code-transcript.md:216`），其餘沒有決定 |
| 50 | 148 | 方塊角色空殼 | 已解決 | 已做（`spec-epic-2-demo-square-shell.md`），之後依第 52 項移除；右鍵選單在 `src/main/windows/menu.ts:273` |
| 51 | 151 | 系統匣「示範模式」勾選跟實際狀態不同步 | 已解決 | `src/main/windows/tray.ts:10-15,148-154`、`src/main/main.ts:706` |
| 52 | 154 | 真角色上畫布後移除示範方塊空殼 | 已解決 | `src/overlay/demo-square.ts` 已不存在；`src/overlay/pointer.ts` 與 `src/shared/ipc.ts:427,447` 的兩個通道保留 |
| 53 | 157 | adapters 沒有「同步中」狀態 | 已解決（決定不做） | `spec-2-4-claude-code-transcript.md:216`；`src/shared/sources.ts:216` |
| 54 | 160 | 「推測」標示與空狀態提示沒有渲染層測試 | 仍然有效 | e2e 沒有進「管理 session」頁（搜尋 `panelPageHash('sessions')`、「推測」無命中）。跟第 18 項同一類 |
| 55 | 163 | idleMs 不小於 sessionExpireMs | 已解決 | `src/shared/settings.ts:126,137-141`：`idleMs` 最大 60 分鐘，`sessionExpireMs` 最小 61 分鐘 |
| 56 | 166 | 兩者相等時示範 session 立刻逾時 | 已解決 | 同第 55 項 |
| 57 | 169 | 批准時狀態檔沒有樣本；批准與離場沒用真的工具看過 | 仍然有效 | 2026-12-24 改寫的項目。這次沒有另外核對程式 |
| 58 | 172 | Story 2.5 Codex CLI 轉接器 | 仍然有效 | `src/main/detection/adapters/` 沒有 `codex/`；`sprint-status.yaml:52` 是 backlog。第 1 項 session 正在做 |
| 59 | 175 | Story 2.6 本體 | 已解決 | `src/main/detection/adapters/gemini/`；`sprint-status.yaml` 的 2-6 是 done |
| 60 | 178 | 共用 JSONL 核心沒有防護回呼丟例外 | 已解決 | `src/main/detection/adapters/jsonl/source-calls.ts:19-31`、`reader.ts:136,221,242,253,262`、`log-adapter.ts:293` |
| 61 | 181 | Story 2.6 Gemini 轉接器本體 | 已解決 | 同第 59 項 |
| 62 | 184 | 架構文件還沒有 turn.reply | 已解決 | 架構文件 `:112,289-291` |
| 63 | 187 | 只補讀檔尾 2 MiB，之前的名稱與 session id 讀不到 | 仍然有效 | `src/main/detection/adapters/gemini/gemini.ts:39-41` 仍列為已知限制 |
| 64 | 190 | Gemini 的 error 一律結束這一輪 | 仍然有效 | `src/main/detection/adapters/gemini/translate.ts:54,355-359`。沒有新樣本 |
| 65 | 193 | Cursor 推測假設的寫入時機 | 仍然有效 | `epic-2-acceptance.md:91-92,104`：D5、D6 擱置 |
| 66 | 196 | Cursor 可能有不在清單裡的工具 | 仍然有效 | `src/shared/sources.ts:167-177`；`epic-2-acceptance.md:94,104`：D8 擱置 |
| 67 | 199 | watcher 跟住所有歷史資料夾 | 仍然有效 | `src/main/detection/adapters/jsonl/watcher.ts:199-221`：資料夾不看新舊 |
| 68 | 202 | 補讀到停在 step 中間時一直顯示推測的批准 | 仍然有效 | `src/main/detection/inference.ts:29-32` |
| 69 | 205 | 面板 React 層沒有自動測試（2.8） | 重複（第 18 項） | 同第 18 項 |
| 70 | 208 | 計時區的 React 層沒有自動測試（2.9） | 重複（第 18 項） | 同第 18 項 |
| 71 | 211 | Story 3.1 下半段 | 已解決 | `test/packs/contract-pack/`、`test/tooling/pack-literals.test.ts`、`docs/pack-api-v1.md` |
| 72 | 214 | particles.preset 收緊成清單 | 已解決 | `src/shared/pack-api/draw.ts:60`、`src/shared/pack-api/particles.ts:9` |
| 73 | 217 | 執行 draw 時要做的檢查 | 已解決 | `src/overlay/pack-host/draw-rules.ts:7-19,151,170,183,210`、`src/shared/constants.ts:377,384` |
| 74 | 220 | 移除清單與作者文件一致的測試 | 已解決 | `test/sandbox/lists-docs.test.ts:3,25-44`。殘留：`test/packs/contract-pack.test.ts:154` 的 `MISSING_GLOBALS` 仍是手寫的副本 |
| 75 | 223 | pack:// 的 spritesheet 圖與支援的欄位 | 已解決 | `src/main/packs/protocol.ts:9`、`src/shared/pack-api/spritesheet.ts:10-20,51-78` |
| 76 | 226 | 路徑安全：裝置名、只差大小寫、包 id | 已解決 | `src/shared/pack-api/manifest.ts:24-43,64-68,102-113,433-440`、`src/main/packs/archive.ts:193` |
| 77 | 229 | actorIdSchema 拒絕 `__proto__` | 已解決（原已標） | `src/shared/pack-api/messages.ts:26-32` |
| 78 | 232 | cursor 專案名稱檔的註解含系列名稱 | 仍然有效 | `src/main/detection/adapters/cursor/project-name.ts:6,15` 還在（最後一次改動是 `a28e06f`；`1f7e397` 沒動 `src/`）。後半句提到的 `characters/` 資料夾已不存在 |
| 79 | 235 | Story 3.2 下半段 | 已解決（原已標） | `src/main/packs/importer.ts`、`src/main/packs/launch-files.ts`、`src/panels/pack-import.ts` |
| 80 | 238 | 匯入檢查在 main thread 同步進行 | 已解決（原已標） | 原文寫明量測已做、問題延續到第 81 項 |
| 81 | 241 | 接近上限的匯入會卡住 main thread 2 秒以上 | 仍然有效 | `src/shared/constants.ts:59-81` 沒有入口大小上限；`src/main/` 沒有 `utilityProcess`、`worker_threads` |
| 82 | 244 | 選檔對話框不回來時匯入卡在讀取中 | 仍然有效 | `src/main/packs/importer.ts:224-244`：等 `chooseFile()`，沒有面板關閉時退回的處理 |
| 83 | 247 | Story 3.3 下半段 | 已解決 | `src/main/packs/export.ts`、`src/main/packs/remove.ts`、`package.json:67` |
| 84 | 250 | 角色包頁的勾選框沒有渲染測試 | 重複（第 18 項） | 同第 18 項 |
| 85 | 253 | 匯出狀態行、移除確認沒有渲染測試 | 重複（第 18 項） | 移除已有 e2e（`test/e2e/default-pack.spec.ts:201`），匯出沒有 |
| 86 | 256 | actor 指向找不到的包或角色 | 已解決 | `src/overlay/renderer/missing-log.ts:1-23` |
| 87 | 259 | Story 3.5 下半段 | 已解決 | `src/main/windows/environment.ts:334-371`、`test/e2e/sandbox.spec.ts:192-469`、`test/sandbox/lists-docs.test.ts` |
| 88 | 262 | 沙盒 CSP 要不要加 sandbox、frame-ancestors | 已解決（已決定） | `src/sandbox/csp.ts:14-17,36`；e2e `test/e2e/sandbox.spec.ts:277,316` |
| 89 | 265 | e2e 要斷言實際組出來的那條鏈 | 已解決 | `test/e2e/sandbox.spec.ts:192,244` |
| 90 | 268 | dev server 的放行規則沒有 e2e | 仍然有效 | e2e 只跑正式建置（`scripts/e2e-build.mjs:5-9`） |
| 91 | 271 | Story 3.6 中段 | 已解決 | `src/overlay/world/world.ts`、`src/overlay/renderer/pixi-stage.ts`；e2e `test/e2e/stage.spec.ts:359` |
| 92 | 274 | Story 3.6 下段 | 已解決 | `src/overlay/renderer/particles.ts`、`test/e2e/bitmap.spec.ts`、`test/e2e/stability.spec.ts` |
| 93 | 277 | jsonBytes 遇到 ImageBitmap 會回 null | 已解決 | `src/shared/draw-size.ts:7-25`；e2e `test/e2e/bitmap.spec.ts:552` |
| 94 | 280 | 角色排列不看工作區 | 已解決 | `src/shared/stage-view.ts:128-137`、`src/overlay/world/wander.ts:292-303`、`src/overlay/world/wander-stage.ts:281-286` |
| 95 | 283 | 同版本覆蓋安裝後 overlay 還是舊的 | 仍然有效 | `src/overlay/looks.ts:133-140`、`src/overlay/renderer/textures.ts:84-85` 仍只看版本；`src/overlay/pack-host/host.ts:1021-1029` 只會重啟已經停住的沙盒 |
| 96 | 286 | Story 3.6 下段之二 | 已解決 | `src/overlay/renderer/particles.ts`、`src/shared/pack-api/particles.ts:9` |
| 97 | 289 | Story 3.6 下之三 bitmap | 已解決 | `src/sandbox/worker-bootstrap.ts:732-749`；e2e `test/e2e/bitmap.spec.ts:502-787` |
| 98 | 292 | 包可以囤積 snapshot 的圖 | 仍然有效 | `src/sandbox/worker-bootstrap.ts:740-743` 只限每格每個 actor 一次，沒有留存上限 |
| 99 | 295 | 限制每個 actor 留著沒送出的圖 | 重複（第 98 項） | 同第 98 項 |
| 100 | 298 | 同版本重新匯入要不要即時重載 | 重複（第 95 項） | 同第 95 項 |
| 101 | 301 | Story 3.7 的 e2e 驗收 | 已解決 | `test/e2e/stage.spec.ts:539,613` |
| 102 | 304 | 佔位排除粒子的接線沒有測試 | 已解決 | `test/e2e/stage.spec.ts:613-654` |
| 103 | 307 | 佔位透明度用的 dtMs 沒有驗證 | 已解決 | `test/e2e/stage.spec.ts:675` |
| 104 | 310 | 佔位期間 bitmap 可能堆積記憶體 | 仍然有效（未驗證） | 沒有量測紀錄。`src/overlay/pack-host/host.ts`、`src/overlay/renderer/scene.ts` 沒有 `close()`，只有 `src/overlay/renderer/pixi-stage.ts:682` 有 |
| 105 | 313 | e2e 的 mapped 算法跟定案規則不一致 | 已解決 | `test/e2e/stage.spec.ts:373-376` |
| 106 | 316 | transcript 被刪時立刻結束 session | 仍然有效（等實機確認） | 程式：`src/main/detection/adapters/claude-code/status-merge.ts:21-22,388`；e2e `test/e2e/status-file.spec.ts:129`。該項自己寫明實機看過才關 |
| 107 | 319 | 名牌的圖層順序沒有測試 | 重複（第 132 項已涵蓋） | `src/overlay/main.ts:427` |
| 108 | 322 | Story 3.9（下）當掉偵測與自動重啟 | 已解決 | `src/main/packs/runtime-failures.ts`；e2e `test/e2e/crash.spec.ts:302`、`test/e2e/stuck.spec.ts:271` |
| 109 | 325 | 包更新後以原 actorId 重送沒有測試 | 仍然有效（部分解決） | 重建的路徑有了：`test/overlay/pack-host-draw.test.ts:1283`。換版本的路徑仍沒有：`test/overlay/pack-host.test.ts:1497-1532` |
| 110 | 328 | Story 3.9（下）第 4 次失敗的後果 | 已解決 | e2e `test/e2e/crash.spec.ts:302,335,358` |
| 111 | 331 | Story 3.9（中）的 e2e | 已解決 | `test/e2e/crash.spec.ts:302-358` |
| 112 | 334 | 卡死的 Worker 會不會真的停 | 已解決 | `test/e2e/stuck.spec.ts:271,332` |
| 113 | 337 | stage.* 洪水會不會讓包被判 draw-timeout | 仍然有效（等使用者決定） | `src/overlay/pack-host/host.ts:111-114` |
| 114 | 340 | 「執行失敗」提示沒有渲染測試 | 已解決 | `test/e2e/crash.spec.ts:335,358` |
| 115 | 343 | looks.ts 只以版本判斷外觀 | 重複（第 95 項） | `src/overlay/looks.ts:133-140` |
| 116 | 346 | 「管理 session」頁的工具列沒有測試 | 仍然有效 | e2e 沒有進這一頁（同第 54 項） |
| 117 | 349 | 「管理 session」頁的 e2e（做法筆記） | 重複（第 116 項） | 同第 116 項 |
| 118 | 352 | Story 5.1（下）遊走偏好 | 已解決 | `src/shared/settings.ts:82-88`；e2e `test/e2e/character-edit.spec.ts:156` |
| 119 | 355 | settings.json 沒有向前相容 | 仍然有效 | `src/shared/settings.ts:94`、`src/main/settings/store.ts:11-14` |
| 120 | 358 | 三份 manualPatch 沒有統一 | 仍然有效 | `test/panels/display-options.test.ts:176`、`test/panels/timing-fields.test.ts:334`、`test/panels/pack-list.test.ts:134`；共用的在 `test/helpers/manual-patch.ts:20` |
| 121 | 361 | 走路只有每秒 30 格 | 仍然有效 | `src/overlay/renderer/display.ts:25-26` |
| 122 | 364 | README 現況表寫沒有程式碼 | 已解決 | `README.md:9`。跟第 7 項是同一處 |
| 123 | 367 | 狀態廣播 state-broadcast | 已解決 | `src/overlay/pack-host/broadcast.ts:46`；`sprint-status.yaml:78` |
| 124 | 370 | 規劃文件還是 4.5 之前的設計 | 已解決 | 架構文件 `:231`；`epics.md:840,869` |
| 125 | 373 | 上面兩條 4.5 的項目已處理 | 重複（第 123、124 項的結案轉記） | 同第 123、124 項 |
| 126 | 376 | 1.1 的包在真沙盒收到事件的 e2e | 已解決 | `test/e2e/stage.spec.ts:128,173,608`、`test/e2e/pair.spec.ts:212` |
| 127 | 379 | 指向的互動（新 story） | 已解決 | `sprint-status.yaml:80`、`docs/pack-api-v1.md:655` |
| 128 | 382 | 上面那條已處理 | 重複（第 127 項的結案轉記） | 同第 127 項 |
| 129 | 385 | Epic 2 回顧 AV3 剩下的小重複 | 仍然有效 | `compareKeys` 三份（`src/main/settings/characters.ts:172`、`src/main/settings/store.ts:141`、`src/main/pool/store.ts:248`）；`failedFields` 三份（`src/main/packs/store.ts:234`、`src/main/pool/store.ts:357`、`src/main/detection/sessions.ts:158`）；`same` 兩份（`src/main/windows/stage-sources.ts:53`、`src/main/detection/detection.ts:132`）；面板「送出中」分散在 `src/panels/` 六個檔；認示範 session 有兩種寫法（`src/main/pool/assign.ts:139-140`、`src/main/detection/detection.ts:529`） |
| 130 | 388 | 過期的 session 只寫一筆標題就重新出現 | 仍然有效（部分解決） | 只有 `session.meta` 仍會建立 session（`src/main/detection/reducer.ts:90-94`）。Claude Code 讀得到狀態檔時，程式已結束的 session 不會被標題叫回（`src/main/detection/adapters/claude-code/status-merge.ts:21-25`） |
| 131 | 391 | bmad-build.toml 的過時提醒 | 過時 | `_bmad/` 已不存在 |
| 132 | 394 | 圖層順序「角色→飛行物件→名牌」沒有測試 | 仍然有效 | `src/overlay/main.ts:427`；`src/overlay/`、`test/overlay/` 沒有鎖順序的函式或測試 |
| 133 | 397 | 預設角色包沒有更新或重新安裝的做法 | 仍然有效 | `src/main/packs/default-pack.ts:7-12` |
| 134 | 400 | 睡著的小人停在原地睡 | 仍然有效（暫停） | `resources/default-pack/default-buddies/entry.js` 沒有 `hold`。使用者 2026-12-18 決定先停做小人 |
| 135 | 403 | SPEC 與 store.ts 檔頭還是舊說法 | 仍然有效 | `_bmad-output/specs/spec-ai-watchdog-pet-stage/SPEC.md:72`、`src/main/packs/store.ts:2-3` |
| 136 | 406 | 作者文件補上 Story 4.11 | 已解決（原已標） | `docs/pack-api-v1.md:491,655` |
| 137 | 409 | 4.10 留給 4.7 的 e2e 已處理 | 重複（第 126 項的結案轉記） | 同第 126 項 |
| 138 | 412 | 狀態檔改了檔名規則時，健康仍是正常 | 仍然有效 | 2026-12-24 新增。這次沒有另外核對程式 |
| 139 | 415 | 等批准時主對話先寫了一輪結束 | 仍然有效 | 2026-12-24 新增。這次沒有另外核對程式 |
| 140 | 418 | 等待超過逾時後，回來顯示的狀態不對 | 仍然有效 | 2026-12-24 新增。這次沒有另外核對程式 |

## 仍然有效的 52 項，依模組

| 模組 | 項 | 項數 |
|---|---|---|
| 偵測 | 38、39、40、42、43、44、57、58、63、64、65、66、67、68、78、106、130、138、139、140 | 20 |
| 角色包（匯入、內建包） | 81、82、95、133、134、135 | 6 |
| 沙盒與包的執行 | 98、104、109、113 | 4 |
| 舞台繪圖 | 121、132 | 2 |
| 視窗、選單列 | 14、17、20、22、23、26、28、29 | 8 |
| 面板與設定 | 18、54、116、119 | 4 |
| 建置、CI、測試工具、文件 | 1、5、8、9、12、90、120、129 | 8 |

## 重複的 14 項

| 重複的項 | 主項 | 它獨有、要留在主項的內容 |
|---|---|---|
| 48 | 22、23 | 「A9」這個代號；它是從 Story 2.3 拆出來的 |
| 49 | 39、43 | 2.3 只有示範轉接器所以遇不到；2.4 只決定不加「同步中」 |
| 69 | 18 | 2.8：狀態的 class、標記、按鈕停用、點擊與錯誤區 |
| 70 | 18 | 2.9：沒存到的提示、已儲存與錯誤的 `role`、成功後清草稿、送出中停用 |
| 84 | 18 | 3.3 上：勾選框受控、送出中 `disabled`、`baseRev` 用 settings 的 rev |
| 85 | 18 | 3.3 下：匯出狀態行、匯出中停用、移除確認區 |
| 99 | 98 | 具體做法：每個 actor 最多留 4 張，再拍就關掉最舊的 |
| 100 | 95 | 暫時的做法（重新匯入時版本號加 1）；要動到的檔案清單 |
| 107 | 132 | 沒有（132 已寫明可以一起處理） |
| 115 | 95 | main 端已會重讀 manifest，overlay 沒有；可能因此再判 `draw-timeout` |
| 117 | 116 | 整段做法筆記（怎麼點、怎麼換頁、怎麼定位列） |
| 125 | 123、124 | `sprint-status.yaml` 的 key 沿用舊標題那段提醒 |
| 128 | 127 | 沒有 |
| 137 | 126 | 沒有 |

## 相關但不算重複（建議排在一起，不合併）

- 5 與 12：main 與 preload 共用 tsconfig。
- 14 與 17：啟動時的兩次偶發觀察。
- 39 與 43：同步期限只算一次的兩種後果。
- 18、54、116：面板渲染層與面板操作的測試缺口。
- 57 與 106：都等用真的 Claude Code 看離場。
- 98 與 104：snapshot 圖佔用的記憶體。
- 20 與 26：都要 Windows 實機。

## 標成已解決、但留有尾巴的 3 項

| # | 尾巴 | 目前記在哪 |
|---|---|---|
| 47 | preload 產物只 require `electron` 的檢查沒有做 | 第 9 項（仍然有效） |
| 74 | `test/packs/contract-pack.test.ts:154` 的 `MISSING_GLOBALS` 仍是手寫副本，跟 `src/sandbox` 的清單沒有測試綁住 | 沒有另外的項目 |
| 46 | cursor 的不推測清單沒有實機驗證 | 第 65、66 項（仍然有效） |
