---
title: 'Story 5.1（上）：角色編輯頁與大小、加入池子、名牌'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'aa76f1a50a2f45eb2c0f099df633d8205f36eb9f'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 固定參數的有效值已由 `main/settings` 算好送到畫布（`renderer/scene.ts` 已依 `fixed.scale`、`fixed.badges` 畫），但 settings.json 只存得下「加入池子」，使用者沒有地方改大小和名牌，也看不出值從哪來。

**Approach:** `fixedOverrides` 與 `setFixed` 加上 `scale`、`badges`，並能還原；StageView 每個角色多帶各欄的來源；面板新增「角色編輯」頁，改好按「儲存」經 `settings:patch` 寫入。

**定案（2026-12-01 使用者選擇）：**
- 拆兩段：這段做編輯頁、入口，以及大小、加入池子、名牌與標記；遊走偏好四欄是下段（已記在 deferred-work）。
- 位置：左側導覽第 4 頁「角色編輯」（排在最後），頁頂下拉選角色。選單列跟著頁面清單自動多一個「角色編輯」。角色包頁每個角色列加「編輯…」，打開這頁並選好那個角色。沒指定角色時選第一個。
- 生效：按「儲存」才一次送出；另有「放棄修改」。「還原預設」也只改草稿，按儲存才生效。
- 未儲存的修改：換角色、換到別頁（導覽、選單列、任何網址改變）前，頁內先問「有未儲存的修改，要放棄嗎？」，可選放棄或留下。關掉面板直接丟掉、不問、不擋關閉。

## Boundaries & Constraints

**Always:**
- 寫入只走 `settings:patch` 的 `setFixed`，以 `<packId>/<characterId>` 為單位存在 settings.json；不寫進角色包、不傳給包。
- 有效值與來源只由 `main/settings` 算，規則沿用 `effectiveFixed`：我的設定 ?? 角色包 `defaults`（只有大小）?? 舞台預設，無效值略過。面板只讀 StageView。
- 共用檔只用新增的方式改：既有的 `{op:'setFixed', param:'inPool', value:boolean}`、`StageCharacter` 既有欄位、`panelPageFromHash` 對既有網址的結果都不變。
- 顯示字串只定義一處（RP-27）；判別值用英文代碼；控制項的無障礙名稱帶角色名（RP-24）。

**Never:**
- 不做遊走偏好（下段）、包參數欄位（5.2）、畫面預覽（5.3）、右鍵選單入口（4.3）。
- 不用 `beforeunload`，不擋面板關閉或 app 結束。
- 不改 settings.json 的 `schemaVersion`（只新增選填欄位）。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 改大小後儲存 | 選 120%，按儲存 | 一個 patch 送 `setFixed scale 1.2`；來源變「我的設定」；畫布上該角色變大 | 失敗：顯示錯誤，草稿保留 |
| 還原預設 | 來源為「我的設定」的欄位按還原，再按儲存 | 欄位先顯示預設值與它的來源；儲存送 `value: null` 移除覆蓋值 | 同上 |
| 放棄修改 | 有草稿時按放棄修改 | 草稿清空，回到 StageView 的值 | — |
| 加入池子同步 | 角色包頁改勾選 | 編輯頁（沒有草稿時）顯示同一個值；編輯頁儲存後角色包頁也跟著變 | — |
| 加入池子／名牌設回舞台預設 | 儲存的值等於 `FIXED_PARAM_DEFAULTS` | 從 `fixedOverrides` 移除（既有規則），來源「舞台預設」 | — |
| 大小設成任一合法值 | 即使等於角色包建議值 | 照存，來源「我的設定」 | 不在格點上的值被 schema 拒絕 |
| 有草稿時離開 | 換角色或網址改到別頁 | 先不切換，頁內問放棄或留下；留下就把網址改回這頁 | — |
| 角色不存在 | 網址指向已移除或不相容的角色 | 顯示「找不到這個角色」，下拉仍可選別的 | — |
| 沒有角色 | 沒安裝任何相容的包 | 顯示「還沒有可編輯的角色」 | — |
| 沒存到檔 | patch 回 `saved: false` | 顯示既有的 `NOT_SAVED_TEXT` | — |

</frozen-after-approval>

## Code Map

