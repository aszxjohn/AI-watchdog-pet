---
title: 'Story 4.1 角色遊走'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'aa76f1a50a2f45eb2c0f099df633d8205f36eb9f'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色目前在畫面右下排成一排、永遠不動;固定參數「遊走偏好」(`wander`)已在設定裡，但沒有地方用它。排列也不看工作區，Dock／工作列在側邊或上方時角色會壓在上面擋點擊。

**Approach:** 在 `overlay/world` 新增遊走：舞台決定每個角色的位置，在所選螢幕的工作區內走走停停，照 `areas`(九宮格軟偏好)、`activity`(停多久)、`speed`(走多快)活動;`enabled` 關掉就停在出場點。位置以舞台時間計算，畫面每格依當下時間算位置(走起來平順)，暫停時跟著停。每個 tick 以 `frame.motion` 告訴包是否移動與面向。

**使用者決定(2026-12-01):**
- 4.1 就把舞台角色包 API 升到 1.1。`motion: { moving, facing }` 只送給宣告 1.1 的包;1.0 包照常運作。1.1 其餘內容在 Epic 4 逐步補齊。
- 1.0 的包看不到面向，由舞台替它左右鏡像：假設 1.0 包都畫成面向左，角色面向右時整隻角色(圖、bitmap、粒子、`bounds` 裁切、`hitbox`、名牌位置)以本地原點左右翻轉;名牌文字本身不翻。1.1 的包舞台不翻，由包自己依 `facing` 換圖。
- 規格超過建議長度但保留一份，實作照規則分層交給 2～3 個實作代理。

## Boundaries & Constraints

**Always:**
- 位置只歸 `overlay/world`;包拿不到座標。受擊框、名牌、`bounds` 都跟著角色位置走。
- 活動範圍＝所選螢幕的工作區(StageView `canvas` 新增選填 `workArea`，沒有時用整個畫布);九宮格切在這個範圍上。受擊框(連同它的鏡像)整個留在範圍內。
- 遊走演算法沿用舊版「方向輪盤」:從現在位置往 16 個方向各取一個候選點(一步長＝角色高度的倍數，丟掉會出界的);以「偏好機率」只挑靠近偏好格的候選(權重 exp(−4·d/σ)，d＝受擊框中心到最近偏好格的距離，σ＝半格高)，其餘次數各方向同權重;離其他角色(位置與目的地)約兩個身高內的候選權重壓低。
- 新角色出場在偏好格內、盡量離別人遠;`enabled` 關的角色停在出場點。
- 面向：往左走 `left`、往右走 `right`，垂直移動或停下時保持原面向，初始 `left`。
- 數值(速度、停留時間、步長、偏好機率、個人空間)只在 `src/shared/constants.ts` 定義一份。
- 共用檔只新增，不改名、不刪(B 線要能編譯)。actor 依 y 排序繪製(沿用)。

**Never:**
- 不做 4.2 之後的東西：捏起來、`held`、招式、`stage.hold`/`face`、碰撞事件。
- 包不能指定位置;不用放寬 `bounds` 當位移解法。不改示範角色包。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| 一般遊走 | `wander` 預設 | 停 5～10 秒 → 朝新點走(中速)→ 再停;大多時間在下排 | N/A |
| 不遊走 | `enabled: false` | 停在出場點，`moving` 恆為 false | N/A |
| 偏好上排 | `areas: [0,1,2]` | 大多時間在上排，偶爾經過其他格 | N/A |
| 1.0 包往右走 | 面向 `right` | 整隻角色左右鏡像，名牌文字正常 | N/A |
| 換螢幕或工作區變小 | 範圍改變 | 下一個 tick 起超出的角色收回範圍內、重選目的地 | N/A |
| 範圍放不下角色 | 受擊框比範圍大 | 站在範圍中心不動 | 不報錯 |
| 暫停(睡眠/鎖定) | world 不 tick | 停在原處，恢復後從原處繼續 | N/A |

</frozen-after-approval>

## Code Map

