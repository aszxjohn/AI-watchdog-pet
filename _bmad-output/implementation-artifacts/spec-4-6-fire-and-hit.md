---
title: 'Story 4.6 發射物件與被擊中'
type: 'feature'
created: '2026-12-16'
status: 'in-review'
baseline_commit: 'b1ab482c831ebf8b1c2c8c9bf71603931067ea83'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色包呼叫 `stage.fire` 現在沒有任何效果：沙盒送得出去、pack-host 會檢查，但沒有接到世界;格式也還是舊的(`target`、`object` 必填，沒有 `from`、`angle`)。角色沒辦法朝別的角色發射東西，被打中的也不知道(FR15、FR16)。

**Approach:** `stage.fire(fromActorId, { from, object, angle, target })` 由 pack-host 驗證、限次數後交給 `overlay/world`。world 算直線彈道，每個 tick 判斷有沒有碰到別的角色的 hitbox,碰到就移除並送 1.1 的新事件 `hit` 給所有有角色在場的 1.1 包。飛行物件由 renderer 直接畫在角色之上、名牌之下：有包的圖就用包的圖，沒有就畫一個隨機的通用物件。

**來源:** `epics.md` Story 4.6、架構 AD-10、AD-18。使用者不在，spec 由 A 線依授權代為核准;代決的事列在「使用者不在時代決的事」。

## Boundaries & Constraints

**Always:**
- `from` 必填，是 `{ x, y }` 兩個有限數字的本地座標;缺、格式錯、多欄位 → 整則丟棄並記 `packId`,不發射任何東西，也不讓包的程式丟例外。
- 方向:`target`(另一隻在場、放得上的角色)→ `angle`(度，0＝右、90＝下)→ 面向水平。朝 `target` 是朝它 hitbox 的中心，發射當下決定，之後不轉彎。
- 出發點、速度、射程、圖的大小都乘射方發射當下的「大小」;乘完再夾在舞台上限內。
- 命中只由 world 判定:飛行物件的中心點這個 tick 走過的線段碰到 hitbox(跟滑鼠、`proximity` 同一組，1.0 包面向右要鏡像);同一段碰到好幾隻時打中最先碰到的那隻;一個物件只打中一隻，打中就移除;永遠不打中射方自己，同包的其他角色照樣會被打中。
- 高速物件不能穿過角色(要掃過整段路線，不是只看終點)。
- `hit` 只有 `type`、`actorId`、`byActorId`、`projectile`(`generic`／`custom`),strict;不帶 `packId`、`characterId`、`object`、座標。排在同一個 tick 的 `proximity` 之後。
- 收件規則沿用現有(`composeTick`):送給所有有己方 actor 的 1.1 包，同包不過濾;1.0 包收不到，但它的角色會被打中，也可以發射。
- 絕不「什麼都不丟」:`object` 沒給、不是這包 `projectiles` 的 key、圖還沒載好或載入失敗 → 通用物件。飛到一半圖沒了(包移除、換版)→ 改通用外觀飛完，命中時 `projectile` 是 `generic`。
- 次數上限、在飛數量、速度、射程的上限與預設是 `src/shared` 的常數，各只定義一份。
- 時間只用 world 的舞台時間：暫停、睡眠、鎖屏時飛行物件停在原地;「暫停」時跟角色一起不畫。最後一隻角色離場時全部清掉。
- 共用合約只新增或放寬，共用檔案(`host.ts`、`stage-messages.ts`、`messages.ts`、`docs/pack-api-v1.md`)的新增集中成段，Story 4.10 也在改這幾個檔。