**Shared files touched（只新增，不改名不刪）：**
- `src/shared/settings.ts` -- `fixedOverrideSchema`（約 76 行）加選填 `scale`（`scaleSchema`）、`badges`。`setFixedOpSchema`（約 310 行）改成依 `param` 分支：`inPool`／`badges` 布林、`scale`；`value` 皆可為 `null`＝還原。更新「Only inPool so far」等過時註解（RP-25）。
- `src/shared/params.ts` -- 新增純函式 `fixedSources(characterDefaults, override)`，判定與 `effectiveFixed` 的 `firstValid` 一致，回傳 `{ scale, inPool, badges }`，各為 `'user' | 'pack' | 'stage'`。
- `src/shared/stage-view.ts` -- `stageCharacterSchema`（約 199 行）加 `fixedSources`，用 `.exactOptional()`，A 線既有 fixture 不必改；新增來源代碼常數與 schema。
- `src/shared/panels.ts` -- `PANEL_PAGE_IDS` 最後加 `'character'`（標籤「角色編輯」）；新增 `characterPageHash(key)`（`#/character/<packId>/<characterId>`）與 `panelTargetFromHash(hash)`（`{ page, character? }`）。
- `src/shared/packs.ts` -- 新增 `characterLabel(characterName, packName)`（`角色名（包名）`），`src/main/pool/demo-mode.ts:149` 改用它，面板下拉也用它。
- `src/main/settings/store.ts` -- `applyOp` 的 `setFixed`（約 198 行）：`null` 移除該欄；`inPool`／`badges` 等於預設也移除（既有）；`scale` 照存；角色項空了刪掉；換掉那段 TODO 註解。
- `src/main/settings/characters.ts` -- `charactersOf` 同時算 `fixedSources(character.defaults, override)`。
- 選單列不用改程式：`menu.ts` 的 `trayMenuTemplate` 依 `PANEL_PAGES` 列項目，`panel-window.ts` 的 `open(page)` 已能開新頁。依頁數寫死的測試（`test/shared/panels.test.ts`、`test/main/windows-tray.test.ts` 等）跟著更新。

**B 線檔案：**
- `src/panels/hash-page.ts` -- 改成追蹤 `panelTargetFromHash`（頁面＋角色）。
- `src/panels/character-edit.ts`（新）-- 照 `pack-list.ts` 的寫法，純函式與控制器：角色清單與選中的角色（沒指定時第一個，依包 id、manifest 順序）；各欄顯示值（草稿優先）、來源文字（我的設定／角色包建議／舞台預設；還原的草稿顯示還原後的來源）、還原可否按、是否有草稿；儲存時把草稿轉成一個 patch 的多個 `setFixed`；`createCharacterEditActions`（在途時停用、失敗用 `patchErrorText`、`saved:false` 用 `NOT_SAVED_TEXT`，旗標在 `finally` 復原，RP-05）；離開判斷（有草稿且目標不同→先問）。
- `src/panels/pack-list.ts` -- `PackListCharacter` 加 `editHash`。
- `src/panels/App.tsx` -- 新元件 `CharacterEdit` 只負責畫：下拉、大小（滑桿 50%～200%、每格 10%，顯示百分比）、加入池子、名牌與標記（勾選框）、每欄來源與還原、儲存／放棄修改、離開確認列。頁面切換改由「離開判斷」把關。角色列加「編輯…」連結。
- `src/panels/index.css` -- 編輯頁排版。
- `docs/pack-api-v1.md:288` -- 「`badges` 目前一律是開的…在那之前沒有地方可以關」改成使用者可在角色編輯頁關掉（RP-25）。
- 大小的值：store 照原值存，schema 有浮點容差，所以面板送出前先把滑桿值四捨五入到 `SCALE_GRID` 格點（避免 `1.2000000000000002` 寫進檔、草稿與 StageView 比對不上）。
- 第 1 層已完成（共用契約與 main/settings）：`SetFixedOp`、`fixedSources`、`FIXED_SOURCE_CODES`／`StageFixedSources`（`inPool`、`badges` 不會是 `pack`）、`characterPageHash`、`panelTargetFromHash`（格式對但沒安裝的角色回 `{page:'character', character}`；格式錯回 `undefined`）、`characterLabel`。面板直接用，不要重寫。