- `src/overlay/world/layout.ts` -- 現在的一排 `rowLayout`;保留當 `buildScene` 的預設 `place`(既有測試在用)，正式畫面改用遊走位置。
- `src/overlay/world/world.ts` -- 節拍唯一擁有者，`onTick({t, events})`;`time()` 暫停時不動，畫面用它算位置。
- `src/overlay/renderer/scene.ts` -- `buildScene` 的成員解析迴圈(packs/characters/look → bounds、scale、character)抽成可匯出函式給遊走共用;`place` 參數本來就為 Epic 4 留的;`hitAreaOf`、badge `anchor` 要套鏡像;y 排序在檔尾已有。`SceneInput` 加選填 `facing(actorId)`;`look.manifest.apiVersion` 判斷 1.0。
- `src/overlay/renderer/pixi-stage.ts:883` -- `node.container.scale.set(actor.scale)`:鏡像時 x 用負值(mask、sprite、bitmap、粒子都在 container 裡，會一起翻);`:812` 名牌位置用 anchor，在 badge layer，文字不翻。
- `src/overlay/main.ts:125` -- `createWorld({ onTick })` 接 pack-host;`drawFrame()` 呼叫 `buildScene`。
- `src/overlay/pack-host/stage-messages.ts` -- `composeTick`:`frame.actors` 每筆加 `motion`(包的 `apiVersion` minor ≥ 1 才帶);`host.ts:952` 的 `tick()` 呼叫它，`look.manifest.apiVersion` 拿得到。
- `src/shared/pack-api/messages.ts:146` -- `frameActorSchema`(strict);`src/sandbox/worker-bootstrap.ts:1011` 用 `stageMessageSchema` 驗收，所以 `motion` 必須是選填。
- `src/shared/pack-api/version.ts` -- `PACK_API_VERSION` 改 1.1 與註解。寫死版本的測試要跟著改:`test/shared/pack-api/version.test.ts`、`test/main/packs-inspect.test.ts:900-933`(「較新」改 1.2)、`test/panels/pack-import.test.ts:62,137,144,304`、`test/panels/pack-list.test.ts:252,256`(只改期待字串;這兩個是 B 線區域，已通知 B 線)。
- `src/shared/pack-api/fixed-params.ts` -- `wanderSchema`;有效值已在 StageView `characters[key].fixed.wander`。
- `src/main/windows/displays.ts` -- `ScreenDisplay`、`toStageDisplays`、`resolveCanvasPlacement` 帶 Electron `Display.workArea`;`stage-sources.ts` 的 `same()` 是 JSON 比對，工作區變化自動觸發，不用改。
- 舊版演算法參考:`git show origin/Demo:Sources/System/Character.swift` 第 404～470 行(`Wander.next`、`cellDistance`)。
- **Shared files touched(只新增):** `src/shared/stage-view.ts`(display、canvas 加選填 `workArea`;B 線改同檔的 `stageCharacterSchema`，不同段)、`src/shared/constants.ts`(檔尾)、`src/shared/pack-api/messages.ts`、`src/shared/pack-api/version.ts`、`src/main/windows/displays.ts`、`docs/pack-api-v1.md`、上列兩個 `test/panels/` 測試的期待字串。

## Tasks & Acceptance

