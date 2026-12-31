# 實作計畫:拆 wander.ts、命中計算搬出 renderer(D8)

版本:v1(對應 `spec-v1.md`,選定方案 1B + 2A + 3A)   狀態:使用者 2026-12-24 同意

## 原則

- **搬移,不改寫。** 函式本體原樣搬到新檔,只改三種東西:放在哪個檔、import 路徑、為了不讓新檔互相循環而改窄的參數型別。亂數的呼叫順序與次數不變。
- 不用 re-export:東西搬到哪,使用處就改成從哪裡 import。
- 註解跟著程式走:`wander.ts` 檔頭 99 行的說明,各段搬到負責那件事的新檔檔頭,內容不刪。
- 每個任務做完都能通過 `npm run typecheck` 與 `npx vitest run test/overlay`,再做下一個。

## 跟 Phase 1 清單不同的地方

| 項目 | Phase 1 寫的 | 計畫改成 | 原因 |
|---|---|---|---|
| `src/overlay/world/moves.ts` 的 `Range`、`clampInto` | 搬到範圍模組 | 留在 `moves.ts`,只改 `:30` 的註解(`wander.ts's rangeOf` → `area.ts's rangeOf`) | 它們本來就不在 `wander.ts`,搬了是順手整理,不屬於這張單 |
| `sceneMembers`、`SceneMember`、`SceneMembers` | 沒寫要不要改名 | 搬到 world 時改名 `stageMembers`、`StageMember`、`StageMembers` | world 不該用繪圖的用語;已搜尋 `src/`、`test/`,沒有撞名 |
| `wanderAreaOf` 的既有測試(`test/overlay/wander.test.ts:2364-2395`)、`sceneMembers` 的既有測試(`test/overlay/scene.test.ts:1786-1829`) | 跟著搬到新測試檔 | `wanderAreaOf` 的搬到 `test/overlay/area.test.ts`;`sceneMembers` 的留在 `scene.test.ts`(它用到那個檔的輔助函式),只改 import 與函式名 | 少動既有測試 |
| 各檔行數 | `legs.ts` 220、`walker.ts` 300、`wander.ts` 640 | `legs.ts` 約 180、`walker.ts` 約 380、`wander.ts` 約 620 | 細排之後的估計;走回的那一段路只給「走回」用,放 `walker.ts` |
| `src/overlay/main.ts` | 改檔頭說明 | 不改 | 檔頭提到的模組(`world/wander.ts`、`world/wander-stage.ts`、`renderer/scene.ts` 等)都還在,職責沒變;import 也不變 |

## 拆完的樣子

`src/overlay/world/` 分層(上層 import 下層,不反向;同一層互不 import):

| 層 | 檔案 |
|---|---|
| 1 | `wander-stage.ts` |
| 2 | `hitbox.ts`、`wander.ts` |
| 3 | `members.ts`、`wander-points.ts` |
| 4 | `walker.ts` |
| 5 | `legs.ts`、`area.ts` |
| 6 | `moves.ts` |
| 7 | `geometry.ts` |

`renderer/scene.ts` import `world/hitbox.ts`、`world/members.ts`、`world/geometry.ts`;world 不 import renderer。既有的 `proximity.ts`、`targets.ts`、`projectiles.ts`、`grab.ts` 只改型別的 import 路徑。

