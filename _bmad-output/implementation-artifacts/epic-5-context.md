# Epic 5 Context: 調整角色與預覽

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

讓使用者在角色編輯頁調整每個角色：上半部是舞台定義的固定參數，下半部依角色包 manifest 宣告自動產生欄位，不必等包作者寫設定畫面。同時提供展示模式，讓使用者指定任何已安裝角色（含未加入池子的）與狀態在畫布上預覽，編輯頁可一鍵預覽並即時看到參數變化。調整值只存在舞台設定，重新匯入或更新包後仍保留。

## Stories

- Story 5.1: 角色編輯頁：固定參數
- Story 5.2: 依角色包宣告自動產生參數欄位
- Story 5.3: 展示模式與編輯頁預覽

## Requirements & Constraints

- **固定參數（舞台定義，不傳給包）：**
  - 大小：50%～200%、每格 10%、預設 100%（＝包原始大小，hitbox 等比縮放）。
  - 加入池子：bool、預設開。與角色包管理頁的勾選框是同一個值，兩邊同步。
  - 名牌與標記顯示：bool、預設開。
  - 遊走偏好：是否遊走（預設開）、九宮格偏好區域可多選（預設下排，軟偏好非限制）、活動量 low/medium/high、速度 slow/medium/fast（皆預設 medium）。
- **固定參數預設來源：** 舞台覆蓋值，其次 manifest 該角色的 `defaults`（只能給大小與遊走），最後舞台預設。每個欄位要顯示目前值的來源（我的設定／角色包建議／舞台預設），並可還原預設。
- **包參數型別：** `bool`、`int`、`number`（依 `min`／`max`／`step`）、`choice`、`asset`（只能從 manifest `assets` 已宣告的 key 挑，附縮圖）。有效值＝舞台覆蓋值，沒有就用包預設值；可還原預設。
- **覆蓋值保留規則：** 覆蓋值以角色為單位（key `<packId>/<characterId>`），不寫進角色包，匯出也不附帶。包更新後參數消失或宣告改變，覆蓋值仍留在設定檔；符合目前宣告才套用，否則用包預設值且不刪除。
- **展示模式：**
  - 可指定任何已安裝角色與 8 種狀態之一，指定只對 `demo` 來源的 session 有效，不存檔、不佔池子名額、不影響真 session 的分配。
  - 結束時假 session 結束、預覽角色離場，畫布回到原狀。
- **不變條件：** `src/` 不得出現角色或系列名稱；完全不連網；判別值用英文代碼。

## Technical Decisions

- **有效值只由 `main/settings` 計算**（讀 `main/packs` 的 manifest）。覆蓋值符合目前宣告（型別、範圍與 step、選項、可選 asset key）才採用，否則用 manifest 預設值。manifest 是預設值唯一來源，包程式不得另設預設。
- **寫入只走 `settings:patch`**（帶 `baseRev` 與欄位操作，沒有整份覆寫）。`baseRev` 過舊時以欄位合併、同欄位後到者勝，回傳新 `rev`。寫入時由 `main/settings` 依當下 manifest 驗證；面板的驗證只做提示。patch 立即反映到 StageView，落地以 `flushDebounceMs` 合併成一次 temp＋rename。
- **包收到完整有效值**（`spawn`、`params`），不是差異。同一角色每 tick 至多一則 `params`，於下一則 `frame` 前生效。固定參數不傳包：大小由 renderer 外層縮放與 world 的 hitbox 套用，名牌與標記開關由舞台套用。
- **展示模式走同一條管線：** `demo` 轉接器產生假 session，經同一個判斷器、池子與世界。角色由 `main/pool` 的 pin 機制指定（只接受 `demo` 來源）。編輯頁的預覽就是以 pin 住的 demo session 在畫布上演出，面板不載入沙盒、不建 WebGL。
- **既有示範模式（Epic 2）：** 2026-11-24 起已能從選單列指定任一已安裝角色與狀態，上次選的角色記在 `settings.json`，且與一般模式互斥（開啟時清場）。5.3 開工時先決定展示模式與示範模式要不要合併。
- **資料擁有者：** 設定歸 `main/settings`，分配與 pin 歸 `main/pool`，面板只訂閱 StageView、寫入只走擁有者的 invoke。panels 不得 import `src/main`。

## UX & Interaction Patterns

- 沒有獨立 UX 文件。編輯頁入口：角色包管理頁的角色清單、選單列；Epic 4 完成後，右鍵選單的「這個角色的編輯頁」開同一頁（目前顯示「即將推出」）。
- 編輯頁上下兩區：上半固定參數，下半包參數；每欄顯示值的來源與「還原預設」。頁內有「在畫面上預覽」。
- 拖動數值時預覽要即時反映。

## Cross-Story Dependencies

- 5.2 建在 5.1 的編輯頁與 `settings:patch` 流程上；5.3 的編輯頁預覽需要 5.1 的頁面，並讓 5.2 的參數修改即時反映在預覽上。
- 依賴 Epic 3 的池子、有效參數計算、沙盒與 `params` 訊息，以及 Epic 2 的 `demo` 轉接器與示範模式。
- 與 Epic 4 的關係：遊走偏好欄位由 Epic 4 的世界遊走邏輯消費；右鍵選單入口在 Epic 4 完成後才連到編輯頁。
