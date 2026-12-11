---
title: 'Story 4.4 左鍵捏起來拖走'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'a347cd4479ac30a3b02c7fb7a7b04364e8ea63ec'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色走到礙眼的地方時，使用者沒辦法直接把它移開(FR6)。現在左鍵按在角色上什麼都不會發生;包也沒有「被捏起來」的事件與 `motion.held` 可以換動畫。

**Approach:** 左鍵按在角色 hitbox 上就把該 actor 捏起來：world 讓它停止遊走、跟著游標(保持按下時的相對位置)、限制在遊走範圍內;按住期間 overlay 不送 `over:false`,放開後才重新判斷穿透。放開時角色留在原地，照平常「停一下再走」恢復遊走。world 在下一個 tick 對宣告 1.1 的包送 `grab`(`begin`/`end`),1.1 包的 `frame.motion` 多一個 `held`。

**決定(使用者 2026-12-11):** Q1 拖曳範圍跟遊走同一範圍(螢幕扣掉 Dock、選單列、工作列),放開時位置不跳。Q2 左鍵按下就算捏起來(沒拖動也送 `begin`,放開送 `end`)。spec 約 3,200 token,保留完整、分層實作。

## Boundaries & Constraints

**Always:** 位置與被捏狀態只歸 `overlay/world`(wanderer);事件只由 world 發出，排在該 tick 的 `enter`/`leave` 之後。每個 `begin` 都有一個 `end`(包括角色在捏住時離場)。`grab` 送所有有己方 actor 且宣告 1.1 以上的包，1.0 包收不到 `grab`、也沒有 `motion`。包永遠收不到原始滑鼠事件。捏住時 `motion.moving` 為 `false`、`facing` 不變。被捏的角色畫在最上層(hit area 也是)。共用合約只新增。

**Never:** 不在 main 端判斷拖曳或改 `setHover` 的規則;不讓包指定位置或拿到座標;不改右鍵選單與暫停(4.3)的行為;不碰 `src/main/detection/`;不做靠近、碰撞、招式(4.5～4.9);不改游標外觀。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 捏起來 | 左鍵按在走動中角色的 hitbox | 角色停在原處、跟著游標動;下一 tick 1.1 包收到 `grab begin`,`motion.held=true` | N/A |
| 拖出 hitbox | 按住時游標移到角色外(角色被邊界擋住) | 不送 `over:false`,畫布繼續接滑鼠 | N/A |
| 拖到邊界 | 游標拖出遊走範圍 | 角色停在範圍邊上(hitbox 整個在範圍內) | N/A |
| 放開 | 左鍵放開 | 角色留在原地、`grab end`、`held=false`;停一下後從那裡繼續走(不遊走的就停在那);游標不在角色上則送 `over:false` | N/A |
| 只點一下 | 按下後沒移動就放開 | 1.1 包收到 `begin` 再 `end`,角色留原地，之後照常停一下再走 | N/A |
| 漏掉放開 | 捏住時 mouseup 沒收到(鎖屏等),之後滑鼠移動時左鍵已放開 | 視同在該點放開 | N/A |
| 捏住時離場 | 被捏的 actor 從 StageView 消失 | 拖曳結束，送 `grab end`;放開時照常重新判斷穿透 | N/A |
| 捏住時右鍵 | 拖曳中按右鍵 | 不開選單、不打斷拖曳 | N/A |
| 1.0 包 | 被捏的是 1.0 包的角色 | 照樣被拎著走、不報錯;該包收不到 `grab` | N/A |
| 暫停中 | 4.3 暫停，畫面沒有角色 | 沒有 hit area,左鍵穿透到底下視窗 | N/A |

</frozen-after-approval>

## Code Map

