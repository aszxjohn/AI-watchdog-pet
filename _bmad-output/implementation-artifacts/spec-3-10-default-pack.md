---
title: 'Story 3.10 預設角色包'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: 'b1ab482c831ebf8b1c2c8c9bf71603931067ea83'
route: 'dispatch'
user_preview: 'approved'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** app 沒有隨附角色包，剛裝好時沒有角色可用；使用者現在看到的「長條」其實是契約測試包的探針。使用者 2026-12-16：「剛剛你用來測試射擊互動的小人頗不錯 可以把長條 預設角色取代了」。

**Approach:** 把 4.6 預覽包的小人做成正式的角色包「膠囊小人」（小藍、小綠、小黃，8 種狀態都有表情和動作），放進 repo、打包進 app，第一次啟動時走原本的檢查與安裝流程自動裝一次。

**來源:** `epics.md` Story 3.10。使用者不在，spec 由 C 線依授權代為核准；代決的事列在「使用者不在時代決的事」。

## Boundaries & Constraints

**Always:**
- 只自動裝一次：用 `userData/packs/default-pack.json` 當記號，**檔案存在就算裝過**，不讀內容。安裝成功，或發現使用者已經自己裝了同一包，才寫記號。
- 走 `inspectPack` + `installPack`，安裝包在 `stageView.batch` 裡，跟匯入一樣；不經過 importer，所以角色包頁不會冒出「已安裝」的結果訊息。
- 自動安裝絕不擋啟動、不丟例外、不 reject；失敗只記一行 error，不寫記號，下次啟動再試。log 只有代碼與包 id，沒有路徑。
- 包用 API 1.1、`projectiles` 用字串寫法、`stage.fire` 同時帶 `from`、`target`、`object`，這樣 4.6 合併前後都能跑。
- 包自己守住舞台的上限：一則 `draw` 最多 256 個指令、16 個發射器、64 KiB，角色再多也不超過。
- `src/` 不寫死預設角色包的 id 或角色名（id 從 manifest 來）。

**Never:** 不改契約測試包；不自動移除或停用使用者已裝的任何包；不做預設包的自動更新；不動 `src/overlay/`、`docs/pack-api-v1.md`、`src/main/packs/store.ts`、`src/main/persist/`、`src/main/settings/`、`src/main/pool/`（其他線正在改）；不加任何套件；不寫真實作品或角色名稱。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 第一次啟動 | 沒有記號、沒有任何包 | 裝好預設包、寫記號 | N/A |
| 舊使用者 | 沒有記號、已有其他包 | 預設包也裝好，原本的包與檔案不變 | N/A |
| 移除後再啟動 | 有記號、包不在 | 什麼都不做，不讀內建檔 | N/A |
| 自己裝過同一包 | 沒有記號、同 id 已安裝（任何版本） | 不覆蓋，只寫記號 | N/A |
| 安裝失敗 | 內建檔讀不到、檢查不過、或寫不進去 | 沒有包、沒有記號；下次啟動會再試並成功 | 一行 error，app 照常 |
| 記號寫不進去 | 安裝成功、寫記號丟例外 | 包留著可用；下次啟動補上記號 | 一行 error |
| 角色很多 | 60 個 actor 同時 `error` | `draw` 仍合法，每隻都至少畫身體與臉 | 少畫道具與手腳 |
| 舞台沒有 `hit` | 從沒收到 `hit`，或收到不認得的事件 | 照常演出 | 忽略 |

</frozen-after-approval>

## 使用者不在時代決的事

授權：使用者 2026-12-16 說「今天晚上八點前 你都可以自主推進進度 無需問我」。以下都可以改，改的地方列在最後一欄。

