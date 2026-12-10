---
title: 'Story 4.3 右鍵角色選單'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: 'cb7b1dce78fc07048fa1fb5f4682c4e592f68f9c'
route: 'dispatch'
user_preview: approved
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 右鍵點角色目前只記一行 log、不跳選單(`openCanvasMenu` 留給 4.3)。FR7 要右鍵角色能打開它的編輯頁、找到它的 session,並能暫時讓所有角色隱藏、停節拍，再從右鍵或選單列恢復。

**Approach:** 在 `main/windows/menu.ts` 定義固定三項的畫布選單，由 main 依右鍵的 session 查出角色後彈出;「管理 session」用新的面板網址 `#/sessions/<sessionKey>` 打開並標出那一列;「暫停／顯示」是 StageView `power` 新增的選用欄位 `paused`,overlay 依它停節拍、不畫角色、不接滑鼠，系統匣選單同步顯示「暫停」或「顯示」。

## Boundaries & Constraints

**Always:** 選單只在 `menu.ts` 定義，包不能加項目。暫停只存在記憶體(「暫時」):重新啟動一律顯示。暫停期間不送 `frame`,包的心跳以世界 tick 計，不會被判失敗;偵測與池子分配照常，恢復時角色照當下狀態出現。暫停時畫布不攔滑鼠(沒有 hit area)。示範模式從關變開(系統匣，或 5.3 編輯頁的「在畫面上預覽」,兩者都走 `demoMode`)時，若在暫停中就自動恢復顯示。共用合約只新增：不改名、不刪、不改既有函式行為。

**Never:** 不隱藏或重建畫布視窗(暫停只在 overlay 不畫);不把暫停寫進 settings.json;不在畫布選單放示範模式或其他項目;不改 `character-edit.ts`(B 線範圍,`panelNavigation` 已把完整 target 傳下去);不做 4.4 拖曳。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 右鍵角色 | 右鍵 actor 的 sessionKey,actors 裡找得到 | 在畫布視窗彈出：這個角色的編輯頁、管理 session、分隔線、暫停 | N/A |
| 角色剛離場 | sessionKey 已不在 actors | 不彈選單 | 記一行 `windows`(只寫 source) |
| 選編輯頁 | 角色 `<packId>/<characterId>` | 面板開到 `#/character/<key>`(已開則切頁並帶到前景;有未存修改照 5.1 先問) | N/A |
| 選管理 session | sessionKey | 面板開到 `#/sessions/<encodeURIComponent(key)>`,那一列標亮並捲到看得到 | session 已不在清單:照常顯示、不標亮 |
| 選暫停 | 未暫停 | `power.paused=true`:節拍停、畫面清空、恢復穿透;系統匣該項變「顯示」 | N/A |
| 選顯示 | 系統匣，已暫停 | `paused=false`:節拍從停下處繼續、角色重新出現;該項變回「暫停」 | N/A |
| 暫停中開示範 | 已暫停，示範模式 off→on | `paused=false`,角色出現;示範模式之後的切換不影響暫停 | N/A |
| 壞網址 | `#/sessions/%E0` 或非法 key | 視同 `#/sessions`(不標亮) | decode 失敗不拋錯 |

</frozen-after-approval>

## Code Map

