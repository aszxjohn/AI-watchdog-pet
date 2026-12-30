# 拆 wander.ts、命中計算搬出 renderer(回顧待辦 D8)

狀態:已確認   大小:一般   版本:v1
目前階段:Phase 7。簽收完成(2026-12-30);全套檢查與本機 e2e(62 個)通過。等使用者 commit、push,之後等 `main` 的 CI(Windows 的 check 與 e2e)全綠才改成完成

## 要解決什麼

Epic 4 回顧(`_bmad-output/implementation-artifacts/epic-4-retro-2026-12-22.md:99-108`)的三個發現,合成行動項目 D8(同檔 `:122`):

- **A2**:`src/overlay/world/wander.ts` 現在 1,317 行,每個 tick 約十種情況的先後只靠程式寫的順序表達。回顧的 S3、S4 兩個缺陷都是順序造成的。
- **A3**:命中範圍的計算放在繪圖模組 `src/overlay/renderer/scene.ts`,`src/overlay/world/` 反過來 import renderer(`wander-stage.ts:78-87`)。
- **A6**:沒人用的「排成一列」仍是 `buildScene` 的預設位置(`scene.ts:508`),overlay 漏傳位置時不會報錯,角色會默默排成一列。

使用者 2026-12-22 原本決定「等下一個移動功能之前做」,2026-12-24 改成現在做。

## 做完會看到什麼

畫面上沒有任何不同。這是行為不變的重構:角色的遊走、招式、命中、滑鼠接住與穿透,都跟現在一樣。改變的只有程式怎麼分檔、誰依賴誰。