| 檔案 | 匯出 | 從哪裡搬來 |
|---|---|---|
| `geometry.ts`(新) | `WorldPoint`、`WorldSize`、`WorldRect`、`worldBoxOf`、`mirrorBox`、`mirrorPoint` | `layout.ts:28-39`、`wander.ts:163-164`、`scene.ts:326-341,462-470` |
| `area.ts`(新) | `wanderAreaOf`、`Reach`、`reachOf`、`rangeOf`、`inside`、`centredIn`、`sameRange` | `wander.ts:286-308,405-456,537-544` |
| `wander-points.ts`(新) | `arrivalPoint`、`nextPoint` | `wander.ts:130-143,151-152,160-161,458-483,629-732` |
| `legs.ts`(新) | `Leg`、`MoveLeg`、`MoveSource`、`positionAt`、`destinationOf`、`segmentLeg` | `wander.ts:310-363,485-521,546-592` |
| `walker.ts`(新) | `WanderMember`、`Walker`、`newWalker`、`VERTICAL_WALK_SHARE`、`stateMoveKeyOf`、`startMove`、`runMove`、`keepPlace`、`noteState`、`goBack` | `wander.ts:145-149,154-158,166-186,365-403,523-535,778-794,816-1049` |
| `wander.ts` | `WanderOptions`、`Wanderer`、`createWanderer` | 留下 |
| `members.ts`(新) | `StageMember`、`StageMembers`、`stageMembers` | `scene.ts:381-460` |
| `hitbox.ts`(新) | `stageMirrors`、`placedHitbox`、`hitAreaOf`、`bodiesOf` | `scene.ts:343-352,472-498`、`wander-stage.ts:216-246` |
| `layout.ts` | (刪除) | `rowLayout`、`RowMember` 搬到 `test/helpers/row-layout.ts` |

## 任務

### 任務 1:`geometry.ts`,世界座標的型別與框的換算

- 新增 `src/overlay/world/geometry.ts`:`WorldPoint`、`WorldSize`(自 `layout.ts`)、`WorldRect`(自 `wander.ts`)、`worldBoxOf`、`mirrorBox`、`mirrorPoint`(自 `scene.ts`)。本體與註解原樣。
- 改 import 的檔:`src/overlay/world/` 的 `layout.ts`(暫時保留到任務 8)、`wander.ts`、`projectiles.ts:47,49`、`proximity.ts:32`、`targets.ts:23,25`、`grab.ts:28`、`moves.ts:26`、`wander-stage.ts`(`WorldRect` 與三個換算函式);`src/overlay/renderer/scene.ts`(刪掉自己的三個函式,改從 `../world/geometry` 拿)。
- 測試只改 import:`test/overlay/wander.test.ts`、`wander-stage.test.ts`、`grab.test.ts`、`proximity.test.ts`。
- 新增 `test/overlay/geometry.test.ts`(T11)。
- 驗證:`npm run typecheck` 通過;`npx vitest run test/overlay` 全過。

### 任務 2:`area.ts`,遊走範圍與角色可站的範圍

- 新增 `src/overlay/world/area.ts`:`wanderAreaOf`、`Reach`、`reachOf`、`rangeOf`、`inside`、`sameRange` 原樣搬;`centreOf(area, reach)` 搬過來並改名 `centredIn`(`targets.ts` 已有另一個 `centreOf(rect)`,同資料夾兩個同名會混淆)。
- `reachOf` 的參數型別由 `WanderMember` 改窄成 `{ readonly hitbox: LocalBox; readonly scale: number }`(`area.ts` 不能反過來 import 上層)。
- `wander.ts` 改成 import 這些;`wander-stage.ts:99` 的 `wanderAreaOf` 改從 `./area`;`moves.ts:30` 註解改成 `area.ts's rangeOf`。
- 測試:`wander.test.ts`、`grab.test.ts` 的 `wanderAreaOf` 改 import;`wander.test.ts:2364-2395` 的 `describe('wanderAreaOf')` 原樣搬到新的 `test/overlay/area.test.ts`,再加 T12。
- 驗證:同任務 1。

### 任務 3:`wander-points.ts`,選點

- 新增 `src/overlay/world/wander-points.ts`:常數 `WEIGHT_FALLOFF`、`PERSONAL_SPACE_FLOOR`、`STEP_HALVINGS`、`DIRECTION_JITTER`、`ARRIVAL_TRIES`、`ALL_CELLS`;`cellBox`、`cellDistance`、`preferredCells`(不匯出);`arrivalPoint`、`nextPoint`(匯出)。
- 兩個函式原本用主體裡的 `random` 與 `between`,搬出後 `random` 當最後一個參數傳入,檔內自己有一個 `between(random, min, max)`,算式同為 `min + random() * (max - min)`:

```ts
export function arrivalPoint(
  member: PointMember, area: WorldRect, reach: Reach, range: Range,
  others: readonly WorldPoint[], random: () => number,
): WorldPoint;
export function nextPoint(
  from: WorldPoint, member: PointMember, area: WorldRect, reach: Reach,
  range: Range, others: readonly WorldPoint[], random: () => number,
): WorldPoint | null;
/** 只用到偏好的格子 */
type PointMember = { readonly wander: Pick<StageFixedParams['wander'], 'areas'> };
```

- `wander.ts` 的 `arrive`、`walkFrom` 改成呼叫這兩個,多傳 `random`。
- 新增 `test/overlay/wander-points.test.ts`(T13)。
- 驗證:`npx vitest run test/overlay/wander.test.ts test/overlay/grab.test.ts test/overlay/wander-points.test.ts` 全過(wander 測試用固定種子比位置,亂數順序一變就會失敗)。

### 任務 4:`legs.ts`,一段路

- 新增 `src/overlay/world/legs.ts`:`Leg`、`MoveLeg`、`MoveSource`、`positionAt`、`destinationOf`、`segmentLeg` 原樣搬。
- `segmentLeg` 第一個參數由 `Walker` 改窄成 `{ facing: Facing }`(它只做 `walker.facing = plan.facing`),呼叫處照樣傳整個 walker。
- 新增 `test/overlay/legs.test.ts`(T14)。
- 驗證:同任務 3。

### 任務 5:`walker.ts`,單隻角色的狀態、招式、留在原地與走回

- 新增 `src/overlay/world/walker.ts`:
  - 型別 `WanderMember`、`Walker` 原樣搬。
  - `newWalker(member, range, t, leg): Walker`:把 `arrive` 裡建立 walker 的那個物件(`wander.ts:778-794`)抽成函式,欄位與初值不變。
  - `VERTICAL_WALK_SHARE`(匯出,`walkFrom` 也用)、`AT_PLACE_DISTANCE`、`stateMoveKeyOf`(匯出,`newWalker` 用)、`atPlace`、`samePoint`。
  - `startMove`、`returnLeg`(不匯出)、`runMove`、`keepPlace`、`noteState`、`goBack` 原樣搬。這六個只改傳進來的 walker,不用主體的共用資料。
- 改 `WanderMember` import 的檔:`wander.ts`、`wander-stage.ts:101`、`scene.ts:115`(任務 7 會再搬到 `members.ts`);測試 `wander.test.ts`、`wander-stage.test.ts`、`grab.test.ts`。
- 新增 `test/overlay/walker.test.ts`(T15)。
- 驗證:同任務 3,加 `test/overlay/walker.test.ts`。

### 任務 6:`wander.ts`,把每個 tick 的先後寫成一份清單

- `wander.ts` 留下:`WanderOptions`、`Wanderer`、`createWanderer`(`walkers`、`onHold`、`staysPut`、`between`、`pauseOf`、`othersOf`、`walkFrom`、`arrive`、`update` 與對外的十個方法)。
- `update`(`wander.ts:1051-1153`)的每一段原樣抽成具名函式,`update` 只剩順序:

```ts
function update(walker, member, area, reach, range, t): void {
  walker.range = range;
  walker.wanders = member.wander.enabled;
  walker.t = t;
  // 1. 狀態或狀態招式有沒有變(被捏著、放不下時也記)
  noteState(walker, member, t);
  // 2. 被使用者捏著
  if (walker.held) { keepHeld(walker, area, reach, range, t); return; }
  // 3. 放不進範圍
  if (range === null) { standUnfit(walker, area, reach); return; }
  const staying = staysPut(member);
  const stateMove = member.stateMove ?? null;
  // 4. 留在原地的位置;剛放下且有狀態招式,先停一段
  keepPlace(walker, staying, range, t);
  notePutDown(walker, member, stateMove, t);
  // 5. 招式  6. 走回  7. 狀態招式
  if (runMove(walker, member, range, t)) return;
  if (goBack(walker, member, staying, range, t)) return;
  if (runStateMove(walker, member, stateMove, range, t)) return;
  // 8. 範圍或大小變了:推回範圍內
  backInside(walker, member, area, reach, range, staying, t);
  // 9. 留在原地
  if (staying) { stayPut(walker, t); return; }
  // 10. 遊走:停、走、停
  wanderOn(walker, member, area, reach, range, t);
}
```