- `src/main/windows/menu.ts` -- 選單唯一定義處。`openCanvasMenu`(現只記 log、回 false)改為查 actor、建 `canvasMenuTemplate`、`Menu.popup({ window })`;`trayMenuTemplate`/`buildTrayMenu` 加選用參數 `paused = false`,在示範模式之後、分隔線之前插「暫停／顯示」。標籤常數比照 `QUIT_LABEL`;「管理 session」用 `PANEL_PAGES` 的 label。
- `src/main/windows/tray.ts` -- 比照 `showTrayDemo`:新增 `showTrayPause(paused)`;模組記住 `trayPaused`,`createTray`/`showTrayDemo` 重建時都帶上，示範模式重建不會把暫停標籤洗掉。
- `src/main/windows/panel-window.ts:168,191,235` -- 內部 `load`/`create` 改吃 target;新增 `openTarget(target)`,`open(page)` 行為不變(= `openTarget({ page })`)。URL 相同只帶到前景。
- `src/main/windows/stage-sources.ts` -- 已有 `update()`;`power.ts:54,59` 用 spread 更新，會保留 `paused`。
- `src/main/main.ts:274,481,609,631` -- `stageSources` 在 274;右鍵 handler 在 481,用 `stageView.snapshot().view.actors` 查角色;暫停 = `stageSources.update({ power: { ...get().power, paused } })` + log;訂 `stageSources.onChange` 的 `power` 呼叫 `showTrayPause`。tray actions 在 609;631 已有 `demoMode.onChange(showTrayDemo)`,在旁邊另訂一個記住上一次的 `on`,off→on 時解除暫停(5.3 編輯頁「在畫面上預覽」經 `demo-ipc.ts` 呼叫 `demoMode.pickCharacter`,同樣會 off→on)。363 行的 `createDemoMode` 區塊、460 行 `panelClosed` 裡的 `demoMode.setDraft(null)` 是 5.3 的，不碰;`createPanelWindows` 的呼叫也不改，只用 `panels.openTarget(...)`。
- `src/shared/stage-view.ts:146` -- `stagePowerSchema` 加 `paused: z.boolean().exactOptional()`(沒這欄＝沒暫停)。5.3 的 `demo` 區段不動。
- `src/shared/panels.ts` -- `PanelTarget` 加選用 `session?: SessionKey`;新增 `sessionPageHash(key)`、`panelTargetHash(target)`;`panelTargetFromHash` 多認 `#/sessions/<encoded>`(decode 失敗或 `sessionKeySchema` 不過 → `{ page: 'sessions' }`)。`hash-page.ts` 不用改。
- `src/overlay/world/world.ts:68` -- `isPaused` 多看 `power.paused === true`(world 與 `overlay/main.ts:302` 的 render loop 都靠它)。
- `src/overlay/renderer/scene.ts:434` -- `SceneInput`(208)加選用 `hidden?: boolean`,為 true 回 `EMPTY`;`overlay/main.ts:248` 的 `buildScene` 傳 `hidden: view.power.paused === true`(`view` 已是 391 行 `withDemoPreview` 之後的，`power` 不受影響)。areas 變空後 `pointer.ts` 既有規則會送 `over:false`。
- `src/panels/App.tsx:546,603,1818` -- `Sessions`(546)加 `selected?: SessionKey`(1818 行從 `navigation.shown.session` 傳入),該列(約 613 行的 `<tr`)加 class `is-selected`、在 selected 改變時 `scrollIntoView({ block: 'nearest' })`;`index.css:250`(`tr.is-held-back`)旁加樣式。
- 測試位置:`test/main/windows-tray.test.ts:288`(選單模板)、`test/main/windows-main.test.ts:727,751,767`(mock 了 panel-window、menu、tray,要補 `openTarget`、`showTrayPause` 等新 export;147 行記錄 `openCanvasMenu` 的參數)、`test/main/windows-panel-window.test.ts`、`test/shared/panels.test.ts`、`test/overlay/world.test.ts`、`test/overlay/scene.test.ts`。
- **Shared files touched(只新增):** B 線 5.3 已合進 main(cb7b1dc),本 spec 的行號以 cb7b1dc 為準，合回時沒有另一線在改。共用檔:`src/shared/stage-view.ts`(只動 `stagePowerSchema`)、`src/shared/panels.ts`、`src/main/main.ts`(274、481、609～633)、`src/overlay/main.ts`(`buildScene` 呼叫)、`src/panels/App.tsx`(`Sessions` 與 1818 行)。不碰 `ipc.ts`、`preload-api.ts`、`preload/panels.ts`、`character-edit.ts`、`hash-page.ts`、`shared/demo.ts`、`pool/demo-*.ts`。不改 settings.json 格式。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/stage-view.ts`、`src/shared/panels.ts` -- 加 `paused`、session target 與 hash 函式 -- 兩端共用合約。
- [x] `src/main/windows/menu.ts`、`tray.ts`、`panel-window.ts`、`src/main/main.ts` -- 畫布選單、系統匣暫停項、`openTarget`、接線 -- main 端選單與動作。
- [x] `src/overlay/world/world.ts`、`renderer/scene.ts`、`overlay/main.ts` -- 暫停時停 tick、不畫、不接滑鼠。
- [x] `src/panels/App.tsx`、`index.css` -- 管理 session 頁標亮並捲到選取列。
- [x] 測試 -- 選單模板與點擊動作、`showTrayPause` 重建、`openTarget` URL、hash 雙向、`isPaused`、`hidden` 回空場景;並修 `windows-main.test.ts` 的 mock。

**Acceptance Criteria:**
- Given 角色在畫布上，when 右鍵它，then 跳出三項選單，選單只來自 `menu.ts`。
- Given 選「這個角色的編輯頁」,then 面板顯示該角色的角色編輯頁。
- Given 選「管理 session」,then 面板顯示管理 session 頁，這個角色的 session 那一列被標出。
- Given 選「暫停」,then 所有角色消失、滑鼠點得到底下視窗、系統匣顯示「顯示」;選「顯示」後角色回到原處繼續動。

## Implementation Notes

- 分兩層實作:第 1 層 shared + main(menu/tray/panel-window/main.ts),第 2 層 overlay + panels。
- `main.ts`:「示範模式 off→on 解除暫停」的 `demoMode.onChange` 沒放在 631 行系統匣那段，而是在右鍵 handler 旁、ready 之前訂閱:系統匣建立失敗時仍會恢復顯示。系統匣「暫停／顯示」標籤的 `stageSources.onChange` 放在 tray step 裡。
- `setPaused(paused, why)` 在 main.ts:狀態相同不動作、記一行 `windows` log;解除時寫 `paused: false`(schema 允許)。
- `panelTargetFromHash('#/sessions/')` 由 undefined 改回 `{ page: 'sessions' }`(壞網址列)。面板原本就把未知 hash 落到主頁(sessions),畫面不變。
- `sessionRowClass` 放在 `src/panels/session-rows.ts`(可在 Node 下測),App.tsx 只負責 ref 與 `scrollIntoView`;選取列另加 `aria-current`。樣式用上下 accent 框線，不用底色(底色會讓 muted／推測文字對比低於 4.5)。
- 使用者暫停時 scene 為空，粒子系統照「actor 沒畫出」的既有規則立刻移除發射器，恢復後重新開始;`docs/pack-api-v1.md` 三處暫停說明已補上使用者暫停。
- `canvas-input.ts` 檔頭「main opens no menu yet」過時註解已更新。
- 審查後:`SceneInput` 不加 `hidden`,改由 `buildScene` 自己讀 `view.power.paused`(接線因此有測試覆蓋);選取列框線改 inset box-shadow(列高不變);power.ts、stage-sources.ts、hash-page.ts 檔頭註解更新(hash-page.ts 只改註解)。
- 未自動驗證:畫布透明視窗上 `Menu.popup` 的實際彈出與點擊、App.tsx 的 `selected` 接線與捲動(使用者 2026-12-09 預覽確認)。

## Spec Change Log

## Review Triage Log

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| VG | `overlay/main.ts` 傳 `hidden` 給 `buildScene` 沒有測試執行 | gap | 預先驗證：刪掉該行測試仍全綠 | patch:`buildScene` 自己讀 `view.power.paused`,拿掉 `hidden` |
| VG | App.tsx `selected` 接線(class、aria-current、捲動)沒有測試 | gap | 預先驗證 | 不修:AC3 主路徑已由使用者 2026-12-09 預覽確認;沒有 render 測試環境，補 e2e 不划算(toml 只修 AC 主路徑未驗證的 gap) |
| VG | `power.ts` 鎖屏／睡眠時保留 `paused` 沒有測試 | gap | 預先驗證 | 不修：不是 AC 主路徑;改在 power.ts 註解寫明這個不變量 |
| VG 其他 | 畫布選單的「顯示」實際點不到 | low | 暫停時沒有 hit area(凍結的 Always 明定),只有競態時才會出現;矩陣「選顯示」本來就從系統匣 | 拒絕 |
| VG 其他 | 同一 session 再選一次「管理 session」不會重新捲動 | low | URL 相同只帶到前景,effect 依賴沒變;要修得加 IPC 或改 hash | 拒絕 |
| BH | `showTrayPause` 重建失敗後卡在暫停 | low | `Menu.buildFromTemplate`/`setContextMenu` 失敗極少見，與 `showTrayDemo` 同樣「失敗留舊選單」設計;之後示範模式重建會帶正確標籤 | 拒絕 |
| BH | 畫布「顯示」點不到(同 VG 其他第 1 條) | low | 同上 | 拒絕 |
| BH | 除了系統匣文字，看不出目前在暫停 | low | 是新 UI 建議，凍結意圖沒有;系統匣顯示「顯示」、重開 app 一律恢復 | 拒絕 |
| BH | 被擱置又被標出的列，框線被 opacity 淡化 | low | 有角色的 session 不會是擱置列，只有開頁後才釋放才會出現;要修得重排樣式 | 拒絕 |
| BH | 含孤立 surrogate 的 session key 讓 `encodeURIComponent` 拋錯 | low | session id 是工具產生的 id,實務上不會出現;修要加防呆分支 | 拒絕 |
| BH | 再選一次不重新捲動(同 VG 其他第 2 條) | low | 同上 | 拒絕 |
| BH | `paused` 的回歸測試(power、schema)不足 | low | 現在沒有錯，是未來改 power.ts 的風險;測試政策只補 AC 主路徑 | 拒絕(power.ts 註解寫明) |
| BH | session 從網址到 `Sessions` 的路徑沒測 | false | `panelNavigation` 整個傳 `urlTarget`(character-edit.ts:1340,1362),session 會保留 | 拒絕 |
| BH | `panelTargetFromHash` 改了既有行為 | false | 是擴充可辨識的 fragment;唯一使用者 hash-page.ts:30 把 undefined 落到 sessions 頁，畫面不變 | 拒絕 |
| BH | power.ts、stage-sources.ts、hash-page.ts 檔頭註解過時 | low | 屬實，直接改註解 | patch |
| BH | 暫停中且示範模式已開，按「在畫面上預覽」看不到 | 依意圖 | 凍結矩陣明定「示範模式之後的切換不影響暫停」,只有 off→on 解除 | 拒絕(回報使用者) |
| BH | 標出列的 2px 框線讓後面的列下移 | low | border-collapse 下 2px 蓋過 1px,列變高 | patch:改 inset box-shadow |
| BH | 只換 session 時 log 寫「switched to sessions」 | false | 面板確實載入了 sessions 頁的新網址，訊息寫的是載入的頁 | 拒絕 |
| ECH | `showTrayPause` 失敗後卡住(同 BH 第 1 條) | low | 同上 | 拒絕 |
| ECH | 暫停清空場景會關掉包的 bitmap,顯示後空白 | low | 包每則 `draw` 都要帶新圖(pack-api-v1.md:485),恢復後下一個 tick 就有新圖，最多空白一格 | 拒絕 |
| ECH | 暫停會清掉 missing 記錄，顯示後重記一行 | low | 只在有缺角色的包時發生，多一行 log | 拒絕 |
| ECH | 沒有系統匣時，從畫布選單暫停就恢復不了 | low | macOS／Windows 上系統匣建立失敗極少見;按「在畫面上預覽」或重開 app 可恢復 | 拒絕 |
| ECH | 再選一次不重新捲動(同 VG 其他第 2 條) | low | 同上 | 拒絕 |
| ECH | 右鍵選單的「顯示」分支到不了(同 VG 其他第 1 條) | low | 同上 | 拒絕 |

## Verification

**Commands:**
- `npx vitest run test/main/windows-tray.test.ts test/main/windows-main.test.ts test/main/windows-panel-window.test.ts test/shared/panels.test.ts test/overlay/world.test.ts test/overlay/scene.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤
