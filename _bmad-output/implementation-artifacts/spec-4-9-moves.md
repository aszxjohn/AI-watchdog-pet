---
title: 'Story 4.9 招式：包叫一次就跑一次'
type: 'feature'
created: '2026-12-17'
status: 'done'
baseline_commit: '609e9f40d55f58d67b56268f7c50b87b9aebedd2'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved # 使用者 2026-12-18 選直接過；運行紀錄顯示預覽包沒上台，畫面沒有實際看過
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色包要表現衝刺、變速、停頓時只能把身體畫偏：受擊框和名牌留在原地，超出 `bounds` 的部分被切掉，包自己計時也跟位置對不上。包不能指定位置(AD-10)，需要「包決定節奏、舞台負責移動」的做法(FR18、AD-27)。

**Approach:** 包在 manifest 的角色宣告 `moves`(招式 key → 段落清單)，呼叫 `stage.move(actorId, key | null)` 叫角色跑一次或停止。`overlay/world` 照段落移動角色的世界位置，每則 `frame` 的 `motion` 用 `move`、`step`、`progress` 告訴包跑到哪。

**來源:** `epics.md` Story 4.9、AD-27、AD-10、AD-16、FR18。使用者 2026-12-17 決定把原 4.9 拆成兩個：本 story 做「包叫一次就跑一次」；`stateMoves`、`motion.returning`、停住的角色回停留點都屬 Story 4.12。上限照建議：每秒 2000、一段最遠 1500(基準像素，乘「大小」)。

## Boundaries & Constraints

**Always:**
- 優先順序：被捏著 > 招式 > 停留(4.8 的 `staysPut`) > 遊走。招式不受「是否遊走」和 `hold` 限制，停留中照跑。
- 段落兩種：`{ type: 'hold', duration }`、`{ type: 'line', dx, dy?, duration, easing? }`；秒為單位，`dx` 朝面向為正、`dy` 往下為正(預設 0)，`easing` 為 `linear`(預設)／`in`／`out`／`in-out`(二次曲線)。位移乘「大小」。
- 世界是唯一時鐘：位置、`step`、`progress` 由同一個舞台時間算出，暫停時一起停。`stage.move` 在下一個 tick 生效；段落在到期後的第一個 tick 換，下一段從那個 tick 起算(跟遊走換路線一樣)。
- 位置永遠在 4.1 的遊走範圍內(`rangeOf`)。一段 `line` 開始時，終點水平超出範圍就把這段與之後各段水平翻轉、面向跟著改；翻了也超出就往空間大的那邊跑；仍超出或垂直超出時照原速度跑到邊上停住，直到該段時間結束。
- 包拿不到座標：`motion` 只多 `move`(key 或 `null`)、`step`(段落索引)、`progress`(該段 0～1)，三個欄位一直都在，沒有招式時是 `null`、`0`、`0`。
- 上限(安裝時驗證，超出拒絕並說明哪個招式哪一段)：每角色最多 16 個招式、每招 1～32 段、每段 0.1～30 秒、一段 `line` 距離最多 1500、平均速度(距離÷時間)最多每秒 2000。
- 跑完：遊走中的角色留在新位置，先停一段時間(活動量)再遊走；停留中的角色留在新位置站著(4.12 補回位，作者文件要註明)。