**Execution:**
- [x] 第 1 層(共用契約):`src/shared/stage-view.ts`、`src/main/windows/displays.ts` -- display 與 canvas 加選填 `workArea`(螢幕座標、取整);`src/shared/constants.ts` -- 遊走常數：速度 slow/medium/fast＝50/100/200 基準像素/秒(×大小)、停留 low/medium/high＝12～24/5～10/1.5～4 秒、步長 1.5～4 個受擊框高、偏好機率 0.7、16 方向、個人空間 2 個身高;`src/shared/pack-api/messages.ts`、`version.ts` -- `frameActorSchema` 加選填 `motion: { moving: boolean, facing: 'left'|'right' }`，API 升 1.1，並修上列寫死版本的測試。
- [x] 第 2 層(遊走):`src/overlay/world/wander.ts`(新) -- 純邏輯、亂數與時間傳入：成員同步(出場、離場、範圍改變收回)、走停狀態機、`positions(t)`、`motion(actorId)`;`test/overlay/wander.test.ts`。
- [x] 第 3 層(接線):`src/overlay/renderer/scene.ts`、`pixi-stage.ts`、`src/overlay/main.ts` -- 抽出成員解析;`onTick` 先推進遊走再 `packHost.tick`;`drawFrame` 以 `world.time()` 取位置;1.0 包面向右時鏡像。`src/overlay/pack-host/stage-messages.ts`、`host.ts` -- `frame` 依包版本帶 `motion`。`docs/pack-api-v1.md` 第 5.1、7、9 節補遊走、`motion`、1.0 鏡像。測試只補 `scene.test.ts`(鏡像)、`stage-messages.test.ts`(motion)、`windows-displays.test.ts`(workArea)的主路徑。

**Acceptance Criteria:**
- Given 畫布上有角色且 `wander` 為預設，when world 持續推進，then 角色在工作區內走走停停，模擬多次後在下排的時間比例明顯高於三分之一，且受擊框從不超出工作區。
- Given 某角色 `enabled: false`，when world 推進，then 位置不變、`motion.moving` 恆為 false。
- Given 宣告 1.1 的包的角色正往右走，when 這個 tick 送 `frame`，then `actors[].motion` 為 `{ moving: true, facing: 'right' }`;宣告 1.0 的包的 `frame` 沒有 `motion`。
- Given 1.0 包的角色面向右，when 繪製，then 它的 container x 縮放為負、受擊範圍與名牌位置跟著鏡像。
- Given 兩個角色上下重疊，when 繪製，then y 較大的畫在上面。

## Implementation Notes

**第 1 層(完成):** `workArea` 是螢幕 DIP(同 `bounds`)，世界座標要減 `bounds.x/y`，並與畫布 `{0,0,width,height}` 取交集;`describePlacement` 有工作區時多寫一段。常數名:`WANDER_SPEED_DIP_PER_SECOND`、`WANDER_PAUSE_MS`(毫秒)、`WANDER_STEP_HEIGHTS`、`WANDER_PREFERRED_CHANCE`、`WANDER_DIRECTIONS`、`WANDER_PERSONAL_SPACE_HEIGHTS`。`messages.ts` 新增 `Facing`、`FrameActorMotion`。
- 給第 2 層：演算法內部係數(權重的 4、個人空間下限 0.03、找不到候選時步長減半最多 4 次、方向抖動 ±0.1 rad)未進常數，由第 2 層決定。
- 給第 3 層:`test/overlay/stage-messages.test.ts` 第 107、669 行的隱私測試仍斷言沒有 `motion`，要改成「1.0 包沒有」;`stage-messages.ts:32` 註解要改;`docs/pack-api-v1.md` 未動;`STAGE_ROW_*` 註解「Until characters wander」要更新。

**第 2 層(完成):** `src/overlay/world/wander.ts` 匯出 `createWanderer({ random? })`(預設 `Math.random`)、`wanderAreaOf(canvas)`(工作區轉世界座標並與畫布取交集，沒有或不相交時用整個畫布)、型別 `Wanderer`、`WanderMember { key, hitbox, scale, wander }`、`WorldRect`。測試 `test/overlay/wander.test.ts`。
- 給第 3 層(接線):
  - 跟 world 同壽命建一個 `wanderer`。`onTick({ t })` 裡、`packHost.tick` 之前，`view.canvas` 不為 null 時呼叫 `wanderer.step(t, wanderAreaOf(view.canvas), members)`;`members` 是抽出的成員解析結果(StageView 順序，placeholder／troubled 的也要給)，每筆 `{ key: actorId, hitbox: character.hitbox, scale: fixed.scale, wander: fixed.wander }`。canvas 為 null 時不呼叫(位置保留)。
  - 不在 `members` 的 actor 立即移除，再出現就重新出場:換包版本時 look 暫缺的那幾個 tick 會讓角色換位置，接線時可考慮(非必要)。
  - `drawFrame`:`buildScene({ ..., place: () => wanderer.positions(world.time()) })`。`positions` 只讀，每格呼叫無副作用。
  - `wanderer.motion(actorId)` 回 `{ moving, facing }`(以最後一次 `step` 為準)，不在場回 `undefined`。1.1 包的 `frame.actors[].motion` 用它(`undefined` 時建議送 `{ moving: false, facing: 'left' }`);scene 的 `facing(actorId)` 用 `wanderer.motion(id)?.facing ?? 'left'`。
