---
title: 'Story 4.5 進場離場與靠近碰撞'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'c53442fa29765172d9b4090b8021e0104236cb7d'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色包現在只知道別的角色進場、離場(`enter`/`leave`,3.6 已有)和被捏(`grab`,4.4),不知道別的角色走近或碰到自己，所以不同包的角色沒辦法互動(FR15)。

**Approach:** `enter`/`leave` 維持現狀：換角色時 main/pool 會給新的 `actorId`,world 本來就會送舊的 `leave`、新的 `enter`,只補測試。角色包可以在 manifest 替每個角色宣告「靠近範圍」`near`:一到多個框(像遊戲的命中框),寫法同 `hitbox`。world 每個 tick 判斷：別的角色的 hitbox 進入或離開我的 `near` 任一框 → `proximity` near;兩隻的 hitbox 開始或停止重疊 → `proximity` touch。都是邊緣觸發，屬 API 1.1,1.0 包收不到;事件只帶兩個 `actorId`、`phase`、`kind`。

**決定(使用者 2026-12-11):** 靠近範圍由角色包定義，不用舞台常數(取代架構 AD-18「半徑是舞台常數」);用多個框，不做不規則輪廓(太難也太耗效能)。框照面向左來寫，角色面向右時舞台以腳底為軸左右翻(不分 1.0、1.1)。沒寫 `near` 的角色不會有 near(touch 照常)。原 AC 的狀態廣播 `state-broadcast` 拆成另一個 story(已記進 deferred-work,含「進場不廣播」的決定)。spec 超過 1,600 token,保留完整、分層實作。

## Boundaries & Constraints

**Always:**
- `proximity` 只由 `overlay/world` 產生，放進該 tick 的 events,排在 world 的 `enter`、`leave`、`grab` 之後。
- 收件規則沿用現有：送給所有有己方 actor 的包(含剛失去最後一隻、還欠一則 `frame` 的包),同包不過濾，關於自己角色的事件也會收到。1.0 包只收 `enter`/`leave`。
- 事件欄位只有 `type`、`actorId`、`otherActorId`、`phase`、`kind`,schema 為 strict。不帶 `packId`、`characterId`、顯示名稱、`sessionKey`、座標、距離。
- `{ actorId: A, otherActorId: B, kind: 'near' }` 表示「B 的 hitbox 在 A 的靠近範圍裡」,只看 A 的 `near`;B→A 另外用 B 的 `near` 判斷。touch 對稱，兩個方向各送一則。
- 已 begin 的,任一方離開舞台時送 `end`(排在它的 `leave` 之後)。
- 判斷用的 hitbox 跟滑鼠範圍同一組(乘大小、1.0 包面向右時鏡像);`near` 框乘大小、面向右時鏡像。
- 共用合約只新增。

**Never:** 不改 `enter`/`leave` 現有的順序與送法;不讓角色互相擋路;不送距離或座標;不碰 `src/main/detection/`;不做狀態廣播、`hit`、發射、招式、`stage.hold`/`stage.face`;不改 1.0 包收到的內容;`hitbox` 維持單一框。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 換角色 | session 換角色(pool 給新 `actorId`) | 同一個 tick:新的 `enter`、舊的 `leave` | N/A |
| 走進範圍 | B 的 hitbox 開始跟 A 的某個 `near` 框重疊 | 下一則 `frame`:`{ actorId: A, otherActorId: B, phase: 'begin', kind: 'near' }` | N/A |
| 換到另一個框 | B 從 A 的一個 `near` 框移到相鄰另一個框，中間沒離開 | 不送任何事件 | N/A |
| 碰到 | A、B 的 hitbox 開始重疊 | touch begin,A→B、B→A 各一則 | N/A |
| 分開 | hitbox 不再重疊;之後也離開 `near` | touch end(兩則);之後 near end | N/A |
| 轉身 | A 轉向右，`near` 翻到另一邊，B 因此進入或離開 | 照新的範圍送 begin 或 end | N/A |
| 拖著碰 | 使用者把 B 拖進 A 的範圍 | 一樣送(被捏也算) | N/A |
| 一出現就在範圍裡 | 新角色一進場就在別隻的範圍內 | 同一個 tick:`enter` 之後送 begin | N/A |
| 範圍中離場 | A 離場時跟 B 還有已 begin 的 near/touch | A 的 `leave` 之後送對應的 end | N/A |
| 暫時放不上 | actor 還在舞台但這個 tick 放不上(包外觀還沒載入) | 它的配對保持原狀，不送 begin/end | N/A |
| 沒寫 `near` | A 的角色沒宣告 `near` | 沒有 A→B 的 near;touch 照常 | N/A |
| manifest 不合規 | `near` 是空陣列、超過上限個數，或框的寬高不大於 0 | 安裝時拒絕並說明 | 照現有 manifest 錯誤流程 |
| 1.0 包 | 1.0 包有角色在場 | `frame` 只帶 `enter`/`leave`,不報錯 | N/A |
| 隱私 | 兩包同場 | 任何一包收到的事件裡都沒有別包的 `packId`、`characterId`、顯示名稱、`sessionKey` | N/A |