**Never:** 不做 `stateMoves`、`returning`、回停留點(4.12)；不做弧線、跳躍；不讓角色互相擋路；不改遊走挑點規則；不改沒有招式時 `hold`、`face` 的行為；不改示範角色包；不碰 `src/main/detection/`；程式、測試、文件不寫真實作品或角色名稱。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 包觸發 | 遊走中(走路或站著)，`stage.move(id, 'dash')` | 下一個 tick 就地停下遊走、從當下位置開始；`motion` 為 `move: 'dash'`、`step: 0`、`progress: 0`；跑完 `move: null`，停一段時間後從新位置遊走 | N/A |
| 加減速 | `line` 用四種 `easing` | 每個 tick 位置＝起點＋位移×曲線(`progress`)，終點相同 | N/A |
| 停頓段 | 段落 `hold` | 位置不動，`moving: false`，`step`、`progress` 照走 | N/A |
| 重複觸發 | 跑到一半再 `stage.move(id, 'dash')` 或別的 key | 從當下位置從頭跑新的 | N/A |
| 停止 | `stage.move(id, null)` | 招式結束，照「跑完」處理 | 沒有招式時沒效果，不報錯 |
| 停留中 | 使用者關掉遊走或包 `hold(true)` 的角色被叫招式 | 照跑，跑完留在新位置站著 | N/A |
| 招式中停留改變 | 招式中 `hold(true/false)` 或使用者開關遊走 | 招式繼續；跑完照當時是否停留處理 | N/A |
| 水平出界 | 某段終點水平超出範圍 | 該段起水平翻轉、面向改；下一則 `frame` 的 `facing` 是新方向 | N/A |
| 兩邊都放不下 | 翻了也超出 | 往空間大的那邊跑，停在邊上到該段結束 | N/A |
| 垂直出界 | 終點垂直超出 | 停在上緣或下緣，水平照跑 | N/A |
| 捏起來 | 招式中被捏 | 立即中止、跟著游標；放開照 4.4／4.8 | N/A |
| 捏著時叫 | 捏著時 `stage.move` | 沒有效果，放開後也不補跑 | 不報錯 |
| 轉向 | 招式中 `stage.face` | 沒有效果，也不補轉(方向由招式決定) | 不報錯 |
| 範圍改變 | 招式中換螢幕、改大小、Dock 移動 | 位置收回新範圍，招式繼續 | 角色放不下：中止，站在中央 |
| 暫停 | 招式中暫停再恢復 | 停在原地，恢復後從同一個進度繼續 | N/A |
| 沙盒沒了 | 招式中包執行失敗、換版、移除 | 招式中止(同 `stage.move(id, null)`)，4.8 的 `hold` 同時解除 | N/A |
| 離場 | 招式中角色離場 | 記錄消失 | N/A |
| 不是自己的角色 | 對別包 `actorId` 呼叫 | 沒有效果 | 整則丟棄，記 `packId`(`not-own-actor`) |
| 不認得的招式 | key 不在該角色的 `moves` | 沒有效果，正在跑的不中斷 | 整則丟棄，記 `packId`(新代碼 `unknown-move`) |
| 宣告超過上限 | 招式數、段數、時間、距離、速度任一超出 | 不能安裝 | 匯入頁說明哪個欄位、為什麼 |
| 舊包 | 沒有 `moves` 的 1.0／1.1 包 | 照常安裝、照常遊走 | N/A |

</frozen-after-approval>

## Code Map

以 main `609e9f4`(4.10、4.6、4.8、3.10 已合併)為準。

**契約(`src/shared/`，加法修改)**
- `pack-api/manifest.ts` -- `characterSchema`(209 行)加選填 `moves: withoutProtoKey(z.record(idSchema, z.array(segment).min(1).max(32)))`；段落用 `z.discriminatedUnion('type', …)`，`duration` 用 `.min(0.1).max(30)`。上限常數照 `NEAR_BOXES_MAX`、`PROJECTILE_SPEED_MAX` 的寫法放這裡並 export(`MOVES_MAX`、`MOVE_SEGMENTS_MAX`、`MOVE_SEGMENT_SECONDS_MIN/MAX`、`MOVE_DISTANCE_MAX`、`MOVE_SPEED_MAX`、`MOVE_EASINGS`)，export 段落型別。`checkManifest`(274 行)加：招式數、距離、速度(用 `addRuleIssue`，path 到 `['characters', i, 'moves', key]` 或 `[…, key, j]`)。`stateMoves` 不加(strictObject 照舊拒絕)。
- `pack-api/common.ts` -- `PACK_API_ISSUE_RULES` 末尾加 `too-many-moves`、`move-too-far`、`move-too-fast`。
- `pack-api/stage.ts` -- 新增 `stageMoveCallSchema`(`{ type: 'stage.move', actorId, move: idSchema.nullable() }`)，加進 `STAGE_CALL_TYPES` 與聯集末尾；檔頭說明補 `move`。
- `pack-api/messages.ts` -- `frameActorMotionSchema`(246 行)加必填 `move: idSchema.nullable()`、`step: z.int().nonnegative()`、`progress: z.number().min(0).max(1)`；註解補說明。另 export 型別 `ActorMotion`＝`FrameActorMotion` 但三個新欄位選填(沒有＝沒有招式)，給舞台內部傳遞用，讓既有的三欄位寫法(另一條線的測試)照樣編譯。
- `pack-api/version.ts` -- 只改檔頭說明(招式的 `moves`、`stage.move`、`motion` 三欄位已加入；`stateMoves`、`returning` 之後)，不升 minor。
- `sandbox.ts` -- `PACK_MESSAGE_DROP_REASONS`(306 行)在 `SANDBOX_NO_DRAW_REASONS` 之前加 `unknown-move`。
- `src/panels/pack-import.ts` -- `ISSUE_RULE_TEXTS`(49 行)加三條中文說明(型別會強制)。

**世界(`src/overlay/world/`)**
- `moves.ts`(新) -- 純函式：`ease(easing, p)`；開始一段時決定水平方向與位移(翻轉／往空間大的一邊)；給 `Range` 的夾住。`wander.ts` 已 749 行，計算放這裡；`Range` 型別需要從 `wander.ts` 搬過來或 export。
- `wander.ts` -- `Leg`(208 行)加 `kind: 'move'`：key、段落清單、第幾段、水平方向(±1)、起點、這段位移(已乘大小、已翻轉)、`easing` 或停頓、`startT`／`endT`、開始時的 `range`。`positionAt` 對它算「起點＋位移×曲線」再夾進 `range`；`destinationOf` 給夾住後的終點(別的角色挑點會讀)。`Walker` 加待生效的請求(`{ key, segments } | null | undefined`)與上次 `step` 的 `t`(給 `motion` 的 `progress`)。
  - `Wanderer` 加 `move(actorId, request: { key, segments } | null)`：沒有 walker 或被捏著時不做事；否則只記下，下一個 `step` 生效(跟 `hold` 一樣)。
  - `update`(567 行)：`held` 分支與 `range === null` 分支之後(後者要清掉請求、中止招式)、`staying` 分支之前處理：先處理請求(開始或停止)，再處理正在跑的招式(範圍改變就換成新 `range`；到期就換下一段或結束)，然後 return。現在 `staying` 分支會把非站著的路線停掉，招式必須在它前面。
  - 結束招式：`staysPut` → 站著(`untilT: Infinity`)；否則停 `pauseOf` 後遊走。
  - `grab` 已經把路線換成停住，另外清掉請求；`face` 在招式中直接 return；`motion` 補 `move`、`step`、`progress`，`moving` 在 `line` 段為 `true`、`hold` 段為 `false`；`motion` 型別改回傳 `ActorMotion`。
  - 檔頭註解加一段(招式)。
- `wander-stage.ts` -- `onCall`(221 行)在 `stage.face` 分支後加獨立的 `stage.move` 分支：`null` → `wanderer.move(id, null)`；否則照 `stage.fire` 找 `sceneMembers` 裡 key 與 `packId` 都符合的成員，`Object.hasOwn(member.character.moves ?? {}, key)` 才 `wanderer.move(id, { key, segments })`。`onSandboxGone`(292 行)對每個角色再加 `wanderer.move(id, null)`。檔頭與 `WanderStage.onCall` 註解補一句。
- 不用改：`grab.ts`、`proximity.ts`、`renderer/scene.ts`、`projectiles.ts`、`targets.ts`——名牌、`bounds`、受擊框、發射起點都讀 `wanderer.positions`。