**Never:** 不做拋物線、追蹤、多目標、爆炸特效;舞台不替被打中的角色畫任何反應(由包自己演);飛行物件不接滑鼠;不做 4.7 的同包演出、4.8 的 `hold`／`face`、4.9 招式、4.11 指定對象的互動;不碰 `src/main/`;不改現有角色包;不寫真實作品或角色名稱。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 朝目標 | `from`＋`target`(在場) | 從 `from` × 大小 飛向目標 hitbox 中心 | N/A |
| 照角度 | 只有 `angle: 90` | 往正下方飛 | N/A |
| 照面向 | 只有 `from` | 水平往面向的那邊飛 | N/A |
| 目標無效 | `target` 已離場、放不上，或是射方自己 | 當作沒給 `target`:照 `angle`,再照面向 | N/A |
| 1.0 包面向右 | 1.0 包的角色面向右，給 `from`、`angle` | `from` 與 `angle` 跟著畫面左右翻 | N/A |
| 沒帶 `from` | `{}`、`null`,或 `from` 是 `{ x: 1 }`、NaN、字串 | 不發射 | 整則丟棄(`invalid`),記 `packId` |
| 次數超過 | 同一 actor 一秒內第 6 次 | 前 5 次發射，第 6 次丟棄;別的 actor 不受影響 | 丟棄(`fire-rate-limited`),記 `packId` |
| 在飛太多 | 同一 actor 已有 20 個在飛 | 新的不發射 | 靜默丟棄 |
| 打中 | 路線碰到 B 的 hitbox | 物件移除;下一則 `frame`:`{ type:'hit', actorId: B, byActorId: A, projectile }` | N/A |
| 高速 | 一個 tick 跨過整個 hitbox | 一樣算打中 | N/A |
| 擋在中間 | A 朝 C 射，B 在路上 | 打中 B,C 沒事 | N/A |
| 沒打中 | 飛滿射程，或中心點離開畫面超過邊距 | 移除，不送事件 | N/A |
| 通用物件 | `object` 沒給、不認得，或圖沒載好 | 畫隨機通用物件，`projectile: 'generic'` | 不報錯 |
| 射方離場 | A 離場，包還在 | 繼續飛，照樣能打中，`byActorId` 仍是 A | N/A |
| 射方包卸除 | A 的包移除或換版 | 同一個物件改通用外觀飛完 | N/A |
| manifest 兩種寫法 | `"zap": "spark"` 或 `{ asset, speed?, range? }` | 都接受 | 素材 key 不存在、`speed`／`range` 超出範圍 → 拒絕，指出欄位 |
| 1.0 包 | 1.0 包有角色在場被打中 | 收不到 `hit`,`frame` 照舊;1.1 包收得到 | N/A |

</frozen-after-approval>

## 使用者不在時代決的事

授權：使用者 2026-12-16 17:15 左右說「今天晚上八點前你都可以自主推進進度」。以下都可以改，改的地方列在最後一欄。

| # | 題目 | 選了什麼 | 為什麼 | 要改的話 |
|---|------|----------|--------|----------|
| 1 | spec 核准、超過 1,600 token 要不要拆 | 代為核准、不拆 | 只有「發射＋被擊中」一個目標，拆開任何一半都看不到效果 | -- |
| 2 | 飛多快、多遠 | 預設每秒 600、射程 2000;包可寫每秒 50～3000、射程 50～8000(基準像素) | 600 約兩秒飛過一個筆電畫面，看得清楚;2000 夠飛過整個筆電螢幕 | 預設:`src/shared/constants.ts` 的 `PROJECTILE_*`;上下限:`pack-api/manifest.ts` |
| 3 | 每隻角色多久能射一次 | 一秒最多 5 次，同時最多 20 個在飛 | 連射看得到效果，又不會塞滿畫面;在飛上限是怕很慢的物件一直累積 | `src/shared/constants.ts` |
| 4 | 指定的目標不在了 | 改照角度、再照面向射出去，不是不射 | 跟「絕不什麼都不丟」一致 | `world/projectiles.ts` 的方向函式 |
| 5 | 中間有別的角色擋著 | 打中擋路的那隻 | AC 寫「碰到另一個 actor 的 hitbox」就算;比較像真的 | 同上 |
| 6 | 通用物件長什麼樣 | 五種舞台自己畫的小東西：彩球、星星、石頭、葉子、紙團(約 24 像素，乘大小) | 不用任何素材檔，也不像任何作品 | `renderer/projectile-layer.ts` |
| 7 | 畫在哪一層 | 所有角色之上、名牌之下 | 飛過角色前面看得見，又不擋名牌 | `main.ts` 圖層順序 |
| 8 | 往左飛時圖會不會倒過來 | 圖請畫成朝右;往左半邊飛時舞台上下翻一次，圖不會倒著 | 只旋轉的話，往左飛的圖會上下顛倒 | `renderer/projectile-layer.ts` |
| 9 | 包用 spritesheet 當飛行物件 | 用第一格，不播動畫 | manifest 沒有欄位說播放速度 | 之後加欄位再做 |
| 10 | 1.0 包能不能發射 | 可以，只要帶 `from`;它收不到 `hit` | 1.0 本來就有 `stage.fire`,`from` 必填是使用者 2026-11-24 定的 | `host.ts` |
| 11 | `object` 寫了不存在的名字 | 不管寫什麼字串都改丟通用物件;不是字串(數字、`null`)才算格式錯 | AC「不報錯、不會什麼都不丟」 | `pack-api/stage.ts` |
| 12 | 使用者預覽 | 先做審查與測試，預覽留到明天 | 使用者不在，授權自主推進;預覽後要改就走「小改」 | -- |
| 13 | 審查提的幾個改進不做 | 圖不設尺寸上限(只在文件提醒);快的物件會先畫進對方身體一小段才消失;沒有螢幕或畫布重建的空檔不特別清物件 | 都很少遇到、後果小，修它要加新規則或多一條接線;理由在下面的 Review Triage Log | 想要的話再開小改 |

## Code Map

**共用合約**
- `src/shared/pack-api/stage.ts:24-33` -- `stageFireCallSchema` 改成 `{ type, actorId, from: localPointSchema, object?: z.string(), angle?: z.number(), target?: actorIdSchema }`(選填用 `.exactOptional()`,strict)。`localPointSchema` 在 `manifest.ts`。更新檔頭與註解(「act on the world only from Epic 4」只剩 hold/face)。
- `src/shared/pack-api/manifest.ts:210-214,336-358` -- `projectiles` 的值改成 `idSchema` 或 strict `{ asset: idSchema, speed?, range? }`,`speed`／`range` 用 `.min().max()`。zod 4 的 union 在只剩一支沒中止時會直接給那一支的 issue(path 到 `projectiles.zap.speed`、code `too_big`),匯入頁的 `fieldPathText`＋`ZOD_ISSUE_TEXTS`(`src/panels/pack-import.ts:91,217`)就能說明;要用測試確認，若不成立就改寫法讓它成立。`checkManifest` 的 `missing-projectile-asset` 支援物件寫法(path 加 `asset`)。新增 `projectileOf(manifest, key)`:兩種寫法正規化成 `{ asset, speed?, range? }` 或 `undefined`;查 key 用 `Object.hasOwn`(`constructor` 是合法 id,`object` 也可能是任何字串)。manifest 原樣傳到 overlay(`PackLook.manifest`)。pack-api 不能 import `constants.ts`(depcruise `pack-api-only-zod-setup-and-states`),manifest 的上下限照 `NEAR_BOXES_MAX` 放在 `manifest.ts`:`PROJECTILE_SPEED_MIN` 50、`PROJECTILE_SPEED_MAX` 3000、`PROJECTILE_RANGE_MIN` 50、`PROJECTILE_RANGE_MAX` 8000;world 用同一份夾上限。預設值與次數上限放 `src/shared/constants.ts`。
- `src/shared/pack-api/messages.ts:174-190` -- `HIT_PROJECTILE_KINDS = ['generic','custom']`、`hitEventSchema`(strict),進 `frameEventSchema`(沙盒用 `stageMessageSchema` 檢查，沒進 union 整則 `frame` 會被丟)。
- `src/shared/pack-api/version.ts:19-30,85-95` -- 比照 `PROXIMITY_API_VERSION` 加 `HIT_API_VERSION`(1.1);改 `PACK_API_VERSION` 註解。
- `src/shared/sandbox.ts:304-321` -- `PACK_MESSAGE_DROP_REASONS` 加 `'fire-rate-limited'`(接在 `'not-ready'` 後);`src/main/packs/sandbox-log.ts:97` 直接印代碼，不用改。`test/shared/sandbox.test.ts:357` 有清單。
- `src/shared/constants.ts` -- `PROJECTILE_SPEED_DEFAULT` 600、`PROJECTILE_RANGE_DEFAULT` 2000、`PROJECTILE_FIRE_LIMIT` 5、`PROJECTILE_FIRE_WINDOW_MS` 1000、`PROJECTILES_IN_FLIGHT_MAX` 20、`PROJECTILE_EXIT_MARGIN` 100(DIP)。

**沙盒與 pack-host**
- `src/sandbox/worker-bootstrap.ts:732-738` -- `fire` 取第二個參數的 `from`、`object`、`angle`、`target` 各讀一次，是 `undefined` 的不放進訊息(現在放 `undefined` 會丟 `TypeError`,包的 `frame` 會整個失敗，也不會記 `packId`)。`null`、沒給第二個參數 → 只送 `{ type, actorId }`,由 pack-host 丟棄並記錄。含 ImageBitmap、函式等照舊丟 `TypeError`。
- `src/overlay/pack-host/draw-rules.ts:235-298` -- `createBitmapWindow` 的滑動視窗(每 actor 一份、`allowance`／`take`、過期自動忘記)搬到 `rules.ts` 成為通用的 `createActorWindow(now, limit, windowMs)`,`createBitmapWindow` 改成帶預設值呼叫它，行為不變。4.11 可沿用。
- `src/overlay/pack-host/host.ts:773-781` -- `stage.fire` 在 `ready` 檢查之後過 `createActorWindow`,超過就 `drop(sandbox,'fire-rate-limited')`。每個沙盒一份(比照 `bitmaps`,第 649 行)。更新檔頭註解的 fire 段(第 36-42 行)。
- `src/overlay/pack-host/stage-messages.ts:38-43,188-195` -- `EVENT_API_VERSIONS` 補 `hit`(漏了編譯失敗)。`composeTick` 不改。