- 主 session 決定(第 3 層照做):actor 還在 StageView `actors` 裡、只是這個 tick 暫時解析不出成員(換包版本時 look 還沒到、角色暫缺)時，保留它在 wanderer 裡的位置與狀態(原地不動)，不移除、不重新出場;只有從 StageView `actors` 消失才移除。請調整 `step` 的介面(例如多傳在場的 actorId 集合)並補一個測試。
- 第 2 層的取捨(spec 沒寫死的部分):受擊框中心取「受擊框與鏡像聯集」的中心(x＝本地原點，翻面不影響);橫向位移 < 0.2×距離(約 11.5° 內)算垂直、保持面向;出場從 16 個偏好格內的隨機點取離別人最遠的;`enabled` 走到一半關掉 → 停在當下位置(不回出場點);放不下時站中心，之後放得下就從中心繼續;`speed`／`activity` 改變從下一段起生效;找不到候選時原地再停一段。內部係數(權重 4、個人空間下限 0.03、步長減半最多 4 次、方向抖動 ±0.1 rad、垂直 0.2、出場 16 次)是 `wander.ts` 的模組常數。

**第 3 層(完成):** `scene.ts` 抽出 `sceneMembers(view, look)` → `{ members, missing }`(`SceneMember` 同時是 `RowMember` 與 `WanderMember`，直接交給 `wanderer.step`);`SceneInput.facing` 選填(預設 `left`);`SceneActor.mirrored?: true` 只在 1.0 包面向右時出現，`hitbox`(滑鼠範圍)與 badge `anchor` 在 scene 先鏡像，sprite／bitmap／粒子／佔位／`bounds` 原樣交給 `pixi-stage.ts` 以 container x 縮放為負翻轉。版本判斷用 `src/shared/pack-api/version.ts` 新增的 `MOTION_API_VERSION`、`declaresAtLeast()`(只新增)。`PackTickInput` 加必填 `apiVersion`、`motion`;`PackHostOptions.motion` 選填(預設 `undefined` → 1.1 包收到 `{ moving: false, facing: 'left' }`)。`overlay/main.ts`:`onTick` 先 `wander(t)` 再 `packHost.tick`(`try/finally`，遊走丟例外包仍收到 tick);`drawFrame` 用 `place: () => wanderer.positions(world.time())` 與 `facing`。
- 主 session 決定已照做:`wanderer.step(t, area, members, onStage)` 多一個必填 `onStage`(StageView 的 actorId 集合);在台上但這個 tick 解析不出成員的 actor 原樣保留(不推進、不移除、回來不重新出場)，只有離開 `onStage` 才移除;測試在 `wander.test.ts`。
- 文件:`docs/pack-api-v1.md` 5.1(遊走怎麼運作)、7(`motion`)、9(舞台實作 1.1、1.0 鏡像)，另在 3.3 加一句指向鏡像。`STAGE_ROW_*` 與 `layout.ts` 的「Until characters wander」註解已改。
- 測試:`scene.test.ts`(鏡像、`sceneMembers`)、`stage-messages.test.ts`(1.1 帶 `motion`、1.0 不帶;隱私測試改為「1.0 包沒有」且預設 motion 非空)、`windows-displays.test.ts`(workArea 取整、放置帶副本、log 行)、`pixi-stage.test.ts`(AC 的 container x 縮放為負;spec 的測試清單沒列這個檔，但 AC 要求只能在這裡驗)。
- 審查後補(主 session 指示):接線移到 `src/overlay/world/wander-stage.ts` 的 `createWanderStage({ wanderer, packHost, view, look, time })`(`onTick` 先 step 再 `packHost.tick`，`placing()` 給 `buildScene` 的 `place`／`facing`)，`main.ts` 只呼叫它，測試 `test/overlay/wander-stage.test.ts`;`pack-host-draw.test.ts` 加 host 層級案例(1.1 look 的 `frame` 帶 `motion` option 的值，1.0 沒有);`wander.test.ts` 加「停著的、`enabled: false` 的角色在範圍縮小後收回且仍停著」;`pixi-stage.ts` 的 actor container 位置對齊整數裝置像素(`onDevicePixel`);`display.ts` 註解改成上限是為 CPU/GPU 預算、走路最多 TICK_HZ fps;文件 8.2／9 寫明 1.1 目前只實作 `motion` 的 `moving`／`facing`(`from`、`moves`／`stateMoves`、`projectiles` 物件寫法、新事件都還沒有，manifest 帶了會被拒)、1.1 包的 `bounds`／`hitbox`／`anchor` 舞台不翻，5.1 補邊緣走得較短與停著的收回後繼續停。
- 仍未涵蓋:`main.ts` 把 `motion: (actorId) => wanderer.motion(actorId)` 傳給 `createPackHost` 這一行本身沒有測試(host 層級已測 option 有被用);`declaresAtLeast` 只經 scene／stage-messages／pack-host 間接測到。

