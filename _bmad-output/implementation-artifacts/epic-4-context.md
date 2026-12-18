# Epic 4 Context: 角色在桌面上活起來

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

讓角色活起來：在所選螢幕上遊走、可被左鍵拖走、右鍵開選單；角色之間透過通用事件與發射物件互動；包能請己方角色停下、轉向，並宣告「招式」由舞台照節奏移動角色。原則：移動與彈道歸舞台、演出歸包，舞台是唯一時鐘。

## Stories

- Story 4.1: 角色遊走
- Story 4.2: 游標在角色上才接收滑鼠
- Story 4.3: 右鍵角色選單
- Story 4.4: 左鍵捏起來拖走
- Story 4.5: 進場離場與靠近碰撞
- Story 4.10: 狀態廣播（在 4.7 之前做）
- Story 4.6: 發射物件與被擊中
- Story 4.11: 指定對象的互動（在 4.7 之前做）
- Story 4.7: 同包角色的特殊互動
- Story 4.8: 包請角色停下、恢復遊走與轉向
- Story 4.9: 招式：舞台照包宣告的節奏移動角色（包叫一次就跑一次）
- Story 4.12: 狀態自動循環與回停留點（從 4.9 拆出，接在 4.9 後面）

## Requirements & Constraints

- **遊走：** 依固定參數 `wander`（`enabled`、`areas` 九宮格軟偏好預設 `[6, 7, 8]`、`activity`、`speed`）。不遊走＝不閒逛，但招式照跑、跑完回停留點。
- **滑鼠：** 預設穿透，游標在 `hitbox`×「大小」內才接收，繪圖超出處仍穿透（Linux 整窗穿透）。
- **捏起來：** 拖曳中暫停遊走、跟游標、限制在畫面內、不穿透到放開；放開後從原處恢復遊走。包只收 `grab`，收不到原始滑鼠事件。
- **右鍵選單：** 固定三項：這個角色的編輯頁、管理 session、暫停／顯示（全部隱藏並停節拍）。由 `main/windows` 一處定義，包不能加項目。
- **通用事件：** `enter`／`leave`、`grab`、`proximity`、`state-broadcast`、`hit`，下一則 `frame` 送達。收件一律是所有有 actor 在場的包：同包不過濾，關於自己角色的也收到。內容只有 `actorId` 與事件本身的代碼，不帶別包的 `packId`、`characterId`、顯示名稱或 `sessionKey`。沒處理的包不反應、不報錯。
- **靠近與碰撞：** 邊緣觸發（`begin`／`end`），任一方離場時補 `end`。`near` 的範圍由角色包在 manifest 的角色 `near` 宣告（1～8 個框，照面向左來寫，乘「大小」、面向右時翻轉），只看 `actorId` 那隻的範圍，沒宣告就沒有 `near`。`touch` 是兩個 hitbox 重疊，兩個方向各一則。
- **狀態廣播：** 只在已在場的 actor 狀態改變時送 `actorId` 與 8 狀態碼之一（不經 `fallback`）；進場當下（含換角色）的狀態不送。要有隱私測試。
- **發射：** `from`（本地座標）必填，缺或錯就整則丟棄並記 `packId`；方向依 `target`→`angle`（0＝右、90＝下）→面向。直線、飛遍整個畫布、不受射方 `bounds` 裁切、不打中自己；每 actor 每秒次數有上限。物件無效或素材失敗改丟隨機通用物件，絕不什麼都不丟。命中送 `hit`（`actorId`、`byActorId`、`projectile` 為 `generic`／`custom`）。
- **包影響移動只有** `stage.hold`、`stage.face`、`stage.move`，只對己方 actor 有效（否則整則丟棄並記 `packId`）；`hold(false)`、`face` 在不遊走或被捏時無效(4.8:`hold` 會記住最後一次，放開或重新打開遊走後才照走;`face` 不補轉)。包拿不到座標、不能指定位置。

## Technical Decisions

- **世界歸 `overlay/world`：** 位置、遊走、碰撞、招式、飛行物件、節拍都歸它；事件也只由它發出，唯一例外是 `state-broadcast` 由 `pack-host` 依 StageView 發出。命中、碰撞、穿透只看 hitbox（`near` 是宣告者的範圍對上別人的 hitbox）；actor 依 y 排序、互不擋路。世界座標＝所選螢幕 DIP。
- **穿透狀態歸 overlay：** 只在進出角色時送帶遞增 `seq` 的請求，main 冪等並丟棄過時請求。
- **`frame.motion`：** `moving`、`facing`、`held`、`move`、`step`、`progress`、`returning`，與 world 位置一致；包依此選動畫格、不自行計時位移。
- **招式：** 段落只有 `hold` 與 `line`（`dx` 朝面向為正、`easing`），段數、速度、距離上限在安裝時驗證。`stateMoves` 在該狀態循環；`stage.move` 跑一次且優先，`null` 停止，新招式中斷舊的。遊走中跑完從新位置繼續；停留中結束或中斷時回停留點（`returning`）。水平會出界就翻轉該段起的方向並改面向，仍放不下就停在邊上；被捏立即中止，停留中的以放下處為新停留點。hitbox、名牌、`bounds`、發射起點都跟著 actor 走。
- **`projectiles`：** 接受素材 key 或 `{ asset, speed, range }`，超出上限安裝時拒絕，沒寫用舞台預設；飛行物件由 renderer 直接畫，射方包卸除後改通用外觀飛完。
- **API 1.1：** `motion`、`enter`／`leave` 以外的事件、招式、`projectiles` 物件寫法、`stage.move`、`from`／`angle` 都屬 1.1；舞台只送包宣告 minor 以內的內容。1.0 包照常運作：它收不到 1.1 事件，但它的角色照樣參與判定。
- **常數與測試：** 上限與預設只在 shared 常數定義一份；world 用 Vitest＋假時鐘逐 tick 核對；契約測試包加同包互動與一個招式做端到端。

## Cross-Story Dependencies

- 4.7 沿用 4.5、4.10、4.6 的事件，三者都要先完成。
- 4.11 排在 4.6 之後、4.7 之前；範圍已於 2026-12-17 定案（見 `epics.md` 與 `spec-4-11-targeted-interact.md`）。4.7 可沿用 4.11 的 `interact` 事件。
- 4.9 依賴 4.1、4.4，排在 4.4 之後即可，不必等 4.5～4.8、4.10。使用者 2026-12-17 拆成兩個：4.9 做 `moves`、`stage.move`、`motion` 的 `move`／`step`／`progress`；4.12 做 `stateMoves`、`motion.returning`、停住的角色回停留點（轉身走回、到了轉回原方向；循環時每圈回原位；循環中被捏起來，放下後先停一下再從頭循環）。上限：每秒 2000、一段最遠 1500。
- 示範角色包改用招式與 `stage.fire` 的改版，等 4.6、4.9、4.12 完成後另做。