## 需求與驗收

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 行為不變:遊走、招式、狀態招式、走回、捏起來、轉向、靠近與碰撞、發射物件打中、指向互動、滑鼠接住與穿透的結果都跟改之前相同 | 既有單元測試的斷言不改就全過(只改 import 路徑,以及 R4 要求的 `place` 傳法);亂數的呼叫順序不變(既有 wander 測試用固定種子比對位置);e2e 57 個全過 |
| R2 | `wander.ts` 依職責拆開(拆法照選定的方案);每個 tick 的先後順序在一處看得到 | 列出拆完的檔案與行數;指出順序寫在哪 |
| R3 | 命中計算不在 `src/overlay/renderer/`;`src/overlay/world/` 不 import `src/overlay/renderer/` | 搜尋 `src/overlay/world/` 內 `renderer/` 的 import 為 0 筆;`dependency-cruiser` 新規則會擋,`test/tooling/guard-rules.test.ts` 有這條規則的測試 |
| R4 | `buildScene` 的位置(`place`)沒有預設值,漏傳時型別檢查報錯 | `npm run typecheck` 通過;實作時把 overlay 的傳入拿掉確認 tsc 報錯(一次性確認,不留在 repo) |
| R5 | 搬動的邏輯有測試 | 新模組各有直接測試(主路徑);既有測試照舊 |
| R6 | 角色包 API、作者文件、角色包、動畫、存檔格式、IPC 通道都不變 | diff 不含 `src/shared/pack-api/`、`docs/pack-api-v1.md`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/` |
| R7 | `dependency-cruiser` 規則、`CODEMAP.md`、架構文件提到命中計算位置的那一句(AD-17)跟著更新;全部檢查通過 | `typecheck`、`lint`、`depcruise`、`codemap:check`、`vitest`、e2e 的輸出 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有 | `src/panels/` 不 import `src/overlay/`(`.dependency-cruiser.cjs` 的 `layers-depend-only-on-shared`) |
| 畫面:桌面角色 | 有 | `src/overlay/world/`、`src/overlay/renderer/scene.ts`;只搬位置與改依賴方向 |
| preload 與通道合約 | 沒有通道變動 | `src/shared/constants.ts:437-454` 的 `STAGE_ROW_*` 三個常數是否搬走,看決定 3 |
| main 業務邏輯 | 沒有 | |
| 存檔格式 | 沒有 | |
| 角色包 API 與作者文件 | 沒有 | `src/shared/pack-api/`、`docs/pack-api-v1.md` 不動 |

## 固定問題的答案(都已由回顧、使用者指示或程式回答)

| # | 問題 | 答案與依據 |
|---|---|---|
| Q1 | 畫面上會看到什麼不一樣 | 沒有。使用者 2026-12-24 的指示:行為不變的重構 |
| Q2 | 什麼情況觸發 | 不適用,沒有新行為 |
| Q3 | 撞在一起時怎麼辦 | 現有先後順序原樣保留,列在「調查結果」的「同時發生的情況」 |
| Q4 | 已存的設定和已匯入的角色包 | 不動;角色包 API 不變 |
| Q5 | 哪些不能被改到 | 記憶裡兩條「已定案的動畫」規則已讀;這次不改任何角色包與動畫,`resources/` 與 `docs/pack-api-v1.md` 不碰 |
| Q6 | 這次不做什麼 | 見「這次不做」 |

## 留給這次的延後項目(`deferred-work.md`)

用 `wander`、`scene.ts`、`layout`、`rowLayout`、`hitbox`、`命中`、`world/`、`renderer/`、`D8` 搜尋。跟這次範圍有關的只有一條,不納入:

- `:362`(4.1 審查 B5):角色移動時畫面更新仍限每秒 30 格,要不要提高要先量 CPU/GPU。這是行為改變,不屬於這次。

沒有指名留給 D8 的條目。

## 還沒決定

| 編號 | 問題 | 必答? |
|---|---|---|
| 無 | 三個決定都已回答(見「已決定」) | |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-22 | D8 做不做 | 做,原訂下一個移動功能之前 | 使用者(回顧) |
| 2026-12-24 | 什麼時候做 | 現在做;行為不變;角色包 API 不變;不改任何角色包與動畫 | 使用者(主對話轉達) |
| 2026-12-24 | 規格(關卡 0) | 確認 | 使用者(回覆「都照建議」) |
| 2026-12-24 | 決定 1:`wander.ts` 拆多深 | 1B:依職責拆成 6 檔,原樣搬移;`update` 改成具名步驟的清單 | 使用者 |
| 2026-12-24 | 決定 2:命中計算搬去哪 | 2A:搬進 `src/overlay/world/`,`scene.ts` 向 world 拿;加規則「world 不得 import renderer」 | 使用者 |
| 2026-12-24 | 決定 3:A6「排成一列」 | 3A:`place` 必填;`rowLayout` 與三個 `STAGE_ROW_*` 常數搬到 `test/helpers/row-layout.ts`。同意從 `src/` 移走清單上的三項內容 | 使用者 |
| 2026-12-24 | 實作計畫與測試計畫(關卡 2、3) | 同意 `plan-v1.md`,可以開始寫程式 | 使用者(回覆「同意,開始寫」) |

## 這次不做

- 不修任何行為問題,包含回顧「未證實」的那條(包晚一個 tick 送 `stage.move(id, null)`)。
- 不加新的移動功能(弧線跳躍等)。
- 不動每秒 30 格的上限、不動 `pixi-stage.ts` 的繪圖。
- 不改 `wander-stage.ts` 每個 tick 的流程順序。
- 不改 e2e 測試。

## 使用者給的素材

無(沒有畫面變動)。

## 調查結果(Phase 1,2026-12-24)

### 基準(改之前,這個分支 `1f7e397`)

| 檢查 | 結果 |
|---|---|
| `npx vitest run` | 139 個檔通過、1 個略過;6,788 個測試通過、2 個略過 |
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過 |
| `npm run depcruise` | 0 違反(395 個模組、2,230 條依賴) |
| `npm run codemap:check` | 通過 |

`node_modules` 已存在,套件版本與 `package-lock.json` 一致(比對 `node_modules/.package-lock.json`:版本不同 0、缺少 0),沒有跑 `npm ci`。

### 現況

- `wander.ts`(1,317 行)裡混了六種東西:檔頭說明 99 行;對外介面 `Wanderer` 與 `WanderMember`(`:166-284`);遊走範圍與可站範圍的幾何(`wanderAreaOf`、`reachOf`、`rangeOf` 等,`:286-308`、`:405-456`);選點(九宮格、新角色落點 `arrivalPoint`、方向輪 `nextPoint`,`:458-483`、`:629-732`);「一段路」的型別與算式(`Leg`、`positionAt`、`segmentLeg` 等,`:310-363`、`:485-592`);以及主體 `createWanderer`(`:594-1317`)。
- 主體裡,招式與走回的六個函式(`startMove`、`returnLeg`、`runMove`、`keepPlace`、`noteState`、`goBack`,`:816-1049`)只改傳進來的那隻角色,不用到主體的共用資料(`walkers`、`onHold`、亂數),可以原樣搬出去。
- 每個 tick 的先後順序寫在 `update`(`:1051-1153`),約 100 行,一路用提早返回表達。
- 連最基本的型別 `WorldRect` 也定義在 `wander.ts:164`,`projectiles.ts:49`、`proximity.ts:32`、`targets.ts:25`、`scene.ts:115` 都為了這個型別 import `wander.ts`。
- 命中相關的函式在 `scene.ts`:`worldBoxOf`(`:330`)、`hitAreaOf`(`:347`)、`sceneMembers`(`:414`)、`mirrorBox`(`:463`)、`mirrorPoint`(`:468`)、`stageMirrors`(`:476`)、`placedHitbox`(`:491`)。world 用它們算每隻角色在世界座標的命中框與靠近框(`wander-stage.ts:220-246` 的 `bodiesOf`),再交給靠近碰撞、發射物件、指向互動。
- renderer 也 import world(`scene.ts:107-115`:`layout`、`projectiles`、`states`、`wander`),所以兩個資料夾互相依賴。沒有檔案層級的循環,所以 `no-circular` 沒抓到;目前沒有任何規則管 world 與 renderer 的方向。
- `rowLayout`(`layout.ts:48`)在 `src/` 只剩 `scene.ts:108`(import)與 `:508`(預設值)在用;overlay 一律傳遊走的位置(`main.ts:306` 的 `...wandering.placing()`)。測試有用:`test/overlay/scene.test.ts` 的 63 次 `buildScene` 大多靠預設的一列來排位置,`test/overlay/world.test.ts:392-439` 有 3 個 `rowLayout` 自己的測試。
- 架構文件 AD-17 寫著命中「由 `overlay/renderer/scene.ts` 計算、world 取用」(`ARCHITECTURE-SPINE.md:219`),AD-3 與 AD-10 則寫碰撞框歸 `overlay/world`(同檔 `:82`、`:151`)。
- `dependency-cruiser` 的每條規則在 `test/tooling/guard-rules.test.ts:239-623` 都有測試(用假的專案樹製造違規),新增規則要照同樣寫法補。

### 影響檔案清單(以建議的 1B + 2A + 3A 為準;選了別的方案,Phase 2 的計畫會照改)

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `src/overlay/world/wander.ts:1-1317` | 桌面角色 | 改:拆檔(決定 1) | `wc -l` | 1,317 行 |
| `src/overlay/world/wander-stage.ts:78-87,220-246` | 桌面角色 | 改:不再 import renderer;`bodiesOf` 搬到命中模組(決定 2) | `grep -n "renderer/scene" src/overlay/world/*.ts` | 只有 `wander-stage.ts:87` |
| `src/overlay/renderer/scene.ts:107-115,330-352,386-498,508` | 桌面角色 | 改:命中函式與 `sceneMembers` 搬出;`place` 必填(決定 2、3) | 讀檔 | 七個函式的位置如「現況」 |
| `src/overlay/world/layout.ts:1-64` | 桌面角色 | 改:`WorldPoint`、`WorldSize` 搬到幾何模組;`rowLayout`、`RowMember` 看決定 3 | `grep -rcw rowLayout src test` | src 只有 `scene.ts` 2 次、`layout.ts` 1 次;test 有 `world.test.ts` 6 次、`scene.test.ts` 2 次 |
| `src/overlay/world/moves.ts:28-45` | 桌面角色 | 改:`Range`、`clampInto` 搬到範圍模組(1B);`:5`、`:30` 的註解提到 `wander.ts's rangeOf` | 讀檔 | |
| `src/overlay/world/projectiles.ts:47-49` | 桌面角色 | 改:只改型別的 import 路徑 | `grep -rn "from './wander'\|from './layout'" src/overlay/world` | 共 10 行 |
| `src/overlay/world/proximity.ts:32` | 桌面角色 | 同上 | 同上 | |
| `src/overlay/world/targets.ts:23-25` | 桌面角色 | 同上 | 同上 | |
| `src/overlay/world/grab.ts:28-29` | 桌面角色 | 同上(`Wanderer` 仍在 `wander.ts`) | 同上 | |
| `src/overlay/main.ts:17-46,113-118` | 桌面角色 | 改:檔頭說明提到的模組;import 不變(`createWanderer` 仍在 `wander.ts`、`buildScene` 仍在 `scene.ts`) | `grep -n "wander\|buildScene" src/overlay/main.ts` | |
| `src/shared/constants.ts:437-454` | 通道合約(常數) | 看決定 3:3A 搬到測試輔助檔;3B、3C 只改或不改註解 | `grep -rn "STAGE_ROW_" src test` | src 只有 `constants.ts` 與 `layout.ts` 在用 |
| `.dependency-cruiser.cjs` | 工具 | 改:加一條 world 不得 import renderer | 讀檔 | 目前 19 條,沒有管這個方向的 |
| `test/tooling/guard-rules.test.ts:240-259` 與違規樹 | 測試 | 改:規則清單加一條、加違規與放行的案例 | 讀檔 | |
| `test/overlay/wander.test.ts:14-21,2364-2395` | 測試 | 改:import 路徑;`wanderAreaOf` 的測試跟著搬到新模組的測試檔 | `grep -n "^describe" test/overlay/wander.test.ts` | 7 個區塊 |
| `test/overlay/wander-stage.test.ts:19-26` | 測試 | 改:import 路徑 | 讀 import 區 | |
| `test/overlay/scene.test.ts:18-37,151-181,1786-1829` | 測試 | 改:import 路徑;輸入輔助函式明確傳 `place`;`sceneMembers` 的測試跟著搬 | `grep -c "buildScene(" test/overlay/scene.test.ts` | 63 |
| `test/overlay/grab.test.ts:10-16`、`test/overlay/proximity.test.ts:13`、`test/overlay/moves.test.ts`、`test/overlay/world.test.ts:8,392-439` | 測試 | 改:import 路徑;`rowLayout` 的 3 個測試看決定 3 | 讀 import 區 | |
| 新增:幾何、範圍、選點、路段、角色狀態、命中、成員各模組的測試檔 | 測試 | 新增(R5) | | |
| `CODEMAP.md:196-210` | 文件 | 重新產生(`npm run codemap`) | `grep -n "overlay/world/" CODEMAP.md` | 10 行 |
| `_bmad-output/planning-artifacts/architecture/architecture-gundam-pet-2026-11-02/ARCHITECTURE-SPINE.md:219` | 文件 | 改一句:命中改由 `overlay/world` 計算 | `grep -n "renderer/scene.ts" 該檔` | 1 行 |
| `_bmad-output/implementation-artifacts/sprint-status.yaml:262` | 文件 | `epic-4-retro-d8-split-wander` 的狀態;CI 全綠後才改,由主對話安排 | `sed -n 258,263p` | 目前 `open` |
| 不改(只是註解提到 `wander.ts` 或 `scene.ts`,搬完後說法仍成立,實作時逐一核對):`src/overlay/canvas-input.ts:11`、`src/overlay/pack-host/host.ts:145,292`、`src/overlay/pack-host/stage-messages.ts:34,138`、`src/overlay/renderer/missing-log.ts:4`、`src/overlay/renderer/pixi-stage.ts:2,33`、`src/overlay/renderer/particles.ts:12`、`src/overlay/world/states.ts:11`(共 7 個檔) | 桌面角色 | 不改 | `grep -rn "scene\.ts\|wander\.ts" src` | 如左 |
| 不改:`src/overlay/pointer.ts`、`src/overlay/world/world.ts`、`src/shared/pack-api/`、`docs/pack-api-v1.md`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/`、`test/e2e/`、`prototypes/`、`scripts/` | — | 不改:沒有 import 這些模組,或不在範圍 | `grep -rln "overlay/world\|renderer/scene" prototypes scripts resources test/e2e test/helpers` | 0 筆 |

### 同時發生的情況(現在的先後,這次原樣保留)

每個 tick,`wander-stage.ts:267-292` 依序做:角色移動(`wanderer.step`)→ 算每隻的命中框與靠近框 → 靠近與碰撞事件 → 發射物件前進與打中事件 → 通知角色包(`:361-374`,即使前面丟例外也會通知)。

`wanderer.step` 對每隻角色(`wander.ts:1051-1153`)依序:

1. 記下狀態或狀態招式有沒有變(被捏著、放不下時也記)。
2. 被使用者捏著:留在被拖到的位置;範圍縮小才推回範圍內。到此為止。
3. 命中框放不進範圍:站到範圍中央,招式結束、要求作廢。到此為止。
4. 更新「留在原地」的位置;剛被放下且有狀態招式,排一段停頓。
5. 角色包要求的招式(開始、停止)與正在跑的招式(換段、結束)。還在跑就到此為止。
6. 走回留在原地的位置。還在走就到此為止。
7. 狀態招式(一圈接一圈;剛放下先停頓)。開始了就到此為止。
8. 範圍或大小變了:推回範圍內,走路中的重新選點。
9. 留在原地(不遊走或被包 hold):站著不動。到此為止。
10. 遊走:停 → 走 → 停。

兩個 tick 之間直接生效的:捏起來、拖、放下、`hold`、轉向、`move`、`stop`(`wander.ts:1221-1315`)。

### IPC 回應包裝

不適用:不新增也不修改 IPC 通道。

### 方案

#### 決定 1:`wander.ts` 拆多深

| 方案 | 做法 | `wander.ts` 剩多少 | 風險與取捨 |
|---|---|---|---|
| 1A 最小 | 只照回顧原文搬「選點」與幾何 | 約 1,080 行 | 風險最低。先後順序(A2 的重點)沒有改善,檔案仍超過一千行 |
| **1B(建議)** | 依職責拆成 6 檔,原樣搬移;`update` 改成具名步驟的清單 | 約 640 行(其中約 190 行是介面說明) | 改動中等。程式是搬移不是改寫,亂數呼叫順序不變,靠既有 2,395 行 wander 測試與 e2e 把關 |
| 1C 最大 | 1B 再把主體改寫成「狀態加轉移表」 | 約 400 行 | 先後順序變成資料,最清楚。但這是改寫,行為風險與審查量最大,不建議跟搬檔一起做 |

1B 拆完的檔案(都在 `src/overlay/world/`):

| 檔案 | 放什麼 | 約幾行 |
|---|---|---|
| `geometry.ts` | 世界座標的型別(點、大小、矩形)與框的換算、鏡像 | 70 |
| `area.ts` | 遊走範圍、角色可以站的範圍 | 130 |
| `wander-points.ts` | 選點:新角色落點、方向輪、九宮格權重 | 190 |
| `legs.ts` | 一段路(停、走、走回、招式段落),某個時刻在哪 | 220 |
| `walker.ts` | 一隻角色的遊走狀態,以及招式、留在原地的位置、走回 | 300 |
| `wander.ts` | 對外介面、進場、每個 tick 的先後清單、捏起來、轉向、`hold`、`move`、`stop` | 640 |

`update` 會變成一份看得到的清單:被捏著 → 放不下 → 招式 → 走回 → 狀態招式 → 推回範圍 → 留在原地 → 遊走,每一步一個具名函式,順序只寫在這一處。

#### 決定 2:命中計算搬去哪

| 方案 | 做法 | 取捨 |
|---|---|---|
| **2A(建議)** | 搬進 `src/overlay/world/`:`hitbox.ts`(是否鏡像、命中框、滑鼠範圍、每隻角色的命中框與靠近框)、`members.ts`(哪些角色放得上舞台,原 `sceneMembers`),框的換算放 `geometry.ts`。`scene.ts` 改成向 world 拿;加規則「world 不得 import renderer」 | 符合架構 AD-3、AD-10(碰撞框歸 world)。`buildScene` 仍決定「哪幾隻畫得出來所以接滑鼠」(要看貼圖好了沒,這只有繪圖知道),但框一律用 world 算的。改動最小 |
| 2B | 2A 再把滑鼠範圍的組裝也搬出 `buildScene`,由 `overlay/main.ts` 向 world 要 | renderer 完全不碰命中。但 scene 測試裡十來個滑鼠測試要搬家、`main.ts` 接線變多;「畫出來才接滑鼠」仍得靠繪圖的資訊,只是多繞一層 |
| 2C | 搬到 overlay 根目錄的中立模組(跟 `pointer.ts` 並列),world 與 renderer 都依賴它 | 可行,也能加規則。但架構寫明碰撞框歸 world,放中立模組等於又多一個地方 |

#### 決定 3:A6「排成一列」

| 方案 | 做法 | 取捨 |
|---|---|---|
| **3A(建議)** | `place` 改成必填;`rowLayout` 與三個 `STAGE_ROW_*` 常數從 `src/` 搬到 `test/helpers/row-layout.ts`(只有測試在用),它自己的 3 個測試跟著搬 | 產品程式不再留沒人用的東西。**會從 `src/` 移走既有內容,清單見下,需要同意** |
| 3B | `place` 改成必填;`rowLayout` 留在 `src/` | 改動最小。但 `src/` 留著只有測試在用的程式 |
| 3C | 不處理 A6 | 漏傳時仍不會報錯 |

3A 會從 `src/` 移走的內容(搬到測試輔助檔,內容不消失):

- `src/overlay/world/layout.ts` 整個檔(64 行):`rowLayout`、`RowMember` 搬到 `test/helpers/row-layout.ts`;`WorldPoint`、`WorldSize` 搬到 `geometry.ts`。
- `src/shared/constants.ts:437-454`:`STAGE_ROW_RIGHT_MARGIN`、`STAGE_ROW_BOTTOM_MARGIN`、`STAGE_ROW_GAP` 與說明。
- `src/overlay/renderer/scene.ts:508` 的預設值 `place = rowLayout`。