| # | 題目 | 選了什麼 | 為什麼 | 要改的話 |
|---|------|----------|--------|----------|
| 1 | spec 核准、要不要拆 | 代為核准、不拆 | 只有包沒有自動安裝，或反過來，使用者都看不到效果 | -- |
| 2 | 包名與角色名 | 「膠囊小人」；小藍、小綠、小黃 | 中性、一看就知道是哪隻 | `resources/default-pack/default-buddies/manifest.json` 的 `name`（`id` 定了就別改） |
| 3 | 放哪裡 | `resources/default-pack/default-buddies/` | `packs/`、`assets/`、`characters/` 等資料夾本機設定成不進 git | -- |
| 4 | 8 種狀態長什麼樣 | 揮手、托下巴＋「…」、敲筆電、舉「！」牌、歪頭＋「？」、跳起來撒彩紙、坐著睡、流汗冒煙 | 不看名牌也分得出來 | `entry.js` 的 `STATES`；圖在 `scripts/gen-default-pack.mjs` |
| 5 | 丟什麼、多常丟 | 紙飛機；做完工作時三分之一機率，整包最快一分鐘一個 | 預覽包每 2 秒一次太吵 | `entry.js` 的 `THROW_*`；使用者可逐角色關掉「做完工作時偶爾丟紙飛機」 |
| 6 | 靠近時的反應 | 小跳一下、頭邊冒愛心，同一隻 8 秒內最多一次；不看對方是誰 | 有反應但不會一直跳 | `entry.js` 的 `GREET_*` |
| 7 | 自動安裝要不要跳通知 | 不跳，直接出現在角色包頁 | 使用者打開就看到角色，不用多一則訊息 | `src/main/packs/default-pack.ts` |
| 8 | app 之後附了新版小人、或移除後想裝回來怎麼辦 | 這次不自動更新，只在記號裡留下當時裝的版本 | 使用者沒提；自動換版要先決定會不會蓋掉他自己匯入的版本 | 另開 story |
| 9 | 記號放哪裡 | `userData/packs/default-pack.json`，不放 `settings.json` 或 `index.json` | 那兩個檔的程式 B7 正在改；整個 `packs` 資料夾被刪掉時，重新裝一次也合理 | `src/main/packs/default-pack.ts` |
| 10 | 睡覺時會不會走動 | 停著時坐著睡；遊走時閉著眼走 | 停住要靠 4.8 的 `stage.hold`，還沒合併 | 4.8 合併後在 `entry.js` 的 `idle` 加 `stage.hold` |
| 11 | 使用者預覽 | 先做審查與測試，預覽留到明天 | 使用者不在；預覽後要改就走「小改」 | -- |

## Code Map

**已完成（規劃時先畫好，給使用者看過對照圖）**
- `resources/default-pack/default-buddies/` -- 包本體：`manifest.json`、`entry.js`、`img/buddies.{json,png}`、`img/plane.png`
- `scripts/gen-default-pack.mjs` -- 用純 Node 產生 `img/`；匯出 `buildSheet()`、`buildPlane()`（RGBA）、`pngOf()`、`IMAGE_DIR`

**要重用**
- `scripts/sandbox-plugin.ts` -- `sandboxDocumentPlugin()`：main build 的 Vite 外掛，`buildStart` 時 `emitFile` 到 `.vite/build/`，`npm start` 與打包版都會跑。預設包照同樣做法。打包時 Forge 只收 `.vite/`，所以放這裡就會進 asar，`forge.config.mts` 不用改
- `src/main/packs/inspect.ts` `inspectPack(file, installed)`、`install.ts` `installPack(store, plan)`（不丟例外；`stale-plan`、`index-unwritable` 等代碼）
- `src/main/packs/store.ts` `loadPacks({ dir })` -- 啟動清理只動合法包 id 的資料夾、`.staging-`、`.backup-` 與 `index.json.tmp`，不會碰記號檔
- `src/main/persist/files.ts` `writeFileAtomic(fs, file, text)` -- 會先建資料夾
- `src/main/packs/export.ts` `exportMtime()`、`EXPORT_FILE_MODE` -- zip 的固定時間與權限
- `src/main/main.ts` -- `startupStep(name, run)`；importer 的 `install: (store, plan) => stageView.batch(() => installPack(store, plan))`；`handlePackProtocol(packs, __dirname)` 示範怎麼用 `__dirname` 找 build 資料夾
- 測試：`test/packs/contract-pack.test.ts`（`bareRealm`、`deliver` 的做法）、`test/sandbox/build.test.ts` 的「建置」案例（`loadConfigFromFile` 檢查外掛有掛上、收集 `emitFile`）、`test/helpers/awpet.ts` `zipBuffer`/`itemsOf`、`test/main/windows-main.test.ts`（每個模組都被換成記錄器，新模組也要加 mock）

**Shared files touched（都只做加法）**
- `src/shared/constants.ts`：在 `SANDBOX_CSP_FILE` 後面加 `DEFAULT_PACK_FILE`
- `test/e2e/helpers.ts`：`makeDirs` 預設先寫好記號，其他 e2e 的池子才不會多出三隻；`launchStage` 的 `awpet` 改成選填
- `package.json`、`scripts/lint.mjs`、`scripts/e2e-build.mjs`、`vite.main.config.mts`