- 新函式與原本行號的對應:`keepHeld` = `:1066-1080`;`standUnfit` = `:1084-1092`;`notePutDown` = `:1098-1103`;`runStateMove` = `:1112-1123`(條件不成立時把 `stateMoveAfter` 設成 null 並回傳 false,等同原本 `:1123`);`backInside` = `:1124-1136`;`stayPut` = `:1139-1141`;`wanderOn` = `:1144-1152`。每個本體照抄,只把提早返回換成回傳值。
- 檔頭說明:選點那段搬到 `wander-points.ts`,招式、狀態招式、走回那三段搬到 `walker.ts`,「一段路」那段搬到 `legs.ts`;`wander.ts` 留總覽與先後順序。
- 驗證:`npx vitest run test/overlay/wander.test.ts test/overlay/grab.test.ts test/overlay/wander-stage.test.ts` 全過;`wc -l src/overlay/world/wander.ts` 不超過 700。

### 任務 7:命中計算搬進 world,world 不再 import renderer

- 新增 `src/overlay/world/members.ts`:`StageMember`(原 `SceneMember`,拿掉 `extends RowMember<string>`,欄位不變)、`StageMembers`、`stageMembers`(原 `sceneMembers`,本體原樣)。
- 新增 `src/overlay/world/hitbox.ts`:`stageMirrors`、`placedHitbox`、`hitAreaOf` 原樣搬;`hitAreaOf` 的第一個參數由 `Pick<SceneActor, …>` 改成同樣四個欄位的結構型別。`bodiesOf` 自 `wander-stage.ts` 抽出,不再自己問遊走器,改由呼叫處傳入:

```ts
export function bodiesOf(
  members: readonly StageMember[],
  placed: ReadonlyMap<string, WorldPoint>,
  facing: (actorId: string) => Facing,
): (ProximityBody & PlacedBody)[];
```

  `wander-stage.ts` 的三個呼叫處改成 `bodiesOf(members, wanderer.positions(t), facingOf)`,`facingOf = (actorId) => wanderer.motion(actorId)?.facing ?? 'left'`。`positions`、`motion` 被呼叫的時間、次數、順序都跟現在一樣(測試裡的假遊走器有記錄 `positions` 的時間)。
- `wander-stage.ts`:刪掉 `:78-87` 對 `../renderer/scene` 的 import;`placing()` 的回傳型別改成在本檔定義,不再借 `SceneInput`:

```ts
export interface Placing {
  readonly place: () => ReadonlyMap<string, WorldPoint>;
  readonly facing: (actorId: string) => Facing;
  readonly held: string | undefined;
  readonly projectiles: readonly FlyingProjectile[];
}
```

- `scene.ts`:刪掉搬走的函式與型別,改從 `../world/hitbox`、`../world/members` import;`buildScene` 的流程不動(仍由它決定哪幾隻畫得出來所以接滑鼠)。
- `.dependency-cruiser.cjs`:在 `overlay-no-react` 後面加

```js
{
  name: 'overlay-world-not-to-renderer',
  comment:
    'overlay/world owns where the actors are and what they hit (AD-3, AD-10); overlay/renderer draws what it says and may import it. The world never imports the renderer (Epic 4 retro A3).',
  severity: 'error',
  from: { path: '^src/overlay/world/' },
  to: { path: '^src/overlay/renderer/' },
},
```