**世界**
- `src/overlay/world/targets.ts`(新) -- 純函式，4.11 可沿用:`findTarget(bodies, fromActorId, target)`:找 `target` 的 body,沒給、是自己、不在 bodies 裡都回 `undefined`;`centreOf(rect)`。
- `src/overlay/world/projectiles.ts`(新) -- 純邏輯(無 DOM、無 PixiJS,`random` 可注入)。`GENERIC_OBJECTS` 五種名稱;方向函式(`target` → `angle` → 面向);`createProjectiles()`:`launch(shot, t)`(在飛超過上限回 false)、`step(t, canvasSize, bodies, imageReady)` → `hit` 事件(依發射順序)、`flying(t)` → 畫面用的清單、`clear()`。每個物件發射時就抽好通用外觀，`custom` 在 `imageReady` 變 false 時設成 null、不再變回來。位置＝出發點＋方向 × 速度 ×(t − 發射時間),超過射程夾在射程;`step` 掃上次到這次的線段(slab 法求進入點)。離場判斷寫成「必須在範圍內才留下」,NaN／Infinity 會被移除。
- `src/overlay/world/wander-stage.ts:81-151` -- 已有 wanderer、view、look、time、`bodiesOf`。加 `onCall(packId, call)`(只處理 `stage.fire`:找射方 member → 位置、面向、`worldBoxOf` 式換算、1.0 包鏡像用 `scene.ts` 的 `stageMirrors`／`mirrorPoint`,要匯出 → `projectiles.launch`)。`moveOn` 在 `proximity.update` 後用同一份 bodies 呼叫 `projectiles.step`,事件接在後面。StageView 沒有 actor 時 `clear()`。`placing()` 多回 `projectiles`。options 加 `imageReady(packId, version, asset, frame)` 與選填 `random`。

**畫面**
- `src/overlay/renderer/scene.ts` -- `SceneInput.projectiles?`(預設空)、`Scene.projectiles`;`EMPTY`(暫停、沒有角色)時是空的。
- `src/overlay/renderer/projectile-layer.ts`(新) -- 比照 `pixi-stage.ts` 的重用方式：每個物件一個節點(包的圖＝`Sprite` anchor 0.5;通用＝`Graphics`),`rotation`＝方向，往左半邊飛時 y 縮放取負，大小＝射方「大小」(1 圖片像素＝1 基準像素);圖換成通用時換節點;不在清單就 destroy;`eventMode = 'none'`。回傳畫了幾個。
- `src/overlay/main.ts:134-160,262-303,391-420` -- pack-host 的 `onCall` 接 `wandering.onCall`;`imageReady` 用 `textures.get(...) !== undefined`;圖層順序 角色 → 飛行物件 → 名牌;`show('drawnProjectiles', …)`;更新檔頭註解。`src/overlay/context-loss.ts:203-210` 清單補 `drawnProjectiles: '0'`。
- spritesheet 當飛行物件：用 `look.frames(asset)` 的第一個格名。

**文件** -- `docs/pack-api-v1.md`:2.1 表格 `projectiles`;3.3 提到 `hitbox` 的用途;第 7 節 `events[]` 加 `hit`(放在 `proximity` 之後、獨立一段;4.10 會在同一處加 `state-broadcast`)與 256 則上限的列舉;8.2 表格、「行為在 Epic 4 才加入」那句(只剩 hold/face)、參數段(沒帶 `from` 不丟 `TypeError`、整則丟棄)、新增「`stage.fire`(定案)」一段(欄位、方向、上限數值、圖朝右、大小、通用物件、判定看中心點、擋路、目標發射當下決定);第 9 節「還沒實作」拿掉這幾項。

**Shared files touched:** 上面「共用合約」五個檔與 `docs/pack-api-v1.md`。Story 4.10 同時在改 `host.ts`、`stage-messages.ts`、`messages.ts`、`version.ts`、`docs/pack-api-v1.md`、`main.ts` 檔頭;B7 在 `src/main/`。

## Tasks & Acceptance

**Execution:**
- [x] 第 1 層 `src/shared/pack-api/{stage,manifest,messages,version}.ts`、`src/shared/{sandbox,constants}.ts`、`src/sandbox/worker-bootstrap.ts`、`src/overlay/pack-host/{rules,draw-rules,host,stage-messages}.ts` -- 呼叫格式、manifest 寫法、`hit` 事件、每 actor 次數上限 -- 兩端合約。
- [x] 第 2 層 `src/overlay/world/{targets,projectiles,wander-stage}.ts`、`src/overlay/renderer/{scene,projectile-layer}.ts`、`src/overlay/{main,context-loss}.ts` -- 彈道、命中、畫面與接線 -- 位置與命中只歸 world。
- [x] 第 3 層 `docs/pack-api-v1.md`、`test/e2e/fire.spec.ts`(新) -- 作者文件;真的沙盒裡兩隻角色，一隻朝另一隻發射，1.1 包收到 `hit`,`drawnProjectiles` 出現過 -- `main.ts` 的接線只有 e2e 驗得到(RP-14)。
- [x] 各層 vitest -- 矩陣每一列至少一個測試。