</frozen-after-approval>

## Code Map

- `src/shared/pack-api/manifest.ts:150-193` -- `characterSchema` 加 `near: z.array(localBoxSchema).min(1).max(NEAR_BOXES_MAX).exactOptional()`;新增常數 `NEAR_BOXES_MAX = 8`(比照 `MANIFEST_CHARACTERS_MAX` 放這裡)。`near` 不限在 `bounds` 內。manifest 經 `manifestSchema` 原樣傳到 overlay(`main/packs/overlay-manifest.ts` → `looks.ts`),`PackCharacter` 自動多 `near?`,不用改傳遞路徑。
- `src/shared/pack-api/messages.ts:122-159` -- 新增 `PROXIMITY_PHASES`(`begin`/`end`)、`PROXIMITY_KINDS`(`near`/`touch`)、`proximityEventSchema`(strict:`{ type:'proximity', actorId, otherActorId, phase, kind }`),加進 `frameEventSchema`(沙盒 bootstrap 用 `stageMessageSchema` 檢查收到的訊息，一定要進 union)。更新 `frameEventSchema` 註解。
- `src/shared/pack-api/version.ts:18-30,85-92` -- 比照 `GRAB_API_VERSION` 新增 `PROXIMITY_API_VERSION`(1.1);改 `PACK_API_VERSION` 註解。`pack-api/index.ts` 已 `export *`。
- `src/overlay/pack-host/stage-messages.ts:37-40,179-184` -- `eventsFor` 改成依事件型別查最低 API 版本:`enter`/`leave` 不限，`grab` 用 `GRAB_API_VERSION`,`proximity` 用 `PROXIMITY_API_VERSION`;用 `Record<FrameEvent['type'], ApiVersionParts | null>`,以後新型別漏列會編譯失敗。更新檔頭註解。
- `src/overlay/renderer/scene.ts:312-326,435-438,476-480` -- 匯出小函式並讓 `buildScene`/`hitAreaOf` 改用、行為不變：`mirrorBox`;`placedHitbox`(1.0 包面向右時鏡像，就是現在第 476-480 行的判斷);「本地框 × 大小 放到世界原點」得到 `WorldRect`。
- `src/overlay/world/proximity.ts`(新) -- 純邏輯(無 DOM)。輸入每隻在場可放的角色：`{ actorId, hitbox: WorldRect, near: readonly WorldRect[] }`(已乘大小、鏡像、放到位置),以及 `onStage`(StageView 的 actorId,依順序)。`createProximity()` → `update(onStage, bodies): FrameEvent[]`,記住已 begin 的 (A,B,kind)。重疊＝正面積相交。不在 `onStage` 的 → 送它所有已 begin 的 end;在 `onStage` 但沒有 body → 不動。事件順序固定：依 `onStage` 順序走每一對，同一對先 end 後 begin,touch 的兩則相鄰。
- `src/overlay/world/wander-stage.ts:63-83` -- options 不變。`onTick`:`wander(t)` 後用同一份 `sceneMembers` 結果、`wanderer.positions(t)`、`wanderer.motion(id)?.facing` 組出 bodies(`near` 用 `member.character.near`,面向右就鏡像;hitbox 用 `placedHitbox`),交給 proximity(沒有 view 或 canvas 未放時 bodies 給空，`onStage` 照給),結果接在 `tick.events` 後面再呼叫 `packHost.tick`。wander 丟例外時照舊呼叫 `packHost.tick`(只帶原本的 events)。更新檔頭註解。`sceneMembers` 只算一次(現在 `wander()` 裡算，改成共用)。
- `docs/pack-api-v1.md` -- 第 3 節表格加 `near`(選填，一到 8 個方框);3.3 加 `near` 說明(本地座標、乘大小、照面向左寫、面向右時以原點為軸翻、不限在 `bounds` 內、沒寫就沒有 near、多個框是為了貼近不規則形狀);5.1 補「角色之間不擋路，穿過時只產生 `proximity`」;第 7 節 `events` 加 `proximity`(欄位、near 只看 `actorId` 那隻的範圍、touch 兩則、順序在 `grab` 之後、離場補 `end`、包中途加入可能只看到 `end`、被捏也算)並寫明換角色＝舊 `leave`＋新 `enter`;第 9 節「目前只實作了」改寫(還沒做：狀態廣播、`hit`、招式、`from`/角度、`projectiles` 物件寫法)。
- 測試：新增 `test/overlay/proximity.test.ts`;改 `wander-stage.test.ts`(bodies 組法、事件接在 tick events 後送給 packHost)、`stage-messages.test.ts`(1.0 濾掉 `proximity`;隱私：兩包同場，每包 `frame.events` 的 JSON 不含別包的 `packId`、`characterId`、顯示名稱、`sessionKey`,每則事件的欄位都在允許清單內)、`world.test.ts`(換角色)、`test/shared/pack-api/messages.test.ts`(新 schema round-trip、多欄位被拒)、manifest 的測試(`near` 合法、空陣列、超過上限、寬為 0 被拒)。
- **Shared files touched(只新增):** `src/shared/pack-api/manifest.ts`、`messages.ts`、`version.ts`、`docs/pack-api-v1.md`。B 線在 `src/main/detection/`,不重疊。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/pack-api/manifest.ts`、`messages.ts`、`version.ts`、`src/overlay/pack-host/stage-messages.ts` -- manifest `near`、`proximity` schema、版本常數、1.0 濾掉 -- 兩端合約，沙盒據此檢查。
- [x] `src/overlay/renderer/scene.ts`、`src/overlay/world/proximity.ts`(新)、`world/wander-stage.ts` -- 每 tick 判斷 near/touch 並接進 events -- 位置與碰撞只歸 world。
- [x] `docs/pack-api-v1.md` -- 寫進給角色包作者的合約。
- [x] 測試 -- 矩陣主路徑：換角色、near 進出(多個框之間不重送)、touch 雙向、轉身翻範圍、離場補 end、暫時放不上不變、沒寫 `near`、manifest 驗證、1.0 濾掉、隱私。

**Acceptance Criteria:**
- Given 兩包的角色同場遊走、都宣告了 `near`,when 它們走近、碰到、分開，then 宣告 1.1 的包收到 near begin、touch begin、touch end、near end;宣告 1.0 的包收不到也不報錯;角色照常互相穿過。
- Given 使用者預覽，when 角色遊走、被捏起來拖動、右鍵開選單、換角色，then 跟 4.4 時一樣(畫面上沒有新東西：目前的包都是 1.0、沒寫 `near`,不會對新事件反應)。

## Implementation Notes

### 第 1 層

**做了什麼:** `manifest.ts`(`NEAR_BOXES_MAX = 8`、`characterSchema.near`)、`messages.ts`(`PROXIMITY_PHASES`、`PROXIMITY_KINDS`、`proximityEventSchema`,加進 `frameEventSchema`)、`version.ts`(`PROXIMITY_API_VERSION` = 1.1)、`stage-messages.ts`(`EVENT_API_VERSIONS: Record<FrameEvent['type'], ApiVersionParts | null>` + `eventsFor` 改查表)。測試：`messages.test.ts`(新 describe `proximityEventSchema`)、`manifest.test.ts`(I/O matrix `manifest 不合規:` 四列 + round-trip 四列)、`stage-messages.test.ts`(`1.0 包:`、`隱私:`)、`world.test.ts`(`換角色:`)。`CODEMAP.md` 已重產(CI 跑 `codemap:check`)。

**決定:**
- `near` 不看 `apiVersion`:1.0 包也能寫，照樣算進別包收到的 near(「不分 1.0、1.1」);不加跨欄位規則(不限在 `bounds` 內)。
- `proximityEventSchema` 不加 `actorId !== otherActorId` 的 refine:沙盒 bootstrap 用 `stageMessageSchema` 檢查整則 `frame`,world 若有 bug,整則 frame 會被丟掉，比多一則怪事件更糟。改由第 2 層保證不產生自己對自己。
- `eventsFor` 現在一律 `filter`(原本 1.1 直接回傳 `input.events`);每則事件呼叫一次 `declaresAtLeast`,量很小，沒另外快取。
- `test/shared/pack-api/samples.ts` 的 `PROBE_B` 加了 Design Notes 的 `near` 範例(第二框超出 `bounds` 上緣),讓 `SAMPLE_MANIFEST`「每個選填欄位都有」的註解維持正確;因此 `test/shared/pack-api` 整個目錄都跑過。
- manifest 不合規的測試除了被拒，也斷言唯一一則 issue 的 path 指到 `near`(例如 `characters[0].near[1].height`):匯入頁的 `fieldPathText` + `ZOD_ISSUE_TEXTS`(`too_small`/`too_big`)已能照現有流程說明，不用新增文字。

**意外:** 無。`manifestSchema` → overlay 的傳遞路徑確認沒有逐欄挑選，`PackCharacter` 自動多 `near?`。

**交給第 2 層:**
- `PackCharacter['near']` 型別是 `LocalBox[] | undefined`;事件型別用 `FrameEvent`(`type: 'proximity'`),欄位只能有那五個(proximity 測試請用 `toStrictEqual` 釘住)。
- `stage-messages.ts` 不用再動:1.0 包的過濾已完成，`composeTick` 不重排事件，packs 收到的順序就是 world 給的順序。
- 風險：`FRAME_EVENTS_MAX`(256)在 world(emit 佇列)和 `composeTick`(每包)都是「保留最新的」。proximity 接在 `tick.events` 後面，一次爆量時(約 12 隻以上同時互相重疊，n·(n−1)·2 則)`composeTick` 會從前面丟，丟掉的是同 tick 的 `enter`/`leave`。要不要處理(例如 proximity 自己設上限、或丟的時候優先丟 proximity)請第 2 層決定並記下。
- 加完 `proximity.ts`、`scene.ts` 新匯出後要再跑 `npm run codemap`。
- `docs/pack-api-v1.md` 是 repo 內唯一還提到 `grab`/事件清單的文件，`near` 上限寫 8(`NEAR_BOXES_MAX`)。

### 第 2 層

**做了什麼:**
- `scene.ts`:匯出 `worldBoxOf`(本地框 × 大小、放到世界原點 → `WorldRect`)、`mirrorBox`、`placedHitbox`(內部 `stageMirrors` 就是原第 476-480 行的判斷);`hitAreaOf`、`buildScene` 改用，行為不變(`scene.test.ts` 沒改，照樣全過)。
- `world/proximity.ts`(新):`createProximity().update(onStage, bodies)`,記住已 begin 的有向配對 `(actorId, otherActorId, kind)`。
- `wander-stage.ts`:每 tick `sceneMembers` 只算一次，`step` 後用同一份 members + `positions(t)` + `motion(id)?.facing` 組 bodies 交給 proximity,事件接在 `tick.events` 後面;有 proximity 事件才組新的 tick 物件，沒有就照傳原本的 tick。options 沒變，檔頭註解已更新。
- `docs/pack-api-v1.md`:第 3 節表格(`near` 一列;`hitbox` 註明也是碰撞範圍)、3.3(標題加 `near`、`near` 說明與範例)、5.1(不擋路、穿過只產生 `proximity`)、第 7 節(換角色＝新 `enter`＋舊 `leave`;`proximity` 全段)、第 9 節(「目前只實作了」改寫;1.0 鏡像段加 `near`;1.1 段註明 `near` 例外照樣翻)。
- `src/overlay/main.ts`:只改檔頭註解一句(proximity 跟同一個 tick 送)。Code Map 沒列，屬 RP-25 補註解，沒動程式。
- 測試:`proximity.test.ts`(I/O matrix 8 列:走進範圍、換到另一個框、碰到、分開、一出現就在範圍裡、範圍中離場、暫時放不上、沒寫 `near`;另有事件順序、自己對自己)、`wander-stage.test.ts`(新 I/O matrix 5 列:走進範圍(× 大小、接在 tick events 後)、轉身(1.0/1.1 都翻 `near`)、碰到(1.0 面向右 hitbox 鏡像、1.1 不鏡像)、範圍中離場(end 在 leave 後)、暫時放不上(canvas 未放);原「wander 丟例外」測試加斷言：只帶原本的 events)。`CODEMAP.md` 已重產。

**決定:**
- 事件順序：先送離場者的 end(依當初 begin 的先後),再依 `onStage` 順序走每一對(第一隻配後面每一隻，再第二隻…)。同一對內：先 end(touch 先、near 後),再 begin(near 先、touch 後;前面那隻的 near 先)。spec 只定了「同一對先 end 後 begin、touch 兩則相鄰」;離場 end 放最前、kind 之間的先後是我定的(像巢狀：near 包住 touch)。
- touch 存成兩筆有向配對，同時建立、同時刪除;離場時照插入順序送，兩則自然相鄰。
- `onStage` 先去重，保證不會產生自己對自己的事件(第 1 層交代的)。
- 重疊判斷 `overlaps` 是 proximity.ts 的私有函式。`renderer/badges.ts` 有同樣邏輯的 `intersects`,但它的型別是 `BadgeBox`(`left`/`top`),欄位不同，沒有合併。
- view 還沒來時直接回空、不呼叫 `update`:那時不可能有已 begin 的配對。canvas 未放時 `update(onStage, [])`:在場的保持原狀，離場的照送 end。
- `near` 鏡像只看 wanderer 的 facing(沒有 motion 時當 `left`),不看 API;hitbox 用 `placedHitbox`(只有 1.0 包面向右才鏡像)。
- 位置用 `wanderer.positions(t)`(tick 時間);被捏的角色就是拖到的位置，所以「拖著碰」不用特別處理。

**已知限制:**
- `FRAME_EVENTS_MAX`:照指示不特別處理，沿用現有「保留最新的」。world 的 emit 佇列和 `composeTick` 都從前面丟;proximity 接在最後，所以爆量時(約 12 隻以上同時互相重疊，n·(n−1)·2 則)丟掉的是同一個 tick 前面的 `enter`/`leave`/`grab`。
- 拖曳在框邊界抖動會來回 begin/end(Design Notes 已接受，不做遲滯)。
- 每 tick 是 O(n²),n 是在場可放的角色數;目前規模很小，沒有優化。

**沒驗證:**
- 只跑了 `npx vitest run test/overlay/proximity.test.ts test/overlay/wander-stage.test.ts test/overlay/scene.test.ts`(71 個全過)與 `npm run typecheck`(無錯誤);另對改過的 6 個 `.ts` 檔跑了 `npx oxfmt --check`(只查格式，通過)。全量 `npm test`、lint(oxlint、depcruise)、e2e 都沒跑。
- 沒有啟動 app 預覽:AC 第二條要使用者自己看。
- 「拖著碰」沒有專門的測試：wander-stage 測試用的是假 wanderer,這裡只依賴 `positions(t)` 會回拖到的位置(wander.ts 既有行為，grab.test.ts 有測)。
- 1.1 包經沙盒實際收到 `proximity` 的端到端沒有測;1.0 過濾與隱私由第 1 層的 `stage-messages.test.ts` 涵蓋。

### 核對(本 session)

- 矩陣稽核：「拖著碰」原本沒有專門測試，補了 `wander-stage.test.ts` 的 `拖著碰:`(真的 `createWanderer`:grab、dragTo 拖開送 end、拖進範圍送 near begin)。其餘每列都有測試跑過。
- `version.ts` 的 `PACK_API_VERSION` 註解補上還沒做的「別的角色狀態改變」(狀態廣播已拆出)。
- 跑過:`npx vitest run test/overlay/{wander-stage,proximity,scene,stage-messages,world}.test.ts test/shared/pack-api`(14 檔、829 項全過)、`npm run typecheck`(無錯誤)。

### 審查修正

- 三層審查 24 條(見 Review Triage Log):沒有退回規格的，程式邏輯沒改。
- `docs/pack-api-v1.md`:寫明每則 `frame` 最多 256 則事件、超過從最舊的丟(`end` 可能收不到);中途加入不補 `begin`;狀態依 (`actorId`, `otherActorId`, `kind`) 各自記;`near` 不含自己的 `hitbox`;換角色的 `enter`/`leave` 不能配對;還沒畫出來的角色也算;較早的舞台會拒絕帶 `near` 的 manifest。`messages.ts` 註解補同一個上限例外。
- 測試:`proximity.test.ts` 補上下方向(`onStage` 兩種順序);`wander-stage.test.ts` 的 `走進範圍` 斷言用這個 tick 的 `t` 取位置。
- 全套檢查：codemap 無變動、typecheck 無錯誤、完整 vitest 6256 項通過(2 項略過，不是這次新增)、lint 與 depcruise 通過。

## Spec Change Log

## Review Triage Log

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| ECH | 事件超過 256 則時 `composeTick` 從最舊的丟，`enter`/`leave`/`grab` 先不見，「每個 begin 都有 end」不成立 | medium | `stage-messages.ts` 的 `slice(-FRAME_EVENTS_MAX)`;文件沒寫上限，卻保證有 `end`,包作者照寫會卡在「靠近中」 | patch:文件與 schema 註解寫明上限;不改丟棄邏輯(要 12 隻以上同時重疊或 frame 長時間沒回) |
| ECH | 包更新後 manifest 讀取失敗，角色一直沒有 body,配對永遠不結束 | low | `looks.ts` 失敗後確實不重試，直到該包沒有角色;但要剛裝好的 manifest 讀不到才會發生，且凍結矩陣「暫時放不上：配對保持原狀」 | 拒絕:修法要多傳「載入失敗」狀態 |
| ECH | 邊剛好相接時浮點捨入可能多送一次 begin | low | 乘 1.1 之類會有 1e-14 級誤差;差別只是早一點點 begin,使用者看不出來 | 拒絕 |
| ECH | `near` 寫 1e308 之類的數字會變 NaN,永遠不觸發 | low | 只有故意亂寫才會;`hitbox`、`bounds` 也一樣沒限制 | 拒絕 |
| BH | 包中途加入時，已經靠近的配對收不到 `begin`,也沒有東西可以對照 | medium | `composeTick` 的 `init` 清空事件;文件只寫「可能只收到 end」,沒寫要等分開再靠近才有 `begin` | patch:文件補寫 |
| BH | 「每個 begin 都有 end」在事件爆量時不成立 | medium | 同 ECH 第 1 條 | patch(併入文件) |
| BH | 爆量時 proximity 擠掉更重要的 `enter`/`leave`/`grab` | low | 行為屬實，但要 12 隻以上同時重疊;沿用既有「留最新的」規則 | 拒絕改邏輯;文件寫明上限 |
| BH | 放不上的角色讓配對一直開著 | low | 同 ECH 第 2 條 | 拒絕 |
| BH | 還沒畫出來的角色也會觸發 near/touch | low | `bodiesOf` 用 `sceneMembers`,含還沒有 `draw` 的;文件說「hitbox 跟滑鼠範圍同一組」會讓人以為條件也一樣 | patch:文件補一句 |
| BH | 1.0 manifest 可以寫 `near`,違反「新欄位升 minor」 | low | 凍結決定「不分 1.0、1.1」;但較早的舞台會當格式錯誤拒絕，文件沒說 | patch:文件補一句，不改規則 |
| BH | 離場時 end 的順序是 near 先、touch 後，跟分開時相反 | low | 屬實;但規格沒定順序，包照文件每種 `kind` 各自記就不受影響 | 拒絕改順序;文件要求各自記 |
| BH | 文件沒說一則 `frame` 裡 B 的 `begin` 可能排在 C 的 `end` 前面 | low | `update` 依 `onStage` 逐對走，確實會;只用一個「目前對象」變數的包會清錯 | patch:文件補寫 |
| BH | 文件沒說 `touch` 可能在沒有 `near` 時發生 | low | `near` 框不自動包含自己的 hitbox,文件範例從背後碰到就是這樣 | patch:文件補寫 |
| BH | 換角色那句會讓人以為 `enter`/`leave` 可以配對 | low | `tickEvents` 先送全部 `enter` 再送全部 `leave`,兩個 session 同時換就配不起來 | patch:文件補寫 |
| BH | 重疊判斷的上下方向幾乎沒測 | gap | 同 VG 第 1 條 | patch(併入 VG 第 1 條) |
| BH | 1.1 包經沙盒實際收到 `proximity` 沒有端到端測試 | gap | 屬實;契約測試包是 1.0,epic 已規劃之後替它加同包互動再做端到端;沙盒用的 `stageMessageSchema` 有單元測試 | 拒絕:不在這個 story 加 |
| BH | 隱私測試餵的是手寫事件，抓不到產生端外洩 | low | 該測試驗的是送包這一段;產生端由 `proximity.test.ts`、`wander-stage.test.ts` 的 `toStrictEqual` 釘住欄位 | 拒絕 |
| BH | 架構 AD-18 與 epics.md 還寫「半徑是舞台常數」和 `state-broadcast` | medium | 屬實;4.6、4.7 會照這些規劃。epics 怎麼改要等使用者決定狀態廣播排在哪(主 session 在問) | defer |
| BH | 幾何函式分在 `renderer` 與 `world`;`onTick` 重組 tick 會漏未來新欄位 | low | `WorldTick` 目前只有 `t`、`events`,沒有實際漏掉的東西;搬移函式不是直接修正 | 拒絕 |
| BH | 每個 tick 都做完整配對計算;測試註解「90 to 240」只算第一個框 | low | 在場角色少，計算量很小，加快取不值得;註解屬實 | 拒絕優化;patch 註解 |
| VG | 兩隻一上一下時誤判成碰到，沒有測試會發現 | gap | 預先驗證：刪掉 `proximity.ts` 的 y 比較，1399 項仍全過;屬 AC 第一條主路徑(走近、碰到、分開) | patch:補上下方向的測試 |
| VG | tick 用走動中的位置判斷，沒有測試釘住 | gap | 預先驗證:`positions(t)` 換成 `positions(0)` 仍全過;屬 AC 第一條主路徑(同場遊走) | patch:斷言 tick 用 `t` 取位置 |
| VG | 包外觀重新載入時配對不該重送，呼叫端沒測到 | gap | 預先驗證屬實;`proximity.test.ts` 已測純邏輯，不是 AC 主路徑 | 拒絕:照測試政策只補 AC 主路徑 |
| VG | 文件沒寫 256 則上限，卻保證有 `end` | medium | 同 ECH 第 1 條 | patch(併入文件) |

## Design Notes

- near 不對稱、touch 對稱：每隻角色只管「誰進了我的範圍」,範圍由自己的包定義;包只要看 `actorId` 是不是自己的就知道「我的角色注意到 `otherActorId` 了」。
- 一個角色的多個 `near` 框合起來算一個範圍：在框之間移動不送事件，邊緣觸發只看「在不在範圍裡」。
- 不做遲滯：走路是單調的;拖曳在邊界抖動可能來回 begin/end,但事件是邊緣觸發，且有 `FRAME_EVENTS_MAX` 上限，可以接受。
- 範例(往前伸的互動範圍，角色面向左):`"near": [{ "x": -140, "y": -100, "width": 100, "height": 100 }, { "x": -40, "y": -130, "width": 80, "height": 30 }]`。

## Verification

**Commands:**
- `npx vitest run test/overlay test/shared/pack-api` -- 全過
- `npm run typecheck` -- 無錯誤

**Manual checks (if no CLI):**
- 使用者預覽：照 AC 第二條確認遊走、捏起來、右鍵選單、換角色都沒有變。