- `test/tooling/guard-rules.test.ts`:`RULES` 加這一條;違規樹加 `src/overlay/world/to-renderer.ts`(import `../renderer/target`)、`src/overlay/renderer/target.ts`、`src/overlay/world/target.ts`、`src/overlay/renderer/to-world.ts`(import `../world/target`);斷言表加一列,另加一個「renderer 可以 import world」的測試(T8)。
- 測試:`test/overlay/scene.test.ts` 的 `hitAreaOf`、`sceneMembers` 改 import 與函式名;新增 `test/overlay/hitbox.test.ts`(T16)。
- 驗證:`grep -rn "from '\.\./renderer" src/overlay/world` 0 筆;`npm run depcruise` 0 違反;`npx vitest run test/overlay test/tooling/guard-rules.test.ts` 全過。

### 任務 8:A6,位置必填,「排成一列」搬到測試輔助檔

- `scene.ts`:`SceneInput.place` 拿掉 `?` 與預設值 `= rowLayout`,型別改成 `(world: WorldSize, members: readonly StageMember[]) => ReadonlyMap<string, WorldPoint>`,說明加上「沒有預設值,overlay 不會漏傳」。檔頭 `:6-8` 提到 `world/layout.ts's row` 的那句跟著改。
- 新增 `test/helpers/row-layout.ts`:`RowMember`、`rowLayout`(自 `layout.ts`,原樣),以及 `STAGE_ROW_RIGHT_MARGIN`、`STAGE_ROW_BOTTOM_MARGIN`、`STAGE_ROW_GAP`(自 `src/shared/constants.ts:437-454`,值不變)。
- 刪除 `src/overlay/world/layout.ts`;刪除 `src/shared/constants.ts:437-454`(使用者 2026-12-24 已同意這三項)。
- 測試:`test/overlay/scene.test.ts` 與 `test/overlay/world.test.ts` 的 `rowLayout`、`STAGE_ROW_*` 改從 `../helpers/row-layout` import;`scene.test.ts` 的輸入輔助函式 `input()` 明確傳 `place: rowLayout`。`rowLayout` 自己的 3 個測試留在 `world.test.ts`,只改 import。
- 一次性確認(不留在 repo):暫時把 `src/overlay/main.ts:306` 的 `...wandering.placing()` 拿掉,`npm run typecheck` 要報錯並指出缺 `place`;確認後還原(T10)。
- 驗證:`npm run typecheck` 通過;`npx vitest run test/overlay` 全過;`grep -rn "rowLayout\|STAGE_ROW_" src` 0 筆。

### 任務 9:文件與地圖

- `ARCHITECTURE-SPINE.md:219`(AD-17):「由 `overlay/renderer/scene.ts` 計算、world 取用(2026-12-22 收尾更新)」改成「由 `overlay/world`(`hitbox.ts`)計算,`overlay/renderer` 取用(2026-12-24 D8 更新)」。
- `npm run codemap` 重新產生 `CODEMAP.md`。
- 逐一核對 Phase 1 列的 7 個「只是註解提到」的檔,說法不成立的才改。
- 驗證:`npm run codemap:check` 通過;`npm run lint` 通過。

### 任務 10:全部檢查

- `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run`(看過成品、方向對之後跑一次)。
- e2e 由使用者跑(`npm run e2e`),見測試計畫 T4。
- `sprint-status.yaml:262` 的 `open` → `done`:使用者 commit 並 push、main 的 CI 全綠之後,由主對話安排。

## 對照表

| 規格編號 | 對應任務 |
|---|---|
| R1 行為不變 | 任務 1~8(每個都以既有測試不改斷言為驗證)、任務 10 |
| R2 `wander.ts` 拆開、先後看得到 | 任務 1~6 |
| R3 命中計算不在 renderer | 任務 1、7 |
| R4 位置必填 | 任務 8 |
| R5 搬動的邏輯有測試 | 任務 1~5、7(各自的新測試檔) |
| R6 API、文件、角色包等不變 | 任務 10(核對 diff 範圍) |
| R7 規則、地圖、架構文件 | 任務 7、9、10 |