**重用：** `effectiveFixed`、`SCALE_GRID`、`FIXED_PARAM_DEFAULTS`、`patchErrorText`／`NOT_SAVED_TEXT`（display-options.ts）、pack-list 的 actions 寫法。
**不動：** overlay、`openCanvasMenu`（4.3）、`panel-window.ts`、settings `schemaVersion`。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/{settings,params,stage-view,panels,packs}.ts`、`src/main/pool/demo-mode.ts` -- 新增契約 -- 其他層都依它；測試補在 `test/shared/` 對應檔（新 op 解析、`fixedSources` 三種來源、hash 來回）
- [x] `src/main/settings/{store,characters}.ts` -- 存、還原、發佈來源 -- 測試補在 `test/main/settings-store.test.ts`、`settings-characters.test.ts`
- [x] `src/panels/{hash-page,character-edit,pack-list}.ts`、`App.tsx`、`index.css` -- 編輯頁與入口 -- 測試補在 `test/panels/`（來源與還原、草稿轉 patch、失敗與未存檔、離開判斷）
- [x] 依頁數寫死的既有測試、`CODEMAP.md`（`npm run codemap`）

**Acceptance Criteria:**
- Given 左側導覽或選單列的「角色編輯」，when 打開，then 顯示第一個角色的編輯頁，頁頂下拉可換角色，上半部有大小（50%～200%，每格 10%）、加入池子、名牌與標記。
- Given 角色包頁某角色列，when 按「編輯…」，then 打開角色編輯頁並選好那個角色。
- Given 每個欄位，then 顯示目前值的來源；來源為「我的設定」時可還原，還原與其他修改都要按儲存才生效。
- Given 改大小或名牌與標記並儲存，then 畫布上該角色立即套用，包不會收到固定參數（`stage-messages.ts` 規則不變）。
- Given 有草稿，when 換角色或換頁，then 先問放棄或留下；when 關掉面板，then 直接丟掉、不擋關閉。

## Implementation Notes

- 分兩層實作：第 1 層共用契約與 main/settings，第 2 層面板。
- 第 2 層多加一個只新增的共用欄位：`StageCharacter.scaleDefault`（`{ value, source: 'pack' | 'stage' }`，`.exactOptional()`），由 `src/shared/params.ts` 的 `scaleDefault()` 算、`characters.ts` 發佈。原因：I/O 矩陣「還原預設」要在儲存前顯示還原後的值與來源，大小的來源是「我的設定」時，面板拿不到角色包建議值。`inPool`、`badges` 的還原值一律是 `FIXED_PARAM_DEFAULTS`，不需要。
- `src/shared/stage-view.ts` 的 `fixedSources` 裡，`inPool`、`badges` 的 schema 不接受 `pack`。
- 草稿放在 `App` 這層（`panelNavigation` 判斷要不要先問），以 `CharacterFixedForm` 的 React key 綁角色。提問期間編輯頁控制項全部停用。
- 大小送出前吸附到 `SCALE_GRID`（`scaleFromPercent`）。從角色包建議值拖走再拖回，仍算修改，儲存後是「我的設定」。
- 不相容的包不顯示「編輯…」（`editHash` 為 null）。
- `pack-list.ts` 的 `compareIds` 改成 export 給編輯頁共用；新增 `test/helpers/manual-patch.ts`，只有新測試用，舊的三份 `manualPatch` 沒動。
- oxfmt 不處理 `.claude/worktrees/` 底下的檔案（上層 ignore），格式化要在暫存資料夾做再複製回來。
- 驗證：改到的 11 個測試檔 1162 個測試全過、`npm run typecheck` 無錯、`codemap:check` 最新。沒實機跑過面板。

- 審查後修正（第 1 輪，無回頭）：補面板 e2e `test/e2e/character-edit.spec.ts`（儲存、留下、放棄），其餘見 Review Triage Log。完整驗證：`vitest` 5893 過、`npm run lint`、`typecheck`、`codemap:check` 通過；e2e 只跑受影響的 `character-edit.spec.ts` 與 `crash.spec.ts`，7 個全過。
- sprint-status 的 5.1 維持 `in-progress`：這是上段，遊走偏好的下段做完才進 `review`。

## Spec Change Log

## Review Triage Log

第 1 輪（2026-12-01）。VG＝Verification Gap、E＝Edge Case Hunter、B＝Blind Hunter。

| ID | 判定 | 去向 | 依據 |
|---|---|---|---|
| VG1、B7 | medium | patch | 確認：`vitest` 只跑 node、沒有測試 import `App.tsx`，e2e 也沒碰面板；把 `App.tsx` 的 `page = navigation.shown.page` 改回 `urlTarget.page`，或拿掉 `if (applied)`，現有測試都不會紅。這是 AC「有草稿時先問」與儲存的主路徑（RP-14）。補一支面板 e2e。 |
| E1 | low | patch | `panelNavigation` 用 `view.characters` 判斷草稿角色在不在，`CharacterEdit` 用 `characterOptions`（還要 `packs.installed`）；兩者不一致時會停在原頁卻沒有提問。改成同一個判斷，一行。 |
| E2、B3 | low | reject | 儲存在途時去換頁或按放棄，需要在 IPC 來回的幾毫秒內點下；修法要把 saving 狀態搬到 App 層。 |
| E3 | low | patch | 儲存回來時只比角色 key 就清草稿，同一角色的新草稿會被清掉；改成比對送出時的草稿物件，直接修正。 |
| E4 | low | reject | 相容但 manifest 讀不到的包，`編輯…` 會開到「找不到這個角色」；只發生在安裝檔損壞時，畫面說的也是實話；修法要改 `packListView` 的參數。 |
| E5 | low | reject | store 不會寫出等於預設的 `inPool`／`badges`，只有手改 settings.json 才會出現；修法要在載入時加正規化。 |
| E6 | medium | defer | 確認：舊版（例如 A 線還沒合併 5.1 的 build）的 `fixedOverrideSchema` 是 strict，讀到含 `scale`／`badges` 的項會把整個 `fixedOverrides` 當壞欄位，退回預設並另存 `.broken-` 備份，`加入池子` 的設定也一起不見。根因是既有設定檔沒有向前相容；升 `schemaVersion` 也只會讓舊版把整個檔當壞檔。 |
| E7 | false | reject | 不相容包的角色不在 `characters` 裡，本來就不能編輯（I/O 矩陣「角色不存在」也這樣寫）；不顯示 `編輯…` 沒有讓任何可編輯的角色失去入口。 |
| B1 | low | patch | `withFixed` 的 switch 沒有 `never` 檢查，下段加 `wander` 時漏改不會編譯失敗、操作默默沒生效。 |
| B2 | low | reject | `#/character` 不帶角色時是「目前第一個」；在角色編輯頁再點導覽或選單列的「角色編輯」會跳回第一個角色（有草稿就先問）。不會丟資料；修法要加 `replaceState` 與導覽分支。 |
| B4 | low | reject | 草稿在 IPC 回覆時清掉；StageView 增量通常先到，只有 preload 重新同步時會短暫看到舊值，跟角色包頁、計時設定的既有寫法相同；修法要追蹤 rev。 |
| B5 | low | reject | `fixedSources`／`scaleDefault` 的退路只為測試 fixture 存在，main 一律送；修法要加 log 分支。 |
| B6 | low | patch | `params.test.ts` 的比對矩陣在布林值等於舞台預設時分不出來源錯誤（RP-16），註解也寫錯；改成直接比來源代碼並補 `badges` 無效值。 |
| B8 | low | patch | 提問出現時焦點沒移過去，其他控制項又全停用（RP-24）；給「留下」加 `autoFocus`。 |
| B9 | low | patch | `<output>` 隱含 `role="status"`，和滑桿的 `aria-valuetext` 重複播報；加 `aria-hidden`。 |
| B10 | low | patch | 找不到角色時，下拉的佔位選項和下方提示都寫「找不到這個角色」；佔位改成中性文字。 |
| B11 | low | defer | 舊的三份 `manualPatch` 是既有重複；其中 `pack-list.test.ts` A 線也在改，等兩線合併後再統一。 |
| B12 | low | patch | `docs/pack-api-v1.md` 沒說使用者存過的大小會一直算「我的設定」，包新版改 `defaults.scale` 不會套用，直到使用者還原；補一句。 |
| B13 | low | patch | `settings-store.test.ts` 的 `fixedOp` 用 `as SettingsOp` 強轉，`param` 與 `value` 的配對失去型別檢查；改成泛型簽名。 |
| B14 | low | patch | 大小在滑桿、`editDraft`、`setFixedOp` 吸附三次；草稿是唯一入口，拿掉 `setFixedOp` 那次。 |

## Design Notes

還原用 `value: null`，不用「等於預設就刪」：store 沒有 manifest，判斷不了大小的有效預設（角色包可能建議別的值）。所以使用者存過的值一律算「我的設定」，還原才回到建議或舞台預設。

```ts
{ op: 'setFixed', characterKey: 'sample-pack/unit-a', param: 'scale', value: 1.2 }
{ op: 'setFixed', characterKey: 'sample-pack/unit-a', param: 'badges', value: null } // 還原
```

離開判斷：頁面跟著網址走，所以導覽、選單列（main 載入新 hash）、下拉換角色都是網址改變。有草稿時先不換頁、記下目標並問；留下就把 `location.hash` 改回目前的編輯頁。

## Verification

**Commands:**
- `npx vitest run <改到的測試檔>` -- expected: 全過
- `npm run typecheck` -- expected: 無錯誤
- 使用者核准方向後才跑：`npx vitest run --reporter=dot`、`npm run lint`（e2e 不涵蓋面板，留給 CI）