**Acceptance Criteria:**
- Given 兩隻角色同場，其中一隻的包每隔幾秒朝另一隻發射，when 使用者看畫面，then 看得到物件從角色身上飛出、飛過畫面、碰到對方就消失;被打中的包有處理 `hit` 就有反應，沒處理就沒事。
- Given 現有的角色包(都不會發射),when 角色遊走、被拖、換角色，then 畫面跟 4.5 一樣。

## Implementation Notes

### 第 1 層

**做了什麼：** 照 Code Map 的「共用合約」「沙盒與 pack-host」兩段完成(`context-loss`、`main.ts` 的 `onCall` 還沒接，`stage.fire` 通過檢查後目前沒有人接手);`CODEMAP.md` 已重跑。

**決定與意外：**
- 沙盒原本抄到 `NaN`、`undefined` 會當場丟 `TypeError`,跟矩陣「沒帶 `from`」那列(NaN 要由 pack-host 丟棄、不讓包丟例外)衝突。`copyPlain` 加選填參數 `missingAsNull`,只有 `fire` 用:`undefined`、`NaN`、無限大抄成 `null`,送出後被當 `invalid` 丟棄並記 `packId`。所以 `fire` 的 `actorId` 是 `undefined` 時也改成丟棄，不再丟 `TypeError`;`hold`、`face`、`draw` 不變。圖、函式、class 的實例等照舊丟 `TypeError`。
- 第二個參數裡多的欄位由沙盒略過(只取四個);`from` 裡多的欄位才會讓整則被丟。`target: null`、`object: null`、`angle: NaN` 是格式錯，整則丟棄。
- zod 的 union 確認可用：`speed`／`range` 超出範圍指到 `projectiles.zap.speed`(`too_big`／`too_small`),多欄位是 `unrecognized_keys`。例外：物件寫法沒寫 `asset` 或型別不對(例如 `speed: "900"`)時是 `invalid_union`,只指到 `projectiles.zap`,匯入頁顯示「不符合任何一種允許的寫法」。
- `BitmapWindow` 型別併進 `rules.ts` 的 `ActorWindow`。次數上限只算有交給 `onCall` 的;沙盒重建後重新計算。

**交給第 2 層：**
- `onCall(packId, call)` 的 `call.type === 'stage.fire'` 時:`from` 一定有、是有限數字;`object`(任何字串)、`angle`、`target`(可能不在場，也可能是自己)選填。world 因在飛太多而不發射時，那次仍算進次數。
- 素材與速度：`projectileOf(look.manifest, call.object)` → `{ asset, speed?, range? }` 或 `undefined`(＝通用物件)。
- 上下限 `PROJECTILE_SPEED_MIN/MAX`、`PROJECTILE_RANGE_MIN/MAX` 在 `src/shared/pack-api`;預設、`PROJECTILES_IN_FLIGHT_MAX`、`PROJECTILE_EXIT_MARGIN` 在 `src/shared/constants.ts`(目前沒有人用)。
- `hit` 型別用 `Extract<FrameEvent, { type: 'hit' }>`;放進 `tick` 的 `events` 就會照 API 版本分送。

**交給第 3 層：** 文件 8.2 的「參數(定案)」段說 `undefined` 會丟 `TypeError`,要寫明 `stage.fire` 的 `undefined`／`NaN` 例外。

### 第 2 層

**做了什麼：** 照 Code Map 的「世界」「畫面」兩段完成：`world/targets.ts`、`world/projectiles.ts`、`renderer/projectile-layer.ts`(新),`wander-stage.ts` 的 `onCall`、`imageReady`、`random`,`scene.ts` 的 `projectiles`,`main.ts` 接線與圖層，`context-loss.ts` 的 `drawnProjectiles`。`CODEMAP.md` 已重跑。`main.ts` 的接線沒有單元測試，只有第 3 層的 e2e 驗得到(RP-14)。

**決定與意外：**
- `object` 是 `projectiles` 的 key、但圖還沒載好或載入失敗時：外觀換成通用物件，速度與射程仍用 manifest 寫的;不認得的 `object` 才用舞台預設。因此改了 `constants.ts` 兩個預設值的註解(第 1 層原本寫成「通用物件一律用預設」)。
- 乘完「大小」後上下限都夾(照第 1 層 `manifest.ts` 的註解):0.5 倍的角色配每秒 50 的物件，仍是每秒 50。
- 碰到 hitbox 的邊就算打中;同時碰到好幾隻(例如出發點就疊在兩隻身上)時，打中 StageView 順序在前的那隻。
- 射方當下放不上(manifest 還沒來，或還沒有位置)時不發射，也不記錄。
- 最後一隻離場時在那個 tick 清掉;暫停中沒有 tick,所以 `placing()` 看到沒有角色時也清一次，免得下一隻角色進來時看到舊的物件。
- 圖在兩個 tick 之間消失時，畫面當下就先畫通用物件，下一個 tick 才由 world 定下來。
- `pixi-stage.ts` 的 `reorder` 改成匯出，給 `projectile-layer.ts` 用。`projectile-layer.ts` 沒有做 `destroy()`:`main.ts` 用不到。

**交給第 3 層：**
- e2e 看 `body` 的 `data-drawn-projectiles`(`dataset.drawnProjectiles`):每個畫面格更新，沒有時是 `0`。預設速度每秒 600,兩隻站太近時物件一、兩個 tick 就消失，要抓到大於 0,可用慢的 `speed`(最低 50)。
- 角色會遊走，直線飛的物件可能打不中;要穩定打中，就把兩隻都關掉遊走，或每隔一段時間射一次直到打中。
- 文件要寫到的：碰邊算打中、夾上下限的順序(先乘「大小」)、圖沒載好時仍用 manifest 的速度與射程、中心點離開畫面 100 才移除、圖以中心點對齊 `from`。

### 第 3 層

**做了什麼：** `docs/pack-api-v1.md` 照 Code Map 的「文件」段改完，新增 `test/e2e/fire.spec.ts`(一個測試),`CODEMAP.md` 已重跑。沒有改 `src/`:e2e 沒有發現接線的問題。

**e2e 怎麼蓋到 `main.ts` 的三條接線(RP-14):** 每條都在 `.vite/` 的建置成品裡弄壞再跑一次(不動 `src/`,跑完還原),測試都會變紅。
- `onCall` 沒接：沒有東西發射，`drawnProjectiles` 一直是 0。
- `imageReady` 永遠回 false:`hit` 一直是 `generic`,等不到 `custom`。反過來永遠回 true 時 e2e 分不出來，那邊只有 `wander-stage` 的單元測試。
- 飛行物件層沒畫：`drawnProjectiles` 一直是 0。有畫但忘了放進 `app.stage` 時這個數字照樣大於 0,所以另外看包的圖有沒有交給 WebGL:PixiJS 第一次真的畫到才會上傳，而這張圖沒有別的地方會用到。

**決定與意外：**
- 測試包用 manifest 的 `defaults.wander` 關掉遊走，兩隻各站左下、右下的格子，所以每一發都會中;第二個 session 在 app 開著時才寫入，先確認只有一隻時 `drawnProjectiles` 是 0。
- 圖層順序(角色 → 飛行物件 → 名牌)沒有測試驗到，要靠預覽看。
- 文件寫得比原本的交代細一點：第二個參數的 `object`、`angle`、`target` 是 `undefined` 時等於沒寫，照樣發射;`from`、`fromActorId` 是 `undefined`,或任何一處是 `NaN`、無限大才會丟棄。
- 列表以外順手改正的過時句子：第 3 節表格與 3.3、第 9 節的 `hitbox` 用途，8.4 的限速列舉，第 9 節的 1.0 鏡像(`from`、`angle` 也跟著翻)與 1.1 不翻，第 11 節的已定案清單。

### 驗證結果與目前狀態(2026-12-16 18:01)

- 完整單元測試 `npx vitest run`:127 個檔、6,360 個測試全過(另有 1 個檔、2 個測試是既有的略過)。
- `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`:通過。
- 整套 `npm run e2e`:47 個全過，含新的 `fire.spec.ts`。
- 預覽包(放在 repo 外的共用筆記資料夾 `4-6-preview/`)用正式建置實際跑過一次：三隻上台、同時最多 3 個在飛、被打中有噴紙片、沒有丟棄或失敗的紀錄。那支臨時測試已刪。
- **2026-12-17：** 已與 4.10、B7 合併，檢查與 e2e 全過。使用者決定直接通過預覽（`user_preview: approved`）；預覽時畫面上只有一隻角色，沒有看到互丟與被打中的畫面，之後不喜歡再走「小改」。

## 與 4.10 合併（明天，4.10 先進 main）

2026-12-16 17:40 唯讀看過 4.10 的定稿，17:50 在 4.6 三層都做完後用 `git merge-file` 在暫存區又試合一次(baseline 相同，都是 `b1ab482`)。沒有邏輯衝突，衝突的地方都是「兩邊都留」。**但不能直接選「兩邊都接受」**：有幾塊的結尾括號只剩一份，會接壞，照下表合。