影響檔案清單裡「要改」的檔都有任務:`wander.ts`(1~6)、`wander-stage.ts`(1、2、5、7)、`scene.ts`(1、5、7、8)、`layout.ts`(1、8)、`moves.ts`(1、2)、`projectiles.ts`、`proximity.ts`、`targets.ts`、`grab.ts`(1)、`constants.ts`(8)、`.dependency-cruiser.cjs` 與 `guard-rules.test.ts`(7)、`CODEMAP.md` 與架構文件(9)、`sprint-status.yaml`(10)、各測試檔(1~8)。

「同時發生的情況」十個步驟:任務 6 把順序原樣寫成清單,不調整任何一步;由既有 wander 測試(含回顧 S1~S4 的回歸案例)驗證。`wander-stage.ts` 每個 tick 的流程不動。

沒有新套件。

## 測試計畫

既有測試先找過:遊走、招式、走回、捏起來、轉向在 `test/overlay/wander.test.ts`(2,395 行)與 `grab.test.ts`;每 tick 的接線、發射、指向互動在 `wander-stage.test.ts`;畫面資料與滑鼠範圍在 `scene.test.ts`;依賴規則在 `test/tooling/guard-rules.test.ts`。這些都沿用,新模組才開新檔。

| 編號 | 規格編號 | 種類 | 情況 | 步驟或指令 | 預期結果 |
|---|---|---|---|---|---|
| T1 | R1 | 自動 | 遊走、招式、狀態招式、走回、捏起來、轉向(固定種子比位置;S1~S4 回歸) | `npx vitest run test/overlay/wander.test.ts test/overlay/grab.test.ts` | 全過;兩個檔的 diff 只有 import 與搬走的 `wanderAreaOf` 區塊 |
| T2 | R1 | 自動 | 每 tick 接線、靠近與碰撞、發射與打中、指向互動、畫面資料、滑鼠範圍 | `npx vitest run test/overlay` | 全過;既有斷言沒有改動 |
| T3 | R1、R7 | 自動 | 全套 | `npx vitest run` | 0 失敗;通過數 = 6,788 + 新增的測試數;略過 2 |
| T4 | R1 | 自動(使用者跑) | e2e:真的 app 裡的遊走、招式、發射、成對反應、滑鼠範圍 | `npm run e2e` | 終端機最後一行 `57 passed` |
| T5 | R1 | 看成品 | 桌面上的角色跟改之前一樣 | ① 主對話安排在這個分支啟動桌寵(`npm start`,先關掉平常在跑的那隻) ② 看一隻角色:走一段、停一下、再走;用左鍵捏起來拖到別處放下 ③ 滑鼠在角色身上按右鍵,再到旁邊空白處點一下 | 角色照常走走停停;捏起來跟著游標,放下後從那裡繼續;角色身上有右鍵選單,空白處點得到後面的視窗 |
| T6 | R2 | 自動 | 檔案大小與先後清單 | `wc -l src/overlay/world/*.ts` | `wander.ts` 不超過 700 行,其餘新檔不超過 400 行;`update` 本體就是上面那份清單 |
| T7 | R3 | 自動 | world 不 import renderer | `grep -rn "from '\.\./renderer" src/overlay/world` | 0 筆 |
| T8 | R3 | 自動 | 新規則會擋 world → renderer,放行 renderer → world | `npx vitest run test/tooling/guard-rules.test.ts` | 報告裡有 `overlay-world-not-to-renderer:`;`src/overlay/world/to-renderer.ts` 被判違規、目標是 `src/overlay/renderer/target.ts`;`src/overlay/renderer/to-world.ts` 沒有違規 |
| T9 | R3、R7 | 自動 | 真的程式沒有違規 | `npm run depcruise` | `no dependency violations found` |
| T10 | R4 | 自動(一次性) | 漏傳位置 | 暫時拿掉 `main.ts` 的 `...wandering.placing()` 後跑 `npm run typecheck`,再還原 | tsc 報錯,訊息指出缺 `place`;還原後通過 |
| T11 | R5 | 自動 | `geometry.ts` | `npx vitest run test/overlay/geometry.test.ts` | `worldBoxOf({x:100,y:200}, {x:-30,y:-110,width:60,height:110}, 1.5)` 得 `{x:55,y:35,width:90,height:165}`;`mirrorBox({x:-20,y:-110,width:50,height:110})` 的 `x` 是 -30;`mirrorPoint({x:0,…})` 的 `x` 是 0 不是 -0 |
| T12 | R5 | 自動 | `area.ts` | `npx vitest run test/overlay/area.test.ts` | 搬來的 `wanderAreaOf` 測試照過;命中框 `{x:-20,y:-110,width:60,height:110}`、大小 2:半寬 80(含鏡像)、範圍在 1000×800 內是 x 80~920、y 220~800;寬 100 的範圍放不下得 null;放不下時站的位置是 `{x:500,y:510}` |
| T13 | R5 | 自動 | `wander-points.ts` | `npx vitest run test/overlay/wander-points.test.ts` | 場上沒有別人:只取一個點(亂數用 3 次),落在偏好的格子裡;有別人:取 16 個點裡離別人最遠的;範圍只有一個點:試完 5 種步長都放不下,回傳 null,亂數共用 1 + 5 × 方向數 次;一般情況:下一個點在範圍內,距離是步長 |
| T14 | R5 | 自動 | `legs.ts` | `npx vitest run test/overlay/legs.test.ts` | 停:永遠在原地;走:一半時間在中點、開始前在起點、結束後在終點;招式段落:位置被夾在範圍內;`hold` 段落不改面向,`line` 段落照去的方向轉 |
| T15 | R5 | 自動 | `walker.ts` | `npx vitest run test/overlay/walker.test.ts` | 在停留點開始招式會記下原本的面向;招式最後一段結束後變成沒有期限的停;包送 null 停掉狀態招式時記為已停;狀態改變會停掉招式,只有狀態招式改變時包的招式繼續;留在原地而且不在停留點時,走回的速度是走回速度 × 大小、面向朝停留點,走到後面向還原 |
| T16 | R5 | 自動 | `hitbox.ts` | `npx vitest run test/overlay/hitbox.test.ts` | 1.0 的包往右才鏡像,1.1 不鏡像;滑鼠範圍 = 命中框 × 大小 放在角色位置(`{x:400,y:600}`、大小 1.5、框 `{x:-20,y:-110,width:50,height:110}` 得 `{x:370,y:435,width:75,height:165}`);每隻的命中框與靠近框:面向右時靠近框一律鏡像,沒被放上舞台的不算、也不問它的面向 |
| T17 | R5 | 自動 | `members.ts` | `npx vitest run test/overlay/scene.test.ts` | 既有的「遊走成員」測試照過(只改 import 與函式名) |
| T18 | R6 | 自動 | 改動範圍 | `git status --short` 與 `git diff --stat` | 沒有 `src/shared/pack-api/`、`docs/pack-api-v1.md`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/`、`test/e2e/` |
| T19 | R7 | 自動 | 型別、格式、地圖 | `npm run typecheck`、`npm run lint`、`npm run codemap:check` | 三個都通過 |

沒碰到所以不加:舊存檔的新欄位(不動存檔)、輸入不合法(不加輸入)。`review-patterns.md` 搜尋 `wander`、`scene.ts`:相關的是 RP-16(假的遊走器不看時間,用錯時間取位置也全過),任務 7 的 `bodiesOf` 因此維持「呼叫處傳入 `wanderer.positions(t)`」,既有測試會比對時間。

## 最大的風險

| 風險 | 怎麼擋 |
|---|---|
| 搬移時不小心改到亂數的呼叫順序,角色走的路線跟以前不同 | wander 測試用固定種子比位置;T13 另外數亂數的使用次數 |
| `update` 抽成具名函式時漏掉一個提早返回 | 既有測試含 S1~S4 的回歸;任務 6 列出每個新函式對應的原行號,審查時逐段比對 |
| 新檔之間出現循環 import | `npm run depcruise` 的 `no-circular`(連只引用型別的也算) |
| 其他 session 也改 `.dependency-cruiser.cjs`、`guard-rules.test.ts`、`CODEMAP.md` | 交付前先合併 main、解衝突、重跑全部檢查 |