**接線**
- `src/sandbox/worker-bootstrap.ts` -- `createStage` 的 `face`(772 行)後加 `move(actorId, key)`：`send('move', { type: 'stage.move', actorId, move: key })`。
- `pack-host/host.ts` -- `receive`(776 行)在 `not-ready` 檢查之後、`onCall` 之前加獨立的一段：`stage.move` 且 `move !== null` 時，用 `sandbox.stage.actors.get(actorId)?.characterId` 與 `looks.get(packId)`(版本要等於 `sandbox.version`)的 `character(…)?.moves` 檢查 key(`Object.hasOwn`)，不符就 `drop(sandbox, 'unknown-move')`。`PackHostOptions.motion`(287 行)型別改 `ActorMotion`。
- `pack-host/stage-messages.ts` -- `motionOf`(183 行)一個一個列欄位，補三個欄位，缺的填 `null`、`0`、`0`；`PackTickInput.motion`(137 行)型別改 `ActorMotion`。
- `src/overlay/main.ts` -- 預期不用改(`onCall`、`onSandboxGone` 已接)。

**文件與測試**
- `docs/pack-api-v1.md` -- 3(角色欄位 `moves`)、3.3 第 221 行(衝刺用招式)、5.1(招式與遊走、停留的關係，註明「停住的角色跑完留在新位置，之後的版本補回位」)、7(`motion` 三欄位)、8.2(`stage.move`)、8.4(沙盒沒了時招式中止)、9 第 720～721 行(招式、`stage.move` 移出「還沒實作」，只剩 `stateMoves`、`returning`)、11。
- `test/packs/contract-pack/manifest.json` -- 一個角色加 `moves`(含 `hold` 與 `line`)。探針包複製它的 manifest，e2e 用 `writeProbePack(…, '1.1')`。
- 現有測試工具：`test/overlay/wander.test.ts`(`run`、`runUntil`、`member`、`position`、seededRandom)、`wander-stage.test.ts`(`setup` 的假 wanderer 要補 `move`)、`pack-host.test.ts`(`not-own-actor` 的寫法)、`test/shared/pack-api/manifest.test.ts`、`stage.test.ts`、`messages.test.ts`(既有的三欄位 `motion` 範例要補欄位)、`test/e2e/face.spec.ts`(e2e 範本)。

**Shared files touched:** `src/shared/pack-api/{manifest,common,stage,messages,version}.ts`、`src/shared/sandbox.ts`、`src/sandbox/worker-bootstrap.ts`、`src/panels/pack-import.ts`、`docs/pack-api-v1.md`、`test/packs/contract-pack/manifest.json`。

**跟 4.11 重疊(另一個 session 同時在做):** `wander-stage.ts`、`host.ts`、`stage.ts`、`shared/pack-api/`、`docs/pack-api-v1.md`。新增的東西放獨立區塊(新分支、新 schema 放末尾)，不改別人的行。

## Tasks & Acceptance

**Execution(三個子代理依序):**
1. [x] 契約與計算 -- `src/shared/` 各檔、`src/panels/pack-import.ts`、`src/sandbox/worker-bootstrap.ts`、新檔 `src/overlay/world/moves.ts`，與 `test/shared/pack-api/{manifest,stage,messages}.test.ts`、新檔 `test/overlay/moves.test.ts` -- 契約先定，世界與接線才有型別可用。
2. [x] 世界 -- `src/overlay/world/wander.ts` 與 `test/overlay/wander.test.ts`(真的 wanderer、假時鐘逐 tick 核對；矩陣中屬於世界的每列一個主路徑) -- 招式與遊走、停留、捏起來的先後全在 `update` 一處。
3. [x] 接線與收尾 -- `wander-stage.ts`、`host.ts`、`stage-messages.ts` 與各自測試；`docs/pack-api-v1.md`；contract-pack；新 e2e `test/e2e/move.spec.ts`(1.1 探針包呼叫 `stage.move` 後，`motion.move` 從 `null` 變成 key、`step` 前進、再變回 `null`；沒接線就逾時)；`npm run codemap`。
4. [x] 規劃文件 -- `epics.md` 4.9 改成拆分後的範圍、加 Story 4.12 條目；`sprint-status.yaml` 加 `4-12-狀態自動循環與回停留點: backlog`；`epic-4-context.md` 補 4.12。(主流程自己做)