## Spec Change Log

## Review Triage Log

第 1 輪(2026-12-01):Blind Hunter 14 條(B1–B14)、Edge Case Hunter 4 條(E1–E4)、Verification Gap 5 個缺口(VG1–VG5)與 1 條其他發現(VO1)。

| 發現 | 內容 | 判定 | 去向 | 依據 |
|---|---|---|---|---|
| VG1、B10(host 部分) | pack-host 把 `apiVersion`、`motion` 交給 `composeTick` 沒有測試;拿掉 `main.ts` 的 `motion` 選項全綠 | medium | patch | 驗證缺口已附證據;AC3 主路徑。在 `pack-host-draw.test.ts` 加 1.1 look + `motion` 選項，斷言送出的 frame 帶 motion、1.0 不帶 |
| VG2、B9 | overlay `main.ts` 的遊走接線(tick 順序、工作區、`place`/`facing`)沒有測試(RP-14) | medium | patch | 驗證缺口已附證據;AC1 主路徑。照 spec-3-6-stability 的做法把接線抽成 overlay/world 的小模組再測 |
| VG3、B11(停著時縮範圍) | 範圍縮小時「停著」與 `enabled: false` 的角色收回沒有測試 | medium | patch | 驗證缺口已附證據;矩陣「換螢幕或工作區變小」只測了走路中的角色 |
| B6 | actor container 用浮點位置，貼圖 linear 取樣，停在非整數位置的角色會一直糊;名牌對齊裝置像素、身體不對齊，走路時相對抖動 | medium | patch | `pixi-stage.ts:885` 直接 `position.set(actor.x, actor.y)`;遊走前排成一排時位置是整數。用既有 `onDevicePixel` 對齊 |
| B1、E4、B2、VO1 | 文件 8.2 寫「v1.1 起必須帶 `from`」，舞台現在是 1.1 卻收不到 `from`;1.1 包用到還沒實作的 manifest 欄位會被當格式錯誤而非版本太新 | low | patch | 屬使用者「1.1 在 Epic 4 逐步補齊」的決定;只改文件 8.2、9 節，寫明哪些 1.1 項目尚未實作、現在不要用 |
| B4 | 1.1 包面向右時舞台不翻 `bounds`/`hitbox`/`anchor`，不對稱的框會切到圖或偏移 | low | patch | 使用者決定 1.1 由包自己畫面向;文件補一句：這三個框不會跟著翻，請對 x=0 對稱或兩邊都夠寬 |
| B12 | 文件 5.1:靠邊時步長會縮短;停著的角色遇範圍縮小只收回、繼續停，不會「重選目的地」 | low | patch | 文件與實作不一致，直接改文件字句 |
| B5 | render loop 上限 30 fps(`display.ts` `capFrameRate`)，遊走後註解理由已不成立，Design Notes 的 60 Hz 平順說法不成立 | low | patch + defer | 上限是既有設計(效能預算);只改註解，提高上限另記 deferred-work |
| VG4 | 「幾乎垂直地走保持面向」沒有測試 | low | reject | 不是驗收條件主路徑;依 bmad-build.toml 只補主路徑缺口 |
| VG5 | 走路中的個人空間權重沒有測試 | low | reject | 同上，軟偏好;依 toml 不記 deferred-work |
| E1 | 在台上但這個 tick 沒被 step 的角色，`motion` 仍是 moving | low | reject | 只在 look 暫缺(該包不收 frame)或 canvas 為 null(什麼都不畫)時發生;`positionAt` 到終點即停 |
| E2 | 寬或高 ≤ 0.5 的工作區被取整成 1×1，角色全站中心 | low | reject | Electron 實務上不會回報;要加防呆分支 |
| E3 | `enabled` 走到一半關掉停在當下，不回出場點 | low | reject | 這個版本沒有介面能切換(Epic 5);回出場點要走回去，是 4.9 `returning` 的範圍;文件已寫明現行行為 |
| B3 | 「1.0 畫成面向左」只寫在第 9 節，3.3 沒提 | false | reject | 3.3(`docs/pack-api-v1.md:213`)已加一句指向鏡像;鏡像是使用者明確選的 |
| B7 | 1.1 包的圖比舞台移動晚一個 tick，起步、轉身有幾格倒退 | low | reject | 架構 AD-27 已接受「包最多落後一則 frame，掉格只影響姿勢」;要等包回 draw 才走會大改節拍 |
| B8 | 範圍只看 hitbox,`bounds` 的圖和名牌可能超出工作區或被視窗邊切 | low | reject | spec 與 AD-27 的邊界都以 hitbox 為準;純外觀、多在非偏好的上排 |
| B10(其他) | 沙盒 `routeStageMessage` 沒有帶 motion 的正面案例;`declaresAtLeast` 沒有直接測試 | low | reject | `messages.test.ts` 已用 `stageMessageSchema` 驗帶 motion 的 frame;`declaresAtLeast` 經 scene／stage-messages 的 1.0／1.1 案例測到 |
| B11(其他) | 只測 medium 速度與停留;大小在走路中改變沒測 | low | reject | 不是驗收條件主路徑(依 toml) |
| B13 | 遊走丟例外時 world 每 tick 記一行 console | low | reject | 沒有已知會丟例外的路徑;限流要加狀態 |
| B14 | `wander.test.ts` 從 `src/sandbox/worker-bootstrap` 匯入 `seededRandom` | low | reject | 照派工規則重用既有 helper;沒有指出實際會壞的地方 |

## Design Notes

位置用「段」表示:`{ from, to, startT, endT }`(走)或 `{ at, untilT }`(停)，`positions(t)` 線性內插;選下一個點只在 tick 做，畫面每格只讀。30 Hz 的 tick 就不會讓 60 Hz 以上的畫面一格一格跳，暫停時 `world.time()` 不動，位置自然停住。

鏡像以本地原點(腳底中心)為軸:x → −x。受擊範圍 `{x, width}` → `{−x−width, width}`;名牌 anchor.x → −anchor.x。遊走的邊界用受擊框與其鏡像的聯集，翻面時不會出界。

## Verification

**Commands:**
- `npx vitest run test/overlay/wander.test.ts test/overlay/scene.test.ts test/overlay/stage-messages.test.ts test/main/windows-displays.test.ts test/shared/pack-api test/main/packs-inspect.test.ts test/panels/pack-import.test.ts test/panels/pack-list.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤
