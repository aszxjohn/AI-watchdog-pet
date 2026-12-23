---
title: 'Epic 4、5 收尾（回顧行動項目 D1、D3～D6）'
type: 'bugfix'
created: '2026-12-22'
baseline_commit: 'a60a6787c211880cabf4e1e1d4cb9cbfb5530ae8'
status: 'done'
user_preview: approved
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 4、5 回顧找到七個跨 story 的問題（S1～S7）與過時的文件；六個舞台功能使用者沒有真的看過畫面，因為預覽步驟太多，預覽包每次都沒上台。

**Approach:** 預覽改成一行指令、七個問題各自修正、補文件，合成一個收尾（使用者 2026-12-22 決定）。最後使用者用新指令一次補看六個功能。

**Decisions（使用者 2026-12-22）：**
- S5：值改掉就重新上台。放棄修改、換別的值或存了新值後，清掉那個包的當掉紀錄，讓它再試一次。
- API 1.1 在第一次發行時凍結：發行前加的都算 1.1，發行後再加就升 1.2。

## Boundaries & Constraints

**Always:**
- 預覽指令 `npm run preview -- <a.awpet> [<b.awpet> …]`：
  - 用暫存的 HOME 與 userData 跑正式建置，只裝那一個包（不裝預設小人），放 4 個假 session，讓它們輪流在「思考中」與「做完／休息中」之間切換，錯開時間。看完結束 app 就刪掉暫存資料夾。
  - 給多個包時一個接一個：結束目前的 app 就開下一個，終端機印出「第 n/N 個：檔名」。
  - 不碰使用者真的資料，不需要先關掉平常在跑的桌寵。
  - 假 session 與啟動方式跟 e2e 共用同一份程式，不另抄一份。
- S6：沒有任何包時開了示範模式，之後匯入的包直接上台，用記住的示範角色；沒有就用清單第一隻，不跳選單。
- S7：示範模式或預覽開著時，「管理 session」的說明改成：「示範模式開著：畫面上只有示範的角色，session 的角色先收起來。結束示範或預覽就恢復。」
- log 只寫包 id、版本與計數，不寫參數的值。

**Never:**
- 不改 3.9 的其他規則：一樣第 4 次當掉才下台，重新匯入或移除照舊清掉。
- 不拆 `App.tsx`、`character-edit.ts`、`wander.ts`（D7、D8 另外做）。
- 不升 `PACK_API_VERSION`、不改任何訊息或 manifest 的格式。
- 不動預設小人。

## I/O & Edge-Case Matrix

| 情境 | 輸入／狀態 | 預期 |
|---|---|---|
| S1 換版本 | 舊版本的包用 `stage.move(id, null)` 停掉狀態的循環，之後換成新版本（角色正被捏著也一樣） | 新版本上台後，狀態沒變也從頭循環 |
| S2 衝刺中被打 | 角色一個 tick 內整個越過飛行物件 | 打中，送一次 `hit`；路上最先碰到的那隻算 |
| S2 站著不動 | 角色沒有移動 | 結果跟現在一樣 |
| S3 走回最後一刻叫招式 | 走回停留點結束的那個 tick 又叫招式 | 招式跑完走回後，面向是出發前的方向 |
| S4 捏著時狀態來回變 | 循環被包停掉；捏起來；狀態 A→B→A；放下 | 放下後先停一段時間，循環從頭跑 |
| S5 放棄修改 | 預覽中的值讓包當掉 4 次，包下台；使用者放棄修改或結束預覽 | 當掉紀錄清掉，包重新上台，真的 session 也分得到它的角色 |
| S5 換值、存檔 | 同上，改成別的值，或存了新的值 | 清掉再試；新的值又當掉 4 次就再下台 |
| S5 值沒變 | 用已存的值當掉 4 次，沒有任何值改變 | 維持下台（照 3.9） |
| S5 別的包 | A 包的值改變 | B 包的紀錄不動 |
| S6 空的示範模式 | 沒有包 → 開示範模式 → 匯入一個包 | 那個包的角色直接上台 |
| S7 說明 | 示範模式或預覽開著／關著 | 新的說明／照舊 |
| 預覽指令 | 一個包 | 開機後自動上台的只有這個包的角色，共 4 隻 |
| 預覽指令參數錯 | 沒給檔案或檔案不存在 | 印一行說明，不啟動 app，結束碼非 0 |

</frozen-after-approval>

## Code Map