**Acceptance Criteria:**
- Given manifest 宣告 `moves`，when 安裝，then 超出上限就拒絕並說明原因；沒有 `moves` 的包照常安裝；寫了 `stateMoves` 仍被拒絕。
- Given 包呼叫 `stage.move`，when world 推進，then 世界位置照段落移動，受擊框、名牌、`bounds`、發射起點都跟著走；每則 `frame` 的 `motion` 與位置一致。
- Given 假時鐘，when 跑含 `hold` 與 `line` 的招式，then 每個 tick 的位置與 `step`、`progress` 一致；e2e 看得到招式從開始跑到結束。

## Implementation Notes

- **第 3 層(接線與收尾):** `wander-stage.ts` 的 `stage.move` 獨立分支(`moveActor`)用 task 1 的 `moveOf`(`Object.hasOwn`)取段落，只認 `sceneMembers` 裡 key 與 `packId` 都符合的成員；`onSandboxGone` 每隻加 `move(id, null)`。`host.ts` 在 `not-ready` 之後加 `declaresMove`：角色以包最後收到的 `spawn`(`sandbox.stage.actors`)為準、look 版本要等於沙盒版本，否則記 `unknown-move`(包還沒收到 `spawn` 的 actor 也算)。`stage-messages.ts` 照 task 1 的版本，只補一個「三欄位原樣送出」的測試。contract-pack 的 `probe-one` 加 `dash`(hold 0.3／line dx 160 in-out 0.6／hold 0.3)。作者文件新增 3.4 節並改 3 表格、3.3、5.1、7、8.2、8.4、9、11;註明停住的角色跑完留在新位置、回位之後補，`stage.move` 不給第二個參數會丟 `TypeError`(要明確傳 `null`)。
- **e2e `test/e2e/move.spec.ts`:** 探針包每 15 格叫一次 `dash` 直到 `motion.move` 出現，記下看到的 `step` 與 line 段的 `moving`，變回 `null` 時寫 `awp-move done`;記到 `unknown-move` 的丟棄就直接失敗(代表 session 拿到 probe-two)。`frame` 處理函式用假的 `stage` 在 Node 跑過四種情況：有接線、第一次呼叫在角色放好前遺失、每 3 格才有一則 `frame`,都寫 `done`;沒接線不寫、40 次呼叫(600 格)。**真的 Electron／Playwright 沒有跑。**
- **已跑:** `npm run typecheck`;`vitest` 跑 moves、wander、wander-stage、stage-messages、pack-host、pack-host-draw、`test/shared/pack-api`,以及會讀 contract-pack 或文件的 contract-pack、lists-docs、pack-literals、packs-manifest、packs-overlay-manifest、looks、scene(22 檔全過);改過的檔案跑 `oxfmt --check`;`npm run codemap`。**沒跑:** 完整 `npm test`、`npm run lint`、e2e。

**核對(主流程，2026-12-17)**

- 逐段看過 diff(28 個檔)。三層各自的回報與 diff 一致；`wander.ts` 的判斷順序是捏著 > 放不下 > 招式 > 停留 > 遊走。
- 矩陣 21 列都有測試且跑過。「不是自己的角色」原本只測 `hold`、`face`，補上 `stage.move`(帶 key 與 `null`)。
- `npm run typecheck` 無錯誤；spec 列的測試加 `pack-host-draw`、`pack-import`、`sandbox` 共 17 檔 1309 個全過。
- 還沒跑：完整 `npm test`、lint、e2e(`move.spec.ts` 只在 Node 用假 `stage` 驗過處理函式)。
- **審查修正(第 3 層):** wander 測試補「叫了招式、下一個 tick 前就被捏起來」與「叫了招式、下一個 tick 放不下」兩例(招式都不會跑);`too-many-moves` 改成在 `characters[i].moves` 報一則(類整數 key 會被 JS 排到前面，原本挑「第 17 個」可能指錯);匯入頁的距離、速度說明標明是基準像素、還沒乘「大小」;`moves.ts` 的 `directionOf` 改名 `forwardOf`(跟 `projectiles.ts` 撞名);作者文件 3.4、8.2 補「招式開始前的 `stage.face` 照常轉向、成為招式的前方」與「停在邊上時 `moving` 仍是 `true`」;e2e 只要求看到 line 段 `moving` 再變回 `null`(兩段 hold 各約 9 tick,負載高時可能被跳過),Node 假 `stage` 重跑含每 10 格才一則 `frame` 的情況，都寫 `done`。e2e 仍未在真的 Electron 跑。