**預計的合併衝突（順序 4.10 → B7 → 4.6 → 4.8 → 3.10）**
- `CODEMAP.md`：不手動解，重跑 `npm run codemap`
- `sprint-status.yaml`：兩邊的行都留，`last_updated` 取較晚的
- `epics.md`：本線加在 Epic 3 最後，4.10 加在 Epic 4，不同段落，應該自動合併
- `src/shared/constants.ts`：本線加在沙盒檔名那段，B7 在 `RECORDS_FOLDER_RECHECK_MS`、4.6 在檔尾，應該自動合併；有衝突就兩邊都留
- `test/e2e/helpers.ts`：2026-12-16 唯讀看過 4.8 定稿的 diff。4.8 改第 426～466 行（`probeEntryWithFrame` 的工廠多收 `stage`、`writeProbePack` 多第四個參數 `apiVersion`），本線改第 21～79 行（`makeDirs`）與第 471～507 行（`launchStage`），行號不重疊，應該自動合併；真的衝突就兩邊都留
- 4.8 的 `face.spec.ts`、4.6 的 `fire.spec.ts` 合進來不用改：兩支都呼叫不帶參數的 `makeDirs()`，會先放「已裝過」記號，池子裡只有各自的測試包，不會多出小人；也都有把 `.awpet` 傳給 `launchStage`。合併後新增的 e2e 只要用 `makeDirs()` 就同樣不受影響；自己建 userData 的要先放記號，否則角色會分到小人
- 以上是讀 diff 與程式得到的，還沒有真的合併起來跑過；整合時要整批跑一次 e2e
- `src/main/main.ts`、`test/main/windows-main.test.ts`：B7 也改這兩檔，行號不重疊（最近的是檔頭註解，隔兩行）。B7 的 `store.ts` 沒改啟動清理的規則與 `writeFileAtomic` 的介面，記號檔照舊
- `deferred-work.md`、`review-patterns.md`：`merge=union`
- 4.6 合併後 `manifestSchema` 的 `projectiles` 兩種寫法都收，本包的字串寫法不用改

## Tasks & Acceptance

**Execution:**
- [x] `resources/default-pack/default-buddies/`、`scripts/gen-default-pack.mjs` -- 三隻小人的圖、manifest 與入口程式
- [x] `package.json`、`scripts/lint.mjs` -- 加 `npm run default-pack`（`node scripts/gen-default-pack.mjs`）；lint 的資料夾加 `resources`，並讓本包與產生腳本通過 typecheck、oxlint、oxfmt（格式化用 `node_modules` 裡的 oxfmt；產生腳本寫出的 JSON 也要符合 oxfmt）
- [x] `src/shared/constants.ts`、`scripts/default-pack-plugin.ts`、`vite.main.config.mts`、`scripts/e2e-build.mjs` -- 外掛 `awp-default-pack` 把 `resources/default-pack/` 裡唯一的那個資料夾壓成 `default-pack.awpet`（固定時間與順序，略過 `.DS_Store`），放在 `main.cjs` 旁邊，並監看來源檔；匯出 `buildDefaultPack(root)` 給測試用；e2e-build 的必要檔清單加上它
- [x] `src/main/packs/default-pack.ts` -- `installDefaultPack({ store, file, inspect, install, fs? })`：照 Matrix 前六列
- [x] `src/main/main.ts` -- ready 之後多一個 `startupStep('default-pack', …)`，排在 `launch-files` 前面；檔頭註解補一句
- [x] `test/main/packs-default-pack.test.ts` -- Matrix 前六列，用真的 `buildDefaultPack`、`loadPacks`、`inspectPack`、`installPack` 與暫存資料夾，「再啟動」就是重新 `loadPacks`
- [x] `test/packs/default-pack.test.ts` -- 包能通過 `inspectPack`；重新產生的圖與檔案裡的像素相同；三個角色 × 8 種狀態 × 左右面向 × 走路／被捏的 `draw` 都通過 `drawMessageSchema`、用到的 frame 都在 sheet 裡，同一角色 8 種狀態互不相同；`hit`、`near` 有反應；紙飛機只在進入 `done` 後丟、參數關掉或場上沒別人就不丟、呼叫內容同時符合 main 現在的 `stageFireCallSchema` 的 `target`、`object`；Matrix 後兩列
- [x] `test/sandbox/build.test.ts` 或上面的測試檔 -- main build 有掛上 `awp-default-pack`，而且 `emitFile` 的檔名是 `DEFAULT_PACK_FILE`
- [x] `test/main/windows-main.test.ts` -- 新步驟的順序、`file` 在 build 資料夾、安裝包在 StageView batch 裡
- [x] `test/e2e/helpers.ts`、`test/e2e/default-pack.spec.ts` -- 全新 userData＋一個合成 session：預設包自動裝好、session 拿到它的角色並畫出來、沒有沙盒故障；移除後關掉再開，不會裝回來。只寫不跑，由主流程安排時間跑