| 檔案 | 結果 | 怎麼合 |
|---|---|---|
| `src/overlay/pack-host/host.ts`、`src/overlay/main.ts`、`test/overlay/pack-host-draw.test.ts` | 自動合 | 不用動。順序正確：world 的事件(含 `hit`)在前，`state-broadcast` 在後 |
| `src/overlay/pack-host/stage-messages.ts` | 衝突 2 處 | `EVENT_API_VERSIONS` 兩行都留(`hit` 在 `'state-broadcast'` 前);檔頭把 `hit`、`state-broadcast` 兩段說明都列上 |
| `src/shared/pack-api/messages.ts` | 衝突 4 處 | `hitEventSchema`(含 `HIT_PROJECTILE_KINDS`)與 `stateBroadcastEventSchema` 都留，各自要有完整的 `/** … */` 與 `});`;`frameEventSchema` 兩個都列;檔頭與 `frameEventSchema` 的註解寫成四種 1.1 事件 |
| `src/shared/pack-api/version.ts` | 衝突 2 處 | `HIT_API_VERSION`、`STATE_BROADCAST_API_VERSION` 都留，各自補完整的註解與物件;`PACK_API_VERSION` 註解兩個都列，刪掉 4.10 的「a hit's event among it」與 4.6 的「another actor's state changing」(都已做完) |
| `test/shared/pack-api/messages.test.ts` | 衝突 2 處 | 兩個 `describe` 都留，各自補完整的開頭與結尾 |
| `test/overlay/stage-messages.test.ts` | 衝突 2 處 | 留 4.6 的「1.0 包：…hit」整個 `it`;後面「隱私」那條的標題用 4.10 的版本;檔頭兩個都列 |
| `docs/pack-api-v1.md` | 衝突 3 處(都在第 7、9 節) | ① 第 7 節 `events[]` 那句 256 則上限：列舉寫成「…`proximity` 的 `end`、`hit`、`state-broadcast` 都可能收不到」。② `hit` 與 `state-broadcast` 兩段都留，`hit` 在前;`state-broadcast` 那段的「排在同一個 tick 的 `enter`、`leave`、`grab`、`proximity` 之後」補上 `hit`。③ 第 9 節兩條：以 4.6 的為底，事件改成「`grab`、`proximity`、`hit`、`state-broadcast`」,「還沒實作」刪掉「其他互動事件(別的角色狀態改變)」 |
| `sprint-status.yaml` | 衝突 2 處 | 4-10、4-11 用 4.10 的，4-6 用這裡的，`last_updated` 取較新的 |
| `CODEMAP.md` | 衝突 | 不手動合：隨便選一邊，再跑 `npm run codemap` |
| `deferred-work.md`、`review-patterns.md` | 兩邊都在檔尾追加 | `.gitattributes` 設了 `merge=union`，git 會自動兩邊都留，不用動 |

合完要跑：`npm run codemap`、`npm run typecheck`、`npx vitest run --reporter=dot`、`npm run lint`、`npm run e2e`。typecheck 會抓到漏留的事件(`EVENT_API_VERSIONS` 必須列出每一種)。

## Spec Change Log

## Review Triage Log

2026-12-16 17:55，三層各跑一次。BH＝Blind Hunter、VG＝Verification Gap、EC＝Edge Case Hunter。沒有 intent_gap、bad_spec；程式行為不用改，修的是文件、註解、測試。