**第 1 層：舞台（S1～S4）**
- `src/overlay/world/wander.ts`
  - `stop(actorId)`（約 1290）：先清 `stateMoveStopped`，要在 `held` 的提早返回之前。它只由 `wander-stage.ts` 的 `onSandboxGone`（約 435）呼叫。
  - `startMove`（約 823）：`atPlace` 成立且 `walker.leg.kind !== 'return'` 才更新 `placeFacing`。
  - `update`（約 1037）：`noteState` 移到 `walker.held` 分支之前。捏著時 `leg` 不會是 `move`，所以不影響拖曳。
- `src/overlay/world/projectiles.ts`：`firstMet`（約 236）用 `entryOf(flight.swept, to, hitbox)`。改成相對位移：記住每隻角色上一個 `step` 的命中範圍中心，把線段起點加上這個 tick 的位移。沒有上一筆（剛進場）時位移算 0。離場的紀錄要清掉。發射後的第一個 tick 一樣用整段位移，誤差不到一個 tick。
- 測試：`test/overlay/` 的 `wander.test.ts`、`projectiles.test.ts`、`wander-stage.test.ts`。

**第 2 層：main 與面板（S5～S7）**
- `src/main/packs/store.ts`：當掉紀錄在 `failures`（約 523），`save` 裡已有清除與 log 的寫法。新增 `clearFailures(packId)`，沒有紀錄時什麼都不做；有標記時才 `changed()`。
- `src/main/settings/characters.ts`：每隻角色的有效值，`get()`／`onChange()`。`src/main/pool/demo-mode.ts` 的 `section`：預覽中的值（`demo.preview`）。
- 新的小模組放 `src/main/packs/`，跟 `runtime-failures.ts` 並排：看這兩個來源，某個包的有效值（存檔的加上預覽的，固定參數與包參數都算）跟上次不同就清那個包。包重新匯入造成的變化照 `save` 原本的規則。`main.ts` 約 408 之後接上，包在 `stageView.batch` 裡。
- overlay 端不用改：`pack-host/host.ts` 的 `followMark`（607）看到標記消失會重建沙盒。
- `src/main/pool/demo-mode.ts`：`watch()`（約 483）的 `packs.onChange` 只處理 `inUse !== null`；加上 `on && inUse === null` 且清單不是空的時候 `show(...)`，狀態不變。
- `src/panels/session-rows.ts`：`lockNoteText`（155）、`sessionToolbar`（406）；呼叫端在 `App.tsx:600`，StageView 的 `demo.on` 已有。
- 測試：`test/main/` 的 packs、demo-mode 測試，`test/panels/session-rows.test.ts`。

**第 3 層：預覽指令**
- `test/e2e/helpers.ts`：`makeDirs`（預設就不裝預設小人）、`writeClaudeSession`、`appendClaudeRecord`（`prompt` → 思考中、`answer` → 做完）、`launchStage`、`closeStage`、`removeDirs`。
- `scripts/e2e-build.mjs`：正式建置，寫到 `.vite/`；同一個 checkout 有 `npm start` 在跑時不能用，指令要寫明。
- Playwright 以 CommonJS 載入 helpers（用了 `__dirname`），Node 不能直接 import 沒有副檔名的 TS 路徑。可以用獨立的 Playwright 設定檔當執行器，只要 `npm run e2e` 與 vitest 都不會撿到它。
- 單一實例鎖跟著 userData 走，所以不會跟平常的桌寵衝突。

**第 4 層：文件**
- `docs/pack-api-v1.md`：第 7 節 `events[]` 的 `interact`、8.2 的 `stage.interact`（定案）一段、8.4 的頻率、第 9 節「目前只實作了」、第 11 節已定案清單。內容照 `src/shared/pack-api/messages.ts:211-238`、`stage.ts:103-119`、`constants.ts:527-535` 與 `spec-4-11-targeted-interact.md` 的凍結段。`docs/pack-api-v1.md:692` 的「不會穿過去」修好後成立，不用改。
- `README.md:9`：`main` 列改成現況，加開發入口（`npm ci`、`npm start`、`npm run preview`）。
- `epics.md:36,39,42,784,816,829,923,1003,1016,1116`、`SPEC.md:32,53,60,65`、`ARCHITECTURE-SPINE.md:139,179,186,196,219,451-452`：照回顧 R3～R5 改成現況，標「2026-12-22 收尾更新」。
- `_bmad/custom/bmad-build.toml`：加一條，寫規格前用 story 編號搜尋延後清單（D6）。

## Tasks & Acceptance

**Execution:**
- [x] 第 1 層 -- 修 S1～S4，矩陣各列有測試
- [x] 第 2 層 -- 修 S5～S7，矩陣各列有測試
- [x] 第 3 層 -- `package.json` 加 `preview`，寫執行器；參數檢查有測試
- [x] 第 4 層 -- 補作者文件、README、規劃文件、流程規則
- [x] `CODEMAP.md` -- `npm run codemap`