**Acceptance Criteria:**
- Given 全新的 userData，when 第一次啟動，then 角色包頁有「膠囊小人」，session 的角色是三隻小人之一
- Given 使用者把它移除，when 再啟動，then 不會回來
- Given 打包後的 app，when 從 asar 讀內建檔，then 檢查與安裝都成功
- Given 4.6 還沒合併的舞台，when 小人做完工作要丟紙飛機，then 不出錯，畫面上只是沒有東西飛出去

## Implementation Notes

- 2026-12-16 18:13 圖與入口程式完成，對照圖在共用筆記資料夾 `3-10-preview/小人表情.png`，已通知主 session。身體、手、腳、眼睛、嘴巴的尺寸沿用 4.6 預覽包，拆成部件後才能動。

- 2026-12-16 18:20 主 session 看過對照圖後要求：「等你回覆」的手舉到身體外側、高過肩膀，停住的那一格也要像招手。已改 `entry.js` 的 `STATES.waiting`（新增 `shoulder`），走路時手也不放下；其他 7 種沒動，同一張圖已更新。

- 2026-12-16 18:25 實作完成，逐項核對過。spec 沒列、實作時加的：`export.ts` 的 `readFiles`、`zipOf` 改成 `export` 給外掛重用；`tsconfig.node.json` 加 `resources/**/*`，入口程式才進 typecheck；記號檔帶 `schemaVersion`。
- 實作時發現並修好：49～51 隻同時出錯或慶祝時，`draw` 會超過 256 個指令而整則被丟掉，現在先替 16 個發射器留位置；超過 120 隻時後面的只剩名牌。
- Matrix 測試對照：前六列在 `test/main/packs-default-pack.test.ts`，後兩列在 `test/packs/default-pack.test.ts`；AC 1、2 在 `test/e2e/default-pack.spec.ts`。
- AC 3 已驗證：打包到暫存資料夾，用 Electron 45.2.1 的 Node 模式從 `app.asar` 讀內建檔，檢查、安裝、移除、再啟動都符合預期（安裝程式用原始碼另外打包，不是直接開打包後的 app）。

- 2026-12-16 18:37 審查修正後的完整檢查：typecheck、lint、depcruise、codemap 都過；vitest 6303 項過（2 項原本就略過）；整批 e2e 48 項全過（含本 story 的 2 項）。使用者還沒預覽；沒有 commit。
- 主 session 2026-12-16 要求確認 4.8、4.6 的 e2e 合進來不會因為記號預設而失敗，結論寫在「預計的合併衝突」。試合併的指令（`git merge-file`）被 hook 擋下，所以只讀 diff 的行號與程式，沒有實際合併。

## Spec Change Log

## Review Triage Log

2026-12-16 18:34 第一輪。B＝Blind Hunter、E＝Edge Case Hunter、G＝Verification Gap。修正由主流程直接改（都是小改，圖與入口程式原本就是主流程寫的），沒有再叫實作子代理。