- `src/shared/pack-api/messages.ts:129-160` -- 新增 `grabEventSchema`(`{ type:'grab', actorId, phase:'begin'|'end' }`)加進 `frameEventSchema` union;`frameActorMotionSchema` 加 `held: z.boolean()`(必填;只有 overlay 產生 `FrameActorMotion`)。沙盒 bootstrap 用 `stageMessageSchema` 檢查收到的訊息，所以兩者都要進 schema。
- `src/shared/pack-api/version.ts:71` -- 比照 `MOTION_API_VERSION` 新增 `GRAB_API_VERSION`(1.1);改 `PACK_API_VERSION` 註解。確認 `pack-api/index.ts` 有匯出。
- `src/overlay/world/wander.ts:122,482,530-564` -- `Wanderer` 加 `grab(actorId, t): boolean`(不在場或已被捏 → false)、`dragTo(actorId, origin)`(夾進上次 step 的 range,用 `clampInto`;range 為 null 不動)、`drop(actorId)`(變成 `stop` 且 `untilT: Infinity`,下一次 `update` 會依 `enabled` 換成正常停頓或一直停)。`Walker` 加 `held`、記住上次 range。`update` 遇到 held 只做「範圍變小時夾回」。`motion` 回 `held`,held 時 `moving:false`。`othersOf`/`positions` 不用改。
- `src/overlay/world/world.ts:60,150` -- `World` 加 `emit(event: FrameEvent)`:排進下一個 tick,接在 `tickEvents(...)` 之後;world 因沒有 actor 而停下時清空。
- `src/overlay/world/grab.ts`(新) -- 純邏輯控制器(無 DOM):`createGrab({ wanderer, world, view })`,`begin(sessionKey, point)` 由 `view().actors` 查 actorId、記下「原點 − 游標」偏移、`wanderer.grab` 成功才 `world.emit(begin)`;`move(point)`→`dragTo(point+偏移)`;`end()`→`drop`+`emit(end)`;`held()` 回目前 actorId;`onView(view)` 發現被捏的 actor 不在了就結束並送 `end`。
- `src/overlay/canvas-input.ts` -- options 加選用 `grab: Pick<Grab,'begin'|'move'|'end'>`。新增 `onMouseDown(point, button)`(左鍵、命中 hit area → `grab.begin`,回傳是否要 preventDefault)、`onMouseUp(point, button)`;`onMouseMove(point, buttons?)` 在按住時改呼叫 `grab.move`,`buttons` 沒有左鍵就當放開。按住期間 `setAreas`/`onMouseMove`/`onMouseLeave` 不套用 pointer 步驟(不送 `over:false`,areas 照存);放開時用 `pointerMoved(pointer, 放開點, areas)` 重新判斷。按住時 `onContextMenu` 回 true 但不送 `canvas:context-menu`。更新檔頭註解。
- `src/overlay/world/wander-stage.ts:44,74` -- `placing()` 多回 `held`(=`grab.held()`,由 options 傳入的函式)。
- `src/overlay/renderer/scene.ts:211,528` -- `SceneInput` 加選用 `held?: string`;排序時被捏的 actor 放最後(最上層、hit area 也在最後)。
- `src/overlay/pack-host/stage-messages.ts:276,286` -- 推 `input.events` 時，包沒宣告 `GRAB_API_VERSION` 就濾掉 `grab`;`motionOf` 帶 `held`(沒位置時 `held:false`)。更新檔頭註解。
- `src/overlay/main.ts:114,145,324-334` -- 把 `createCanvasInput` 移到 `world` 建立之後並傳 `grab`;`onView` 呼叫 `grab.onView(view)`;加 `mousedown`/`mouseup` 監聽(命中才 `preventDefault`),`mousemove` 多傳 `event.buttons`;檔頭註解補一段。
- `src/main/windows/canvas-window.ts:158` -- macOS 加 `acceptFirstMouse: true`:畫布是不會成為 key 的 panel,沒有它左鍵第一下只會「啟動視窗」、送不進頁面(右鍵不受影響，所以 4.3 沒遇到)。`test/main/windows-canvas.test.ts:248` 一起改。
- `docs/pack-api-v1.md:300,396,398,621` -- `motion` 加 `held`;`events` 加 `grab`(1.1、任何一包的 actor、送所有有 actor 的包、下一則 frame 送達、包收不到原始滑鼠事件);5.1 遊走段補「被捏起來時停止遊走，放開後從放下處繼續」;第 9 節「目前只實作了」改寫。
- 測試：`test/overlay/wander.test.ts`、`world.test.ts`、`canvas-input.test.ts`、`stage-messages.test.ts`、`scene.test.ts`、`wander-stage.test.ts`,新增 `test/overlay/grab.test.ts`;`test/shared/pack-api/messages.test.ts` 的 motion fixture 要補 `held`。
- **Shared files touched(只新增):** `src/shared/pack-api/messages.ts`、`version.ts`(新 schema、欄位、常數)、`src/main/windows/canvas-window.ts`(一個選項)、`docs/pack-api-v1.md`。B 線在 `src/main/detection/`,不重疊。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/pack-api/messages.ts`、`version.ts` -- `grab` 事件、`motion.held`、`GRAB_API_VERSION` -- 兩端合約，沙盒據此檢查。
- [x] `src/overlay/world/wander.ts`、`world.ts`、新 `grab.ts` -- 捏住、拖動、放下、事件排程 -- 位置與事件只歸 world。
- [x] `src/overlay/canvas-input.ts`、`wander-stage.ts`、`renderer/scene.ts`、`pack-host/stage-messages.ts`、`overlay/main.ts` -- 滑鼠接線、按住不穿透、被捏者在最上層、1.0 濾掉 `grab`、`held` 送包。
- [x] `src/main/windows/canvas-window.ts` -- macOS `acceptFirstMouse`。
- [x] `docs/pack-api-v1.md` -- 寫進合約。
- [x] 測試 -- 矩陣主路徑：捏起來/拖動/夾邊/放開恢復、按住不送 `over:false`、漏掉放開、捏住時離場送 `end`、1.0 包濾掉 `grab`、`held` 進 frame、被捏者排最後。

**Acceptance Criteria:**
- Given 角色在畫面上走，when 左鍵按住它拖動，then 角色跟著游標、不再自己走，拖到螢幕邊會停在邊上;游標拖出角色外也不會點到底下的視窗。
- Given 正拖著角色，when 放開左鍵，then 角色留在放開的位置，過一會兒從那裡繼續走;之後點空白處會點到底下的視窗。
- Given 拖著的角色經過別的角色，then 被拖的那隻畫在上面。

## Spec Change Log

## Review Triage Log

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| VG | `overlay/main.ts` 的 DOM 監聽、`event.buttons`、`grab.onView`、`held` 接線沒有測試跑到 | gap | 預先驗證：拿掉任一行測試仍全綠 | 不修:AC 三條主路徑已由使用者 2026-12-11 預覽確認(選 A);repo 沒有驅動滑鼠的 e2e,toml 只修 AC 主路徑未驗證的 gap |
| BH | `release()` 裡 `grab.move` 丟例外會跳過 `grab.end` | false | `grab.move`→`wanderer.dragTo` 只有 Map 查詢與 `clampInto` 算術，沒有會丟例外的路徑 | 拒絕 |
| BH | `wanderer.drop` 丟例外時 `end()` 不送 `grab end` | false | `drop` 只查 Map、改欄位，沒有會丟例外的路徑 | 拒絕 |
| BH | 文件保證每個 `begin` 都有 `end`,但包中途加入(`init` 不補歷史、沙盒重建)會只收到 `end` 或第一則就 `held:true`,截斷也可能砍掉 `begin` | medium | `stage-messages.ts` 的 `init` 清空事件、沒有己方 actor 時不留事件;包作者照文件寫配對邏輯會出錯 | patch:文件改寫成「舞台每個 begin 都送 end,但包中途加入或沒有己方 actor 時可能只看到 end 或漏掉 end;己方以 `motion.held` 為準」 |
| BH | 按下放開在同一個 tick 內，包只會看到 `held:false` 加上 begin/end | low | 只點一下的測試正是這個情況;只看 `held` 的包會漏掉快速點擊 | patch:文件補一句「要對每次捏都有反應請看 `grab` 事件」 |
| BH | 文件 3.3 節的前後順序仍只寫依 y 排序 | low | `pack-api-v1.md:199,213` 未提被捏者在最上層(RP-25) | patch |
| BH | `motion.held` 與 `stage.hold` 名字相近，包作者會混淆 | low | `stage.hold` 已列在 8.2;改名不行(epics.md:793 AC 指定 `frame.motion.held`) | patch:文件補一句兩者無關;不改名 |
| BH | `grab.begin` 的 `origin === undefined` 分支走不到，註解誤導 | low | `wanderer.grab` 為 true 代表 walker 存在,`positions(t)` 走遍所有 walker | patch:刪掉分支 |
| BH | Control+左鍵不捏的規則套用所有平台;且排在 `holding` 判斷之前 | low | Windows 上 Ctrl+拖曳不常見，已告知使用者取捨;修法要加平台參數。後半要「漏掉放開且沒移動就 Ctrl+點」才會發生 | 拒絕 |
| BH | sprint-status 是 in-progress、spec 是 in-review;spec 不在 diff 內 | false | step-05 會同步成 `review`;spec 依 toml 規則排除在審查 diff 外 | 拒絕 |
| BH | 幾條新分支沒有測試(放不下時置中、`emit` 上限、未放好位置的 actor) | low | 都不是 AC 主路徑;toml 測試政策只補 AC 主路徑 | 拒絕 |
| BH | main.ts 接線沒測試、沒有 dataset 掛鉤給 e2e(同 VG) | gap | 同 VG 第 1 列 | 拒絕(同 VG) |
| BH | `grab.test` 用魔術數字 `11_000` | low | 暫停上限常數改了測試會以難懂的方式失敗;改用常數是直接替換 | patch |
| ECH | `release()` 裡 `move` 丟例外跳過 `end`(同 BH 第 1 條) | false | 同上 | 拒絕 |
| ECH | 拖動中放開，areas 還是上一畫面格的，游標在放下的角色上卻送 `over:false` | low | 最多差一個畫面格(30 fps);游標一動就用新 areas 重新判斷;修法要加狀態 | 拒絕 |
| ECH | Windows/Linux 上 Ctrl+左鍵被吞掉(同 BH Control 那條) | low | 同上 | 拒絕 |
| ECH | 包的最後一個己方 actor 離場後，收不到別包角色的 `grab end` | medium | 與 BH「包中途加入」同因：事件只送有己方 actor 的包，跟 `enter`/`leave` 同一套規則 | patch(併入文件改寫) |
| ECH | 包在捏住中 `init`/重建，只收到 `end` | medium | 同上 | patch(併入文件改寫) |
| ECH | 別的角色的名牌蓋在被拖的角色上 | low | 名牌層依 3.8 設計在所有角色之上;改圖層不是直接修正;使用者預覽已確認 | 拒絕 |
| ECH | 漏掉放開時角色跳到游標現在的位置 | false | 凍結矩陣「漏掉放開：視同在該點放開」正是這個行為 | 拒絕 |

## Design Notes

- 偏移：`begin` 記 `origin − cursor`,之後 `dragTo(cursor + 偏移)`,所以捏哪裡就拎哪裡，不會跳到游標中心。
- 為什麼按住期間整個跳過 pointer 步驟而不是改 `pointer.ts`:pointer.ts 是 4.2 的純規則，4.2 spec 寫明不改;按住只是暫時凍結，放開時用同一套規則重新算一次就回到正確狀態。
- `drop` 用 `untilT: Infinity` 的 `stop`,重用 `update` 既有的「重新開始遊走：先停一下」分支，不遊走的角色則自然停在放下處。

## Verification

**Commands:**
- `npx vitest run test/overlay test/shared/pack-api/messages.test.ts test/main/windows-canvas.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤

**Manual checks (if no CLI):**
- 使用者預覽：照三條 AC 操作(macOS 第一下左鍵就要能捏起來)。

## Implementation Notes

### 第 1 層(合約、world、stage-messages)

- **合約:** `messages.ts` 新增 `GRAB_PHASES`、`grabEventSchema`(strict,`{ type:'grab', actorId, phase }`)並加進 `frameEventSchema`;`frameActorMotionSchema` 加必填 `held`。`version.ts` 新增 `GRAB_API_VERSION`(1.1),`PACK_API_VERSION` 註解改寫。`pack-api/index.ts` 本來就 `export *`,不用改。
- **wander.ts:** `Walker` 加 `held`、`range`(每次 `step`/`arrive` 記下;不在 members 的那 tick 沿用舊的)。`grab` 把 leg 換成 `positionAt(leg, t)` 的 `stop`/`Infinity`,所以捏在兩個 tick 中間也不會跳。`dragTo` 立刻改 leg(不等 tick),畫面每一格都跟得上游標。held 時 `update` 只做:range 為 null → 站到中心;不在 range 內 → 夾回;其餘不動(`enabled` 不管)。`drop` 只把 `held` 關掉、leg 設成原地 `stop`/`Infinity`,交給既有分支處理停頓或一直停。`motion` 的 `moving` 仍看 leg,held 時 leg 一定是 stop,所以自然是 false。
- **world.ts:** `emit` 的事件排在下一 tick 的 `tickEvents` 之後。決定:在 tick 裡就整批取走,所以「因沒有 actor 停下時清空」實際上是由最後那一個 tick 帶走;另外加了一道防護——舞台沒有 actor、也沒有待告知的 `leave` 時 `emit` 直接丟掉,免得事件留到下一輪。暫停時事件保留到恢復後的第一個 tick。待送事件上限 `FRAME_EVENTS_MAX`(留最新的,RP-10)。
- **grab.ts:** `begin` 先 `end()` 掉還捏著的那隻(漏掉放開又按下 → 先 `end` 再 `begin`,保住每個 `begin` 都有 `end`),再由 `view().actors` 用 sessionKey 查 actorId;`wanderer.grab` 成功才記偏移並 `emit(begin)`(成功就一定有位置，不另設分支),回傳 boolean 給 canvas-input 判斷要不要 preventDefault。`end()` 可重複呼叫(先把 `holding` 清掉再 `drop`/`emit`,丟例外也不會卡住,RP-05)。`onView` 發現被捏的 actorId 不在 StageView 就 `end()`。
- **stage-messages.ts:** 新增 `eventsFor`:包沒宣告 `GRAB_API_VERSION` 就在推進 `state.events` 前濾掉 `grab`(所以 1.0 包連暫存都不會有)。`motionOf` 多帶 `held`,沒位置時 `held:false`。
- **給第 2 層:** `Grab` 介面是 `begin(sessionKey, point): boolean`、`move(point)`、`end()`、`held(): string | undefined`(actorId)、`onView(view)`;point 型別用 `WorldPoint`(與 `pointer.ts` 的 `Point` 結構相同)。「漏掉放開,視同在該點放開」要在 canvas-input 先 `grab.move(該點)` 再 `grab.end()`,grab 本身的 `end()` 不帶座標。`grab.onView` 與 `world.onView` 在 main.ts 的先後順序不影響結果(事件都等下一個 tick)。
- **意外:** `held` 改成必填後,型別逼著改了兩個不在第 1 層清單的測試:`test/overlay/wander-stage.test.ts`(假 wanderer 補 `grab`/`dragTo`/`drop` 空實作、motion 補 `held:false`)和 `test/overlay/pack-host-draw.test.ts`(motion fixture 與期望值補 `held:false`);都只做最小修改。新增 `grab.ts` 與新匯出後已跑 `npm run codemap` 更新 `CODEMAP.md`;第 2 層改完後要再跑一次。