**Acceptance Criteria:**
- Given 任一個預覽包，when 使用者跑 `npm run preview -- <包>`，then 不用再按任何東西，畫面上就只有那個包的角色，而且狀態會自己變。
- Given 六個預覽包一次給，when 使用者結束目前的 app，then 下一個包自動開啟，直到看完。
- Given 只看 `docs/pack-api-v1.md`，when 包作者想做指定對象的互動，then 找得到怎麼叫、誰會收到、限制是什麼。

## Implementation Notes

**第 1 層（2026-12-22）：** S1～S4 照 Code Map 修好。S2 算的是角色的任何位移，所以被使用者快速拖過飛行物件也會被打中。S3：最後一刻叫的招式如果結束時就在停留點，照 `docs/pack-api-v1.md:367` 不改面向。

**第 2 層（2026-12-22）：** S5～S7 修好，新模組 `src/main/packs/value-changes.ts`。
- `demo-mode.ts` 的 `turnOff` 改成先結束預覽、再把舞台還給 session：否則包還是「失敗」時就重新分配，session 拿不回自己的角色。
- `packIdOf` 從 `overlay/pack-host/rules.ts` 搬到 `src/shared/packs.ts`（main 不能 import overlay），`rules.ts` 照樣匯出。
- 「加入池子」也是固定參數，改它也會讓當掉的包再試一次。
- 「角色包」頁的恢復說明改成「改掉它的參數、重新匯入或重新啟動 app 後恢復」。

**第 4 層要一起補的（來自前兩層）：**
- `docs/pack-api-v1.md:766` 只寫「重新匯入或移除」會清掉失敗標記與次數，補上「角色的值改變（含編輯頁的預覽）」。
- `docs/pack-api-v1.md:291`、`:714`：`stage.move(id, null)` 停掉的循環，除了狀態改變，沙盒重建（換版本或失敗重來）後也會從頭跑。

**第 3 層（2026-12-22）：** `scripts/preview.mjs` 檢查參數、建置、叫 Playwright 跑 `scripts/preview/show.ts`；假 session 與啟動都用 `test/e2e/helpers.ts`。
- 狀態輪流是「思考中 → 做完了 → 等你回覆」。「休息中」最短也要 1 分鐘沒動靜才會出現，所以預覽看不到。
- 每個包看完後，終端機印「有上台／沒有上台，執行失敗 n 次」，因為運行紀錄跟著暫存資料夾刪掉，事後查不到。
- 矩陣「預覽指令：一個包」沒有自動測試：實作時實際開過 4.12 一個包、4.6 與 4.7 兩個包，台上各只有自己的 4 隻。Windows、Linux 沒有試過。
- 4.8、4.9、4.11 的預覽包沒有開視窗，用拋棄式測試把六個包各跑 1,800 個 `frame`，`draw` 與 `stage.*` 都通過舞台的 schema。

**第 4 層（2026-12-22）：** 照 Code Map 補完；同樣過時的 FR6、FR 對照表、Epic 4／5 簡介、Story 5.3、`glossary.md` 也一起改了。

**交接（2026-12-22）：換 session，流程改用 `dev-workflow`。**
- 目前階段：等同 Phase 4 的「看成品」，等使用者說方向對不對。規格與計畫就是本檔，不另開 `workflow-records/`；審查、簽收、交付的結果也寫在本檔。
- 使用者 2026-12-22 用 `npm run preview` 看六個包。終端機紀錄：第 1～4 個有上台、執行失敗 0 次；寫這段時正在看第 5 個（4.11），第 6 個（4.12）還沒開。使用者還沒說方向對不對。
- main 多了 `78af76a`（移除 BMAD）。本 worktree 還在 `a60a678`，要先 `git merge main`；重疊的兩個檔案已先還原成 `a60a678` 的內容，合併不會衝突：
  - `README.md`：`main` 那列新版已寫對。「開發」指令表（`npm ci`、`npm start`、`npm run preview`）要在合併後加回去，放在新版的「開發方式」一節，全文在 repo 外的 `~/tools/gundam-pet-notes/closeout-readme-section.md`。
  - `_bmad/custom/bmad-build.toml`：已從 main 刪除，不用補。D6 由 `dev-workflow` Phase 0 第 3 步（搜尋延後清單）做到。
- 流程檔可以跟著改的（改流程要先問使用者）：`phase4-implement.md` 的「看成品」可以寫明用 `npm run preview`，不必先關掉平常的桌寵，也不必查運行紀錄，看終端機印的「有上台／沒有上台」。