| 編號 | 說法 | 判定 | 處理與依據 |
|---|---|---|---|
| B1 | 舊使用者重複分配的角色升級後會換掉 | low | `assign.ts` 檔頭寫明的既有規則，匯入任何包都一樣。`epics.md` 這條 AC 的用字改準確，預覽清單也寫上 |
| B2 | 「設定與分配不動」沒測；池子刻意清空的人會看到小人 | false | 程式不寫 settings 也不寫 assignments；新包照預設上場就是這個 story 要的效果 |
| B3 | 4.6 合併後紙飛機測試會失敗 | medium | 已查 4.6 的 schema，`from` 變必填，屬實。改成用沙盒真的 `createStage().fire`，4.6 前後都適用 |
| B4、E1、E7 | 記號寫不進去，同一次執行又移除，下次會回來 | low | 屬實，但要磁碟寫入失敗又剛好移除；修法要讓移除流程認得預設包。不修 |
| B5、E2 | 移除後或 `index.json` 壞掉後拿不回來 | medium | 屬實。使用者要求移除後不再回來，「裝回來」是新功能。記 deferred-work，預覽清單提醒先匯出 |
| B6 | 改了角色包，裝過的 app 看不到 | medium | 屬實，使用者預覽後要小改就會遇到。外掛註解與預覽清單寫明怎麼匯入新版 |
| B7 | 建置時不檢查包 | low | 測試用同一個 `buildDefaultPack` 跑 `inspectPack`，CI 會擋；不加 |
| B8、G10 | asar 沒有自動檢查 | low | `sandbox.html` 等檔案也一樣；AC 3 已手動驗過。依專案規則不補 |
| B9、G4 | 走路、被捏、叉叉眼、粒子沒斷言 | medium | AC 主線，已補 |
| B10、G1、G2 | `spawn`、`despawn`、`params` 沒測過 | medium | AC 主線（第二個 session、逐角色關掉），已補 |
| B11、E4 | 取消丟出仍用掉一分鐘額度 | low | 屬實，直接改：取消時把額度還回去，已補測試。被捏著時照丟不改，看不出問題 |
| B12 | 睡著被捏，眼睛睜大還在冒 z | low | 屬實而且常見，被捏時拿掉 z |
| B13 | 眨眼時嘴巴跟著換；`face-calm` 沒用到 | low | 屬實而且一直看得到。5 種表情各加一張閉眼圖，嘴和眉毛不動；刪掉 `calm`、`blink` |
| B14 | 部分道具會被名牌蓋到 | low | 愛心最明顯（跳起時高出 10），改成不跟著跳。其餘只超出 3～8，一閃而過，不改 |
| B15 | 規劃文件與後續項目沒更新 | low | 後續項目已記 deferred-work；`SPEC.md` 不在允許修改的範圍，一起記 |
| E3、E8 後半 | 自己人都離場時，場上名單會過期 | low | 屬實（那段時間收不到事件）。舞台會忽略不在場的目標；清空名單反而會讓它看不到還在場的。不改 |
| E5、E8 前半 | 丟出前 0.9 秒關掉參數仍會丟 | low | 屬實，直接改：關掉就取消，已補測試 |
| E6 | 坐著睡時有人靠近，只有 z 和愛心跳 | low | 屬實，睡著時不跳，只冒愛心 |
| G3 | 參數與 `near` 沒跟 manifest 連起來測 | medium | 已改成用 manifest 的預設值，並檢查 `near` |
| G5 | 鏡像只看身體，測不出對錯 | medium | AC 主線，左右兩邊逐一對照，已補 |
| G6 | `enter`／`leave`、一分鐘冷卻、取消沒測 | low | 冷卻與取消已補；`enter`／`leave` 依專案規則不補 |
| G7 | `stage.fire` 用替身驗 | medium | 同 B3，已改 |
| G8 | `near` 的 `end`、`touch` 沒測 | low | 不是 AC 主線，依專案規則不補 |
| G9 | 圖有沒有超出 `bounds` 沒測 | low | 審查者與實作者都用腳本掃過，目前沒有超出；依專案規則不補 |

## Design Notes

記號只看存在與否：內容壞掉也不會讓使用者移除過的包跑回來。寫記號排在安裝之後：中間當掉時，下次啟動會看到「同 id 已安裝」而補上記號。

安裝在 ready 之後非同步進行，session 可能先出現、沒有角色；安裝完成時 assigner 會照「池子變大」的既有規則補上，不用另外處理。

## Verification

**Commands:**
- `npm run typecheck`、`npx vitest run test/packs/default-pack.test.ts test/main/packs-default-pack.test.ts test/main/windows-main.test.ts test/sandbox/build.test.ts` -- 全過
- 全部完成後一次：`npm run codemap`、`npx vitest run --reporter=dot`、`npm run lint`、`npm run depcruise`
- e2e（先跟主 session 約時間）：`npm run e2e`

**Manual checks:**
- 打包到暫存資料夾，用 Electron 的 Node 模式（不開視窗）從 asar 裡的 `default-pack.awpet` 跑 `inspectPack` 與 `installPack`

## 2026-12-17 收尾

已與 4.10、B7、4.6、4.8 合併，五個 story 合在一起後 e2e 51 個全過。使用者決定直接通過預覽（`user_preview: approved`）；預覽時膠囊小人已自動安裝，但沒有上台，畫面沒有實際看過，名字、表情、丟紙飛機的頻率照代決保留，之後不喜歡再改。代決第 10 項（休息時改用 `stage.hold` 停住睡）4.8 已合併，可以另外排。