**完整檢查(主流程，2026-12-18，審查修正之後)**

- `npm run codemap`：已更新 `CODEMAP.md`。`npm run typecheck`：無錯誤。`npm run lint`(含排版檢查)：通過。
- `vitest run` 全部：6566 個通過、2 個略過(134 個檔通過、1 個略過)。
- 整套 e2e(真的 Electron)：52 個全過，含新的 `move.spec.ts`(1.3 秒)。
- 使用者預覽選「直接過」：運行紀錄顯示預覽包只有安裝、沒有上台，畫面沒有實際看過。

## Spec Change Log

## Review Triage Log

BH＝Blind Hunter，ECH＝Edge Case Hunter，VG＝Verification Gap。第 1 輪(2026-12-18)。

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| VG1 | 先 `move` 再 `grab`(中間沒有 tick)、或先 `move` 再遇到放不下，沒有測試；刪掉清請求那兩行測試照過 | gap | 預先驗證：`held` 分支在 `runMove` 之前 return，請求會留到放開後才跑；屬「捏起來」「捏著時叫」主路徑 | patch:補兩個測試 |
| VG2 | `declaresMove` 的版本比對沒有測試 | gap | 屬實，但不是驗收條件主路徑 | 拒絕(照測試政策) |
| VG3 | `othersOf` 讀招式中這一段的終點，不是整個招式的終點 | low | 只影響別的角色挑點時的保持距離權重 | 拒絕 |
| BH1 | 撞邊停住或零長度 `line` 時 `moving` 仍是 `true` | low | 屬實；spec 定「`line` 段為 `true`」；零長度 `line` 作者應用 `hold` | 文件補一句(併入 BH12)，行為不改 |
| BH2 | 招式總長沒上限，可蓋過使用者的「不遊走」 | false | 凍結意圖寫明「招式不受是否遊走和 `hold` 限制」(AD-27)；使用者捏起來即中止 | 拒絕 |
| BH3 | 宣告 1.0 的包也能寫 `moves` | false | Design Notes 已定，跟 `near`、`hold`、`face` 同例；版本規則寫明 1.1 後續內容不升 minor | 拒絕 |
| BH4 | `too-many-moves` 以 `Object.entries` 順序挑第 17 個，數字 key 會被重排而指錯 | low | 屬實(`ID_PATTERN` 允許全數字)；改成在 `moves` 回報一則是直接修正 | patch |
| BH5 | 版本不一致時 `declaresMove` 記成 `unknown-move` | low | 換版時舊沙盒立即移除，窗口極短；要加分支 | 拒絕 |
| BH6 | pack-host 與 wander-stage 檢查依據不同時靜默不跑 | low | 只在換角色或換版那一刻 | 拒絕 |
| BH7 | wanderer 層沒測大小 ≠ 1 | low | `moves.test.ts` 以 1.5 測過 `planLine`；wanderer 只把 `member.scale` 傳過去；文件已寫「乘上大小」 | 拒絕 |
| BH8 | 換段每段最多延後一個 tick，會累積 | false | 凍結意圖明定「段落在到期後的第一個 tick 換，下一段從那個 tick 起算」 | 拒絕 |
| BH9 | 同一次處理裡 `move` 後 `face` 仍會轉向並決定招式方向，文件沒寫 | low | 屬實：請求還沒開始時 `face` 照常；兩種順序結果一樣 | patch:文件補一句 |
| BH10 | 文件說 `stage.move` 漏參數丟 `TypeError`，沒測試 | false | 8.2 既有規則：`undefined` 抄不了就丟 `TypeError`，跟 `hold`、`face` 同一條，已有測試 | 拒絕 |
| BH11 | 受擊框、名牌、`bounds`、發射起點跟著走沒有測試 | false | 它們都讀 `wanderer.positions`，既有 wander-stage 測試已涵蓋；招式位置在 `wander.test.ts` 逐 tick 核對 | 拒絕 |
| BH12 | 3.4 漏寫：空間一樣大照原方向、放不下時叫的不補跑、撞邊 `moving` 仍為 `true` | low | 前兩項極少遇到；第三項作者會遇到 | patch:只補撞邊 `moving` |
| BH13 | 匯入頁的 1500、2000 沒寫單位 | low | 屬實，作者會以為是螢幕像素；改文字是直接修正 | patch |
| BH14 | `moves.ts` 的 `directionOf` 跟 `projectiles.ts` 同名、意思不同 | low | 屬實，同資料夾，`wander-stage.ts` 已 import 後者 | patch:改名 `forwardOf` |
| BH15 | diff 沒有 spec 檔 | false | 審查 diff 依規則排除 spec；spec 會一起 commit | 拒絕 |
| ECH1 | 同 BH9 | low | 同 BH9 | patch(併入 BH9) |
| ECH2 | 角色暫時不在 `members` 時 `motion` 的 `step`、`progress` 停在舊值，請求留到之後 | low | 那段期間角色不被放置也不畫；回來後照遊走的做法接著跑 | 拒絕 |
| ECH3 | `segments` 是空陣列會丟例外 | false | schema 要求 1～32 段；wander-stage 只傳 `moveOf` 從已驗證 manifest 取出的段落 | 拒絕 |
| ECH4 | 同 BH4 | low | 同 BH4 | patch(併入 BH4) |
| ECH5 | 同 BH5 | low | 同 BH5 | 拒絕 |
| ECH6 | e2e 要求看到第 0、2 段(各 0.3 秒)，CI 忙時掉格會變 `partial` | medium | 8.3：包沒回覆時會跳格，0.3 秒約 9 個 tick；CI 偶發失敗 | patch:只要求看到 `line` 段 `moving` 再回到 `null` |