**看成品（2026-12-22）：** 使用者選「A 方向對」。
- 第 1～4 個：終端機印「有上台，執行失敗 0 次」。
- 第 5（4.11）、第 6（4.12）個：使用者有跑，但沒注意終端機印什麼，所以有沒有上台、有沒有失敗**未確認**。
- 2026-12-22 使用者已把 `main`（`0864a2d`）合進本 worktree；README 指令表已加回。
- 2026-12-23 使用者決定：需要他動手的測試最後一次做完，先把其他部分完成。
- 2026-12-23 使用者重跑第 5、6 個預覽包（審查修正之後）：兩個都「有上台，執行失敗 0 次」。兩個加起來開了約 14 秒，看得很短。
- 2026-12-23 已 commit、合併、push（`4ca249b`）。main CI run 51238324247：check Windows、check macOS、e2e Windows 成功；e2e macOS 沒排到機器（「not acquired by Runner」），沒有執行任何步驟。
- 4.7 與 Epic 4 已標 done：依據是前一次 main CI（`0864a2d`，run 50994461004）四項全綠，它包含 4.7。本收尾的改動不在那一次裡。
- 2026-12-23 又 push `55301a6`（只改文件）。main CI run 51258370957：check Windows、e2e Windows 成功；check macOS、e2e macOS 沒排到機器，沒有執行任何步驟。
- 使用者 2026-12-23 決定：沒排到機器的先當通過，結案。所以本收尾的改動**沒有在 CI 的 macOS e2e 跑過**；替代證據是使用者在自己的 Mac 上跑 `npm run e2e`，54 個通過。check macOS 在 `4ca249b`（程式相同）通過。之後的 main CI 若 macOS e2e 失敗，要回頭查這次的改動。
- 目前階段：完成。

## Spec Change Log

## Review Triage Log

2026-12-22 兩個獨立審查（A 正確性、B 接縫與安全），沒有嚴重或高。2026-12-23 逐條回程式核對後處理：

| # | 來源 | 嚴重度 | 發現 | 處理 |
|---|---|---|---|---|
| 1 | A1、B1 | 中 | S2：換螢幕、工作區改變時舞台把角色挪走，會誤判成打中路上的飛行物件 | 修：`wander-stage.ts` 的 `moveOn` 遇到畫布或遊走範圍跟上一個 tick 不同，叫 `projectiles.forgetPlaces()`，那個 tick 的位移算 0。有測試，拿掉那行會失敗 |
| 2 | A2 | 中 | S2：`hitbox` 左右不對稱的角色原地轉身，可能誤判被打中 | 修：位移改用角色的位置（原點），不用命中範圍中心。跟 Code Map 的寫法不同，情境表的結果不變。有測試 |
| 3 | A5 | 低 | S6：自動上台會蓋掉使用者記住、但包暫時不在的示範角色 | 修：原本沒有記住任何角色時才記住。有測試 |
| 4 | A4 | 低 | 作者文件沒寫角色自己的移動也算進打中 | 修：`docs/pack-api-v1.md` 的「打中」 |
| 5 | B2 | 低 | 預覽被強制結束時暫存資料夾留著 | 修：資料夾裡記程序 id，下次預覽開始時清掉程序都已結束的。這版之前留下的沒有記號，不會自動清。有測試 |
| 6 | B4 | 低 | 預覽開著時跑 e2e 或另一個預覽，會動到共用的 `.vite/` | 修：說明與 README 補上 |
| 7 | B5 | 低 | 建置途中按 Ctrl+C 會留下 `awp-e2e-package-*`（本來就有） | 記進延後清單 |
| 8 | B3 | 低 | 關掉當掉角色的「加入池子」時，同一批裡會先分配它再換掉 | 不修：最後的畫面正確，只有出場次數多算 1 |
| 9 | A3 | 低 | `_bmad/render/` 是未追蹤的產生檔，內容有本機路徑 | commit 逐檔加入，不含它；要不要刪由使用者決定 |

**規格與程式雙向對照（2026-12-23）：**
- 規格 → 程式：S1 `wander.ts` 的 `stop`；S2 `projectiles.ts` 的 `movedOf`／`firstMet`；S3 `startMove`；S4 `update` 開頭的 `noteState`；S5 `value-changes.ts` 與 `store.ts` 的 `clearFailures`；S6 `demo-mode.ts` 的 `watch`；S7 `session-rows.ts` 的 `DEMO_ON_NOTE`；預覽 `scripts/preview.mjs`、`scripts/preview/show.ts`。沒有漏做。
- 程式 → 規格：新增的匯出都對得回上面各項；沒有新的 IPC 通道、設定欄位或套件，`PACK_API_VERSION` 沒動。規格外只多了上表第 3、5 項。