| 編號 | 內容 | 判定 | 去向 | 依據 |
|---|---|---|---|---|
| BH1、EC4 | 離場邊距固定 100，長過約 200 DIP 的圖會在還看得到一部分時消失 | low | patch | 屬實：匯入允許單邊 4096 px，`isNearCanvas` 只看中心點。凍結段定的就是看中心點，所以改註解(原本寫「已看不到」)並在文件告訴作者，不改行為 |
| BH2 | 飛行物件的圖沒有尺寸上限，也不受 `bounds` 裁切 | low | reject | 屬實，但不是繞過：`bounds` 本身就沒有尺寸上限，包現在就能畫滿畫面。不裁切是 AC 寫明的。加上限是新的公開規則 |
| BH3、EC5 | 兩個 tick 之間，物件會先畫到目標身體裡再消失 | low | reject | 屬實：預設速度最多 20 DIP，最快 100 DIP，各一格畫面。看起來是「碰到身體才消失」;要修得讓畫面那邊也算命中，不值得 |
| BH4、EC2 | `canvas` 是 `null` 時物件不動，恢復後一次掃完整段，可能誤中 | low | reject | 屬實，但只有完全沒有螢幕時才會發生，後果是多一次被打中的反應 |
| BH5、EC1 | WebGL context 遺失期間全部離場、又有新角色進來，舊物件還在 | low | reject | 屬實：遺失期間沒有 tick 也沒有 `placing()`。要剛好在遺失的短時間內全走又進來，後果同上;修它要多一條接線 |
| BH6 | 只有每隻角色的在飛上限，沒有總上限 | low | reject | 屬實，但每個物件最久飛 160 秒，總數受同時期的角色數限制 |
| BH7 | 在飛超過 20 個、放不上畫面時靜默不發射 | low | reject | 凍結的矩陣寫「靜默丟棄」，文件也寫了不記錄 |
| BH8、VG2 | manifest 的 `range`、畫布右緣的接線沒有測試分得出來 | medium | patch | 預先查證過的缺口。`range` 是 AC 主路徑：改成 `undefined` 測試全過 |
| BH9、VG3 | 「圖沒好時仍用 manifest 速度」沒有測試分得出來 | medium | patch | 同上，文件有承諾;加一個案例就好 |
| BH10 | `object`、`angle`、`target` 是 `undefined` 仍照樣發射，沒有測試 | low | patch | 屬實：`sandbox.test.ts` 只有 `from: undefined` 的案例。包很容易寫出 `target: undefined` |
| BH11 | 隱私測試沒有加 `hit` | false | reject | 漏出去的情況不會發生：`hitEventSchema` 是 strict，`messages.test.ts` 已驗帶 `packId`、`characterId`、`object`、座標都被拒，每則訊息也都過這個 schema |
| BH12 | 文件範例在 `me` 不在場時會丟例外 | medium | patch | 屬實：解構 `undefined` 會讓整個 `frame` 失敗，作者會照抄 |
| BH13 | `angle` 是度、sprite 的 `rotation` 是弧度，沒有提醒 | low | patch | 屬實(文件 8.1 表格寫弧度)，加一句 |
| BH14 | 從別人的 hitbox 裡面發射會怎樣，文件沒寫 | low | patch | 屬實，加一句 |
| BH15 | 從發射到 `hit` 的時間可以推出距離 | low | reject | 屬實，但事件本身不帶座標;AD-18 要藏的是對方是哪一包、哪個角色，不是位置。`proximity` 也推得出遠近 |
| BH16、VG1 | 圖層順序(角色 → 飛行物件 → 名牌)沒有測試鎖住 | medium | defer | 屬實，現在的順序是對的。跟 `deferred-work.md` 裡 3.8 那條是同一個原因，要改圖層的組裝方式;追加一筆 |
| BH17 | 測試的「一個 tick」是 50 ms，實際約 33 ms | false | reject | `step` 吃任何時間，測試驗的是同一段程式，沒有壞結果 |
| BH18 | `from` 大到溢位時，物件會在無限遠處畫一格 | low | reject | 屬實，下一個 tick 就移除(已有測試);正常的包不會寫到那麼大 |
| BH19 | 通用物件每次發射都重新建一次圖形 | low | reject | 屬實，但一隻每秒最多 5 次、每個幾條線，看不出差別 |
| EC3 | 出發點在畫布外超過 100、往內射時，第一個 tick 就消失 | low | patch | 屬實。要站在邊緣、槍口又伸出去 100 以上才會遇到;矩陣寫「超過邊距就移除」，在文件補一句 |
| VG4 | `main.ts` 的 `imageReady` 永遠回 true 時測試分不出來 | medium | reject | 預先查證過。規則本身有單元測試，AC 主路徑 e2e 已驗;照 `bmad-build.toml`「AC 主路徑以外的缺口不做、也不記」 |
| VG-O1 | `sandbox.test.ts` 約 1020 行的標題還說 `fire` 遇到 `undefined` 會丟 `TypeError` | low | patch | 屬實(RP-25) |
| VG-O2 | `deferred-work.md:317` 引用的那行程式已經變成三層 | low | defer | 屬實，只能在檔尾追加，跟 BH16 同一筆 |

## Design Notes

- 方向在發射當下決定、直線飛，所以會走動的目標可能打不中;這是第一版「直線」的意思。
- 命中看中心點而不是圖的外框：包的圖大小不一、又會旋轉，中心點最好懂也最好寫進文件。
- `imageReady` 由 world 在發射時和每個 tick 問一次，所以「畫面上是什麼」和 `hit.projectile` 一定一致。
- 發射範例(朝 `target`,從槍口):`stage.fire(me, { from: { x: -28, y: -70 }, object: 'zap', target: other })`;manifest:`"projectiles": { "zap": { "asset": "spark", "speed": 900, "range": 1500 } }`。

## Verification

**Commands:**
- `npx vitest run test/overlay test/shared test/sandbox` -- 全過
- `npm run typecheck` -- 無錯誤
- `npm run e2e` -- 全過(要先跟主 session 協調)