## Design Notes

- **為什麼放進 `wander.ts`：** 遊走、停留、捏起來、招式搶同一個位置，4.8 已把它們收在 `update` 依序判斷；另開會移動角色的模組，就有兩處決定位置。計算抽到 `moves.ts`。
- **翻轉只看一段的終點，** 不預先檢查整個招式；之後某段又出界，就在那段再翻。
- **停在邊上用夾住位置，** 不重算速度：照原速度跑到邊緣再停到該段結束，看起來才像撞到邊。
- **`ActorMotion`：** 線規則要求共用契約只做加法；三個新欄位在線上一律送出(`motionOf` 補預設)，舞台內部型別讓它們選填，另一條線用三欄位寫的測試不用改。
- **高速碰撞：** 每秒 2000 時一個 tick 約 67，約一個 `hitbox` 寬，`proximity` 只在 tick 檢查、不補中間點。
- 1.0 包也能宣告 `moves`、呼叫 `stage.move`，只是收不到 `motion`(跟 `near`、`hold`、`face` 同例)。

## Verification

**Commands:**
- `npx vitest run test/overlay/moves.test.ts test/overlay/wander.test.ts test/overlay/wander-stage.test.ts test/overlay/stage-messages.test.ts test/overlay/pack-host.test.ts test/shared/pack-api` -- 全過
- `npm run typecheck` -- 無錯誤
- 預覽通過後才跑完整 `npx vitest run --reporter=dot`、`npm run lint`、e2e(一次)

**要特別驗證的:**
- `main.ts` 接線單元測試跑不到(RP-14)：e2e 要證明 `stage.move` 一路到世界再回到 `motion`。
- 作者文件、註解跟著行為改(RP-25)；`epics.md`、`epic-4-context.md` 也要(RP-26)。

**Manual checks:**
- 使用者預覽：repo 外做一個幾何圖形預覽包，至少三隻：遊走中定時衝刺(含變速與停頓)、會撞邊翻轉、停住的角色衝出去後留在新位置。