## 簽收（Phase 6，2026-12-23）

「自動測試」都是 2026-12-23 實際執行通過，測試名稱以情境編號開頭。S1～S7 的修正使用者沒有在畫面上逐一看過，看的是六個功能的預覽包，而且是在審查修正之前。

| 需求 | 證據 | 結果 |
|---|---|---|
| S1 換版本 | `wander.test.ts` 2 個、`wander-stage.test.ts` 1 個 | 自動測試通過，沒有實際看過 |
| S2 衝刺中被打 | `projectiles.test.ts` 2 個、`wander-stage.test.ts` 2 個 | 自動測試通過，沒有實際看過 |
| S2 站著不動 | `projectiles.test.ts` 2 個 | 自動測試通過，沒有實際看過 |
| S3 走回最後一刻叫招式 | `wander.test.ts` 1 個 | 自動測試通過，沒有實際看過 |
| S4 捏著時狀態來回變 | `wander.test.ts` 1 個 | 自動測試通過，沒有實際看過 |
| S5 放棄修改 | `settings-patch-batch.test.ts` 2 個 | 自動測試通過，沒有實際看過 |
| S5 換值、存檔 | `settings-patch-batch.test.ts` 1 個、`packs-value-changes.test.ts` 1 個 | 自動測試通過，沒有實際看過 |
| S5 值沒變 | `settings-patch-batch.test.ts` 1 個 | 自動測試通過，沒有實際看過 |
| S5 別的包 | `packs-value-changes.test.ts` 1 個（log 不含值也在這裡驗） | 自動測試通過 |
| S6 空的示範模式 | `pool-demo-mode.test.ts` 3 個 | 自動測試通過，沒有實際看過 |
| S7 說明 | `session-rows.test.ts` 1 個，文字與規格相同 | 自動測試通過，沒有實際看過 |
| 預覽指令：一個包、只有它的 4 隻 | 使用者 2026-12-22 實際跑過；第 1～4 個終端機印「有上台，執行失敗 0 次」 | 通過；第 5、6 個 2026-12-23 也是「有上台，執行失敗 0 次」 |
| 預覽指令參數錯 | `preview.test.ts` 2 個 | 通過 |
| 驗收 1：不用再按東西，狀態自己變 | 同「預覽指令」 | 通過 |
| 驗收 2：六個包一次給，一個接一個開 | 使用者 2026-12-22 跑過，第 1～4 個有終端機紀錄；2026-12-23 第 5、6 個一次給，第一個結束後第二個自動開 | 通過 |
| 驗收 3：只看作者文件就會做指定對象的互動 | `docs/pack-api-v1.md` 第 7 節、8.2「`stage.interact`（定案）」（怎麼叫、誰會收到、限制、範例）；審查 A 逐項對過程式的 schema 與常數 | 通過 |

- **Never 都沒動到：** `resources/`（預設小人）、`src/shared/pack-api/`（版號、訊息、manifest 格式）的 `git diff` 是空的；`App.tsx` 只改一行，`character-edit.ts` 沒動；第 4 次當掉才下台的規則沒改。
- **延後清單帶進來的：** 4.11 的作者文件、1.1 的 README 說明，兩條都已標「已解決」。
- **沒有驗證的：** Windows、Linux 的預覽沒有試過；S1～S7 沒有在畫面上逐一看過（已告訴使用者）。

## Verification

**Commands:**
- 審查前：改到的測試檔與 `npm run typecheck`
- 使用者核准方向、審查完成後：`npx vitest run --reporter=dot`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npm run e2e`

**Manual checks:**
- 使用者用 `npm run preview` 補看 4.6、4.7、4.8、4.9、4.11、4.12（回顧 D2）。

**結果（2026-12-23，審查修正之後）：**
- `npx vitest run --reporter=dot`：137 個檔案、6716 個測試通過，2 個跳過
- `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`：通過（lint 第一次有 4 個檔案要排版，`lint:fix` 後通過）
- `npm run e2e`：54 個通過（2.2 分鐘，使用者執行）

## 完成摘要（Phase 7，2026-12-23）

- **做了什麼：** 一行指令的預覽（D1）、舞台與面板的七個接縫問題（D3、D4）、作者文件與規劃文件（D5）；D6 由 `dev-workflow` Phase 0 做到；D2 六個預覽包都有上台。
- **剩下的風險：** 見簽收表的「沒有驗證的」；另有一條記進延後清單（建置途中 Ctrl+C 的暫存資料夾）。