### 第 2 層(滑鼠接線、繪製順序、canvas window、文件)

- **canvas-input.ts:** options 加選用 `grab`。自己記一個 `holding`(左鍵從捏起來那一下到放開為止),跟 `grab.held()` 分開:被捏的 actor 離場後左鍵其實還按著，穿透仍要等放開才重新判斷。按住期間 `setAreas` 照存 areas 但不套用 pointer 步驟,`onMouseMove` 改呼叫 `grab.move`,`onMouseLeave` 什麼都不做;`onContextMenu` 回 true 不送 IPC。放開統一走 `release(point)`:先把 `holding` 清掉，再 `grab.move(放開點)`、`grab.end()`,`finally` 裡用 `pointerMoved(pointer, 放開點, areas)` 重新判斷(RP-05:`end` 丟例外也不會卡在按住)。三個入口都走它:`mouseup`(左鍵)、`mousemove` 的 `buttons` 沒有左鍵位元(漏掉放開)、按住時又收到左鍵 `mousedown`(漏掉放開又按下:先放開再重新 `begin`)。`buttons` 沒傳就當沒變。`pointer.ts` 沒改。
- **決定(規格沒寫):** 按著 Control 的左鍵不捏(`onMouseDown` 第三個參數 `ctrlKey`)。macOS 的 Control+按一下是右鍵，同一下還會跟著 `contextmenu`;若照樣捏起來，按住時的 `onContextMenu` 會把選單吃掉，等於改了 4.3 的行為。代價是 Windows/Linux 按著 Control 也拖不了。
- **wander-stage.ts:** options 加必填 `held: () => string | undefined`(比照 `troubled` 不給預設，免得 main.ts 漏接);`placing()` 多回 `held`。
- **scene.ts:** `SceneInput.held?: string`;排序鍵改成「是不是被捏的」再看 `y`,所以被捏的那隻在 `actors` 與 `areas` 都排最後;`held` 指到沒畫的 actor 或沒給時跟原本一樣。
- **main.ts:** `createCanvasInput` 移到 `world` 之後(`grab` 要 `world`),`context` 仍在它之後建立。`wandering` 的 `held` 與 `grab` 的 `view` 都是延遲取值的閉包。`mousedown`(命中才 `preventDefault`,帶 `event.button`、`event.ctrlKey`)、`mouseup` 掛在 `window`;`mousemove` 多帶 `event.buttons`;`onView` 在 `packHost.onView` 之後、`context.onView` 之前呼叫 `grab.onView`。
- **canvas-window.ts:** macOS 選項加 `acceptFirstMouse: true`,`canvasWindowOptions` 與檔頭註解補說明;測試新增一條「只有 macOS 有」(比照 `enableLargerThanScreen`)。
- **docs/pack-api-v1.md:** 5.1 加「被捏起來」一條、面向那條補 `held`;第 7 節 `motion` 改 `{ moving, facing, held }`(含沒位置時的預設值),`events` 下加 `grab`;第 9 節「目前只實作了」改寫，下一條的「新的事件舞台也還不會送」改成「還沒實作的事件」。
- **第 1 層:** 沒有改動;介面照交接說明用起來沒有問題。
- **沒驗到的(RP-14、RP-21):** main.ts 的 DOM 監聽與接線只有型別檢查，沒有單元測試跑到(拿掉某行測試仍會綠);要靠使用者照 AC 手動預覽或之後補 e2e。macOS 上 `acceptFirstMouse` 的效果、拖出視窗後 Chromium 是否仍送 `mouseup`、Control+按一下時 `mousedown` 的 `button` 是不是 0,都是依平台行為推定，沒有實測。Windows 沒測。
