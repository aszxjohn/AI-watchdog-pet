---
title: 'Story 5.3：展示模式與編輯頁預覽'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: 'dbaa65ee43433f1b13f544893a5bfb5e3b07557a'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色編輯頁調了參數，要先儲存，再到桌面上找那隻角色(而且它不一定在台上)才看得到效果。5.3 原本要另做的「展示模式」(從選單列指定任一角色與 8 種狀態)，示範模式從 2026-11-24 起已經做得到。

**Approach:** 展示模式併進示範模式，選單不加新入口。角色編輯頁加「在畫面上預覽」，用示範模式演出這個角色，並把頁面上還沒儲存的草稿即時套到預覽角色上。

**Decisions（2026-12-08 使用者選定）：**
- **合併：** 展示模式就是現有的示範模式，名稱維持「示範模式」。原有行為全部照舊：清場、記住上次的角色(`demoCharacter`)、8 種狀態、關閉後真 session 帶原角色回來。AC 的「不存檔」在這裡的意思是：預覽不寫任何設定，示範模式本來就會記的上次角色除外。
- **拖動就即時反映：** 拖滑桿、切開關時，預覽角色馬上跟著變。草稿值只套在預覽角色身上，只放在記憶體；按「儲存」才寫入。按「放棄修改」、換角色、離開頁面或關閉面板時，預覽回到已存的值。

**Decisions（Claude 決定，使用者可在核准時改）：**
- 頁面控制項：一律顯示「在畫面上預覽」。正在預覽這個角色時，旁邊顯示「預覽中」、狀態下拉選單(8 種狀態，切換示範狀態)和「結束預覽」(效果同選單的「關閉」)。示範模式正在演別的角色時，按「在畫面上預覽」會改演這一隻。
- 從編輯頁預覽也算選了角色，一樣會記成上次的示範角色。

## Boundaries & Constraints

**Always:**
- `src/main/pool/demo-mode.ts` 仍是唯一呼叫 `detection.setDemo`、`assigner.setDemo` 的地方，新的 IPC 只呼叫它的方法。
- 預覽值就是「現在按儲存會得到的有效值」：把草稿 ops 套在目前 settings 覆蓋值的副本上，再用 `effectiveFixed`／`effectiveParams` 算。不合目前宣告的參數用包預設值，跟儲存一樣。
- StageView 只有一份(AD-20)。`characters` 永遠是已存的值；預覽值放在新的 `demo` section。overlay 在進入點用 `withDemoPreview` 換掉預覽角色的 `fixed`／`params`，面板讀到的 `characters` 不受影響。
- 共用契約只新增不改名。StageView 的 `demo` 用 `.exactOptional()`，缺少時當作關閉，既有的 40 個 StageView fixture 和 A 線都不用改。
- 草稿不寫 settings.json，也不寫 assignments.json。

**Never:**
- 不加選單項目，不改 `src/main/windows/menu.ts`、`tray.ts`(A 線 4.3 要改)。
- 除了 `src/overlay/main.ts` 的那一行，不改其他 overlay 檔。
- 不新增 settings 欄位，不升 schemaVersion。面板不 import `src/main`。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 開始預覽 | 編輯頁(角色 K)按「在畫面上預覽」，示範模式關著 | 清場，K 以休息中上台；StageView `demo` = on、character K；頁面顯示預覽中、狀態下拉、結束預覽 | — |
| 即時反映 | 預覽 K 時把大小拖到 120%、改一個包參數 | `demo.preview` 帶新值，畫布上的 K 立刻變；`characters[K]` 與 settings.json 不變 | — |
| 儲存 | 預覽中按儲存且成功 | 寫入；草稿清空，預覽維持新值(這時 `characters[K]` 已帶新值) | 儲存失敗：草稿與預覽都保留 |
| 回到已存值 | 按放棄修改／換角色／離開頁面／關閉面板 | `demo.preview` 變 null，預覽回到已存的值 | — |
| 草稿不屬於演出角色 | 草稿是 K 的，示範模式在演 J | `demo.preview` 為 null | — |
| 草稿值不合宣告 | 草稿某參數不合目前宣告 | 該參數用包預設值 | — |
| 切狀態 | 預覽中在下拉選「工作中」 | 示範 session 切到工作中，下拉顯示工作中 | — |
| 結束 | 按結束預覽，或選單「關閉」 | 假 session 結束、角色離場、真 session 帶原角色回來；草稿清掉；頁面回到只有「在畫面上預覽」 | — |

</frozen-after-approval>

## Code Map

**現有示範模式(沿用，不改行為)：** `createDemoMode`(`src/main/pool/demo-mode.ts`)提供 `pickCharacter(key)`(從休息中開始，會清場並記住角色)、`pickState`、`stop`、`view`／`onChange`、`watch`。`src/main/main.ts` 約 L366-383 建立，約 L592-609 接到系統匣。清場由 `assigner.setDemo` 處理，只動記憶體。

**Shared files touched（只新增；A 線 4.3 已在 2026-12-08 同意）：** A 線只在 `stage-view.ts` 的 `stagePowerSchema` 加選填 `paused`、在 `overlay/main.ts` 約 L246 的 `buildScene` 呼叫加 `hidden`，`main.ts` 改 L268、L458、L586-610(並新增一個 `demoMode.onChange`，在示範模式開啟時自動解除暫停)，`App.tsx` 只改 `Sessions`。`menu.ts`、`tray.ts`、`panel-window.ts`、`shared/panels.ts` 歸 A 線。誰先完成誰先合回 main；後合的那線先 merge main 再解衝突；用主目錄前要先說一聲。
- `src/shared/stage-view.ts` -- 新增 `stageDemoSchema`：`{ on, state: stateCode|null, character: characterKey|null, preview: { characterKey, fixed: stageFixedParamsSchema, params: paramValuesSchema } | null }`。`stageViewSchema` 與 `stageViewSectionsSchema` 在 `actors` 後加 `demo: stageDemoSchema.exactOptional()`。新增 `StageViewDemoSections`。
- `src/shared/demo.ts`(新檔) -- `demoDraftSchema`：`{ characterKey, ops: (setFixedOp|setParamOp)[] }`，最多 `SETTINGS_PATCH_MAX_OPS` 個，refine 每個 op 的 characterKey 都等於外層的。`withDemoPreview(view)`：有 preview 而且 `characters` 有那個 key，就回傳換掉該角色 `fixed`／`params` 的新 view；否則回傳原物件。
- `src/shared/ipc.ts` -- 在 `poolSetLockOn` 之後插一整塊：`demo:pick-character`(characterKey)、`demo:pick-state`(stateCode)、`demo:stop`(無參數，同 `appGetVersion` 寫法)、`demo:set-draft`(`demoDraftSchema.nullable()`)，output 都是 `z.null()`。
- `src/shared/preload-api.ts`、`src/preload/panels.ts` -- `PanelsApi` 加 `demo: { pickCharacter, pickState, stop, setDraft }`，寫法照 `pool`。
- `src/main/settings/store.ts` -- 匯出純函式，把 ops 套到 values 副本(重用 `applyOp`)，store 本身的行為不變。
- `src/main/settings/characters.ts` -- `CharactersSource` 加 `previewOf(characterKey, ops)`：目前 settings 值套上 ops 後，算出該角色的 `{ fixed, params }`；角色不在就回 null。
- `src/main/pool/demo-mode.ts` -- 加 `setDraft(draft|null)`，只放記憶體。`DemoModeOptions` 加選填 `preview?: (key, ops) => {fixed, params} | null`。提供 StageView `demo` section 的 get 與 onChange：`preview` 只在 on、而且 `draft.characterKey === inUse` 時才算。關閉時清掉草稿；settings、packs 變動時重算，只有值不同才通知。現有的選單 view 與測試不受影響。
- `src/main/pool/demo-ipc.ts`(新檔) -- `registerDemoHandlers(demoMode)`，renderers 為 `['panels']`。
- `src/main/stage-view/stage-view.ts` -- `StageViewSources` 加選填的 `demo`：有就組進 view，並轉發它的 onChange。
- `src/main/main.ts` -- `createDemoMode` 移到 `createStageView` 之前(`batch` 的 closure 晚點才會用到 `stageView`)，傳入 `preview: characters.previewOf`；`createStageView` 傳 `demo`；`demoMode.watch()` 留在原位；呼叫 `registerDemoHandlers`；`createPanelWindows` 的 `dock.panelClosed` 包一層，加上 `demoMode.setDraft(null)`。
- `src/overlay/main.ts`(A 線範圍，只改一行) -- 約 L390，`view = snapshot.view` 改成 `view = withDemoPreview(snapshot.view)`，加一行 import。

**B 線檔案：**
- `src/panels/character-edit.ts` -- 從 StageView `demo` 算出預覽控制項的 view(`idle` 或 `previewing`，含目前狀態)，新增中文字串。新增預覽動作：按下預覽先 `pickCharacter`，有草稿再送 `setDraft`。預覽這個角色時，`patch` 的 ops 一變就送 `setDraft`，同時只送一個，送的永遠是最新的；沒有改動時送 null。儲存成功、放棄修改、換角色、離開頁面時送 null。
- `src/panels/App.tsx`、`index.css` -- `CharacterEditForm` 上方加預覽列：按鈕、預覽中、狀態下拉(`STATE_DISPLAY_NAMES`)、結束預覽。
- `README.md`／`docs/pack-api-v1.md` -- 提到示範模式的地方補一句：編輯頁可以直接預覽，草稿會即時套用。
- 測試：`test/shared/demo.test.ts`(新)、`test/main/pool-demo-mode.test.ts`、`test/main/settings-characters.test.ts`、`test/main/stage-view.test.ts`、`test/panels/character-edit.test.ts`，各補 I/O 矩陣的主路徑。`test/e2e/character-edit.spec.ts` 補一個測試：按預覽 → `demo.on`；拖大小 → `demo.preview.fixed.scale` 變了，但 `characters[K]` 沒變；結束預覽 → `demo.on` false。

**沿用：** `effectiveFixed`／`effectiveParams`(`src/shared/params.ts`)、`setFixedOpSchema`／`setParamOpSchema`、`registerIpcHandler`、`characterEditView` 的 `patch`、5.1／5.2 的草稿與 `createCharacterEditActions`、`test/helpers/manual-patch.ts`。

## Tasks & Acceptance

**Execution:**
- [x] 第 1 層：`src/shared/{stage-view,demo,ipc,preload-api}.ts`、`src/preload/panels.ts`、`src/main/settings/{store,characters}.ts`、`src/main/pool/{demo-mode,demo-ipc}.ts`、`src/main/stage-view/stage-view.ts`、`src/main/main.ts`、`src/overlay/main.ts` -- 契約、預覽值、section、IPC、接線 -- 測試補在 `test/shared/demo.test.ts` 與 `test/main/` 的對應檔
- [x] 第 2 層：`src/panels/character-edit.ts`、`App.tsx`、`index.css`、文件、`test/panels/character-edit.test.ts`、`test/e2e/character-edit.spec.ts`、`npm run codemap` -- 預覽列與草稿同步

**Acceptance Criteria:**
- Given 選單列的示範模式，when 選任一已安裝角色(含不在池子裡的)與 8 種狀態之一，then 行為跟現在一樣(由合併決定，不改)。
- Given 角色編輯頁，when 按「在畫面上預覽」並拖動參數，then 畫布上的預覽角色立刻反映草稿，按儲存前 settings.json 不變。
- Given 預覽中，when 結束預覽，then 假 session 結束、預覽角色離場，畫布回到原本狀態。

## Implementation Notes

- 一層一個開發代理，依序做：第 1 層(契約與 main)、第 2 層(面板、e2e、文件、codemap)。
- 第 2 層（2026-12-08）：草稿同步放在 `App`、不分頁面——`characterPreviewSync` 算出 main 該持有的草稿（只在示範模式演這頁角色且有改動時非 null，view 直接帶已型別化的 `previewDraft`，不用型別守衛），`createPreviewDraftSender` 每次 render 後比對文字、一次一個、送最新，另外在 StageView `demo.preview` 有無跟草稿對不上時補送一次（示範模式關了又開而中間 render 沒看到）；按「在畫面上預覽」只送 `pickCharacter`，草稿等 StageView 演到這隻才送；「結束預覽」只丟 main 的草稿，頁面的未儲存修改保留；README 沒提示範模式，只在 `docs/pack-api-v1.md` 的兩段編輯頁說明各補一句。

### 第 1 層交給第 2 層的介面（2026-12-08）

**StageView `demo` section**（`src/shared/stage-view.ts`：`stageDemoSchema`、型別 `StageDemo`、`StageDemoPreview`、`StageViewDemoSections`）

```ts
view.demo?: {
  on: boolean;
  state: StateCode | null;          // 關閉時 null；開著時一定有值
  character: CharacterKey | null;   // 關閉時 null(不同於選單：不會帶「上次的角色」)；開著但沒安裝任何角色時也是 null
  preview: { characterKey: CharacterKey; fixed: StageFixedParams; params: ParamValues } | null;
}
```

- 缺少 `demo` 視同關閉。schema refine：關閉時 state／character／preview 都是 null；`preview.characterKey` 一定等於 `character`。
- 「正在預覽這個角色 K」＝ `view.demo?.on === true && view.demo.character === K`。
- `preview` 只在示範模式開著、而且草稿的 `characterKey` 等於演出角色時才有值，內容是「草稿 ops 套在目前 settings 上、再算有效值」(`characters.previewOf`)；不合宣告的參數用包預設值。`characters[K]` 永遠是已存的值。
- 送出時機：選角色(`pickCharacter`)時，`sessions`／`actors`／`settings`(記住角色)／`demo` 在同一個 delta；`pickState`、關閉也是同一批。`setDraft` 只會產生一個只含 `demo` 的 delta，值沒變就不送。

**`window.awp.demo`**（`PanelsApi['demo']`，`src/shared/preload-api.ts`、`src/preload/panels.ts`），每個都回 `Promise<IpcResult<null>>`，結果只看 StageView：

| 方法 | 通道 | 行為 |
|---|---|---|
| `pickCharacter(characterKey: CharacterKey)` | `demo:pick-character` | 跟選單一樣：關著就清場開啟，從休息中開始，記成上次角色(settings rev +1)。已在演同一隻時會重載(新 actorId)，草稿保留。 |
| `pickState(state: StateCode)` | `demo:pick-state` | 開著時切狀態；**關著時什麼都不做**(不同於選單，不會開啟、也不會跳選角色選單)。 |
| `stop()` | `demo:stop` | 同選單「關閉」；關著時什麼都不做。 |
| `setDraft(draft: DemoDraft \| null)` | `demo:set-draft` | 整份取代上一份草稿，只放記憶體。不論開關、不論是不是演出角色都收下；不符合時 `preview` 為 null。 |

**草稿格式**（`src/shared/demo.ts`：`demoDraftSchema`、`DemoDraft`、`DemoDraftOp`）

```ts
DemoDraft = { characterKey: CharacterKey; ops: DemoDraftOp[] }   // DemoDraftOp = SetFixedOp | SetParamOp
```

- `ops` 1～`SETTINGS_PATCH_MAX_OPS`(64) 個，每個 op 的 `characterKey` 都必須等於外層的；沒有改動就送 `null`，**不要送空陣列**(會被拒)。
- 就是 `characterEditView(...).patch.ops` 那些 op。注意 `patch` 的型別是 `SettingsPatch`(ops 是 `SettingsOp[]`)，雖然實際只會有 `setFixed`／`setParam`(character-edit.ts 約 L1114)，送 `setDraft` 前要用型別守衛篩成 `DemoDraftOp[]`，或讓 view 另外帶出已型別化的 ops。

**錯誤回覆**

- 參數不合 schema(角色 key 格式錯、未知狀態、空 ops、op 屬於別的角色、`scale` 不在格點上…)：`{ ok: false, error: { code: 'invalid-input' } }`，什麼都不變。
- overlay 呼叫：`sender-rejected`(renderers 只有 `['panels']`)。
- 角色沒安裝、關著時 `pickState`、關著時 `stop`：`{ ok: true, data: null }`，什麼都不變(沒安裝會記一行 warn)。
- `previewOf` 例外：記一行 error，`preview` 為 null，示範模式照常。

**生命週期（第 2 層要配合的地方）**

- 關閉示範模式(頁面「結束預覽」、選單「關閉」、角色被移除)時，main 會丟掉草稿。之後如果示範模式又演回 K(例如從選單選 K)，頁面要再送一次草稿：建議「進入預覽中狀態、而且有改動」時就送 `setDraft`，不要只在 ops 改變時送。
- 關閉面板時 main 會自己 `setDraft(null)`(`main.ts` 包住 `dock.panelClosed`)。
- 儲存成功後送 `setDraft(null)`：這時 `characters[K]` 已是新值，預覽值不變、畫面不閃。

**其他**

- 第 1 層另外改了 spec 沒列的兩個測試檔：`test/main/windows-main.test.ts`(啟動順序：`createDemoMode` 移到 `createStageView` 前，多了 `registerDemoHandlers`；面板關閉先丟草稿再通知 Dock)、`test/preload/panels.test.ts`(`window.awp` 多了 `demo`；snapshot 多了 `demo` 關閉值；IPC 來回與錯誤回覆)。
- 面板測試裡手寫的 `PanelsApi` 替身如果用到 `demo`，要自己補。`CODEMAP.md` 尚未重生(新檔 `src/shared/demo.ts`、`src/main/pool/demo-ipc.ts`)，留給第 2 層的 `npm run codemap`。

**風險／未覆蓋**

- `src/overlay/main.ts` 的 `withDemoPreview` 那一行沒有單元測試跑得到(RP-14)；overlay 的 `document.body.dataset` 只露出 rev 與世界大小，e2e 也讀不到畫出來的大小。`withDemoPreview` 本身有測試(`test/shared/demo.test.ts`)。審查 #1 之後 e2e 改讀 overlay 的 `drawnBadges`，那一行已有 e2e 蓋到(大小仍讀不到)。

- 2026-12-08 第一次完整 e2e：預覽測試失敗，畫布上一直是 0 個角色。原因在測試不在產品：`character-edit.spec.ts` 的測試包 entry 原本是 `HEALTHY_FRAME`(每格都回空的繪圖)，畫布本來就不會畫角色；改用合約測試包自己的 entry(`contractPackFiles().get('entry.js')`)後該檔 6/6 通過。同一輪另外兩個失敗(`crash.spec.ts` 重新匯入、`stability.spec.ts` macOS 隱藏)單獨重跑 7/7 通過。

- 2026-12-08 使用者預覽關卡回「你都先繼續做吧」，沒有逐項確認檢查清單，視為「方向對，先進審查」(`user_preview: approved`)；之後有意見再回頭改。

## Spec Change Log

## Review Triage Log

第 1 輪(review_loop_iteration 0)。VG = 驗證缺口，BH = 盲審，ECH = 邊界情況。

| # | 來源 | 發現 | 判定 | 依據 | 去向 |
|---|------|------|------|------|------|
| 1 | VG1、BH8 | overlay 的 `withDemoPreview` 那行沒有測試跑到，AC2「畫布立刻反映草稿」壞了 CI 照樣綠 | medium | e2e 只讀 StageView；把那行改回也全過。`drawnBadges` 可從 overlay 讀 | patch(與 #4 合併改 e2e) |
| 2 | VG2 | 預覽列狀態下拉的 `onChange` 接線沒測試 | medium | 沒有測試 render `App.tsx` 的下拉選單 | 依 toml 測試規則：不是驗收條件主路徑，不補 |
| 3 | VG3、BH7 | `DEMO_RENDERERS=['panels']` 沒測試釘住 | medium | 沒有 `demo-ipc` 測試 | 依 toml 測試規則：不是驗收條件主路徑，不補 |
| 4 | BH9 | e2e 沒測回到已存值，結束時留下未儲存草稿 | low | 預覽測試是檔尾最後一個，草稿留在頁面上 | patch(與 #1 合併：按放棄修改並斷言回到已存值) |
| 5 | BH1 | 5.3 的 `describe('I/O matrix')` 插在 `withSheetOption` 的 JSDoc 與函式之間 | low | settings-characters.test.ts L1106 註解、L1111 describe、L1186 函式。同名 describe 是 repo 慣例，那部分不成立 | patch |
| 6 | BH2、ECH3 | 註解與測試標題說不合宣告的值「跟儲存一樣」用預設值，實際儲存會整批被拒 | low | 面板 `character-edit.ts` L693 本來就不送不合目前宣告的參數草稿，使用者碰不到；但文字說錯 | patch(只改文字) |
| 7 | BH13 | `withDemoPreview` 只換 `fixed`／`params`，sources 仍是已存值，註解沒寫 | low | overlay 目前不讀 sources | patch(補一句註解) |
| 8 | BH15 | 文件漏了「關閉面板」也會回到已存值，也沒提醒包作者 params 會連續變化 | low | `main.ts` 的 `panelClosed` 會清草稿 | patch |
| 9 | BH16 | 測試標題「a failed save keeps the draft」沒有真的跑失敗的儲存 | low | L1752 只用同一份草稿再 follow 一次 | patch(改標題) |
| 10 | BH3 | 有草稿時開始預覽，會先閃一下已存的值 | low | `spawn` 帶已存值，下一個 render 才送草稿，相差一次 IPC 來回，角色剛上台本來就有載入時間 | reject：很難察覺，修法要改草稿送出模型 |
| 11 | BH4、ECH2 | 草稿超過 64 個 op 會被拒，畫面不顯示錯誤 | low | 要改了 58 個以上包參數才會發生；儲存在 5.2 就有同樣上限 | reject：機率極低，修法要加檢查 |
| 12 | ECH4、BH4 | 送草稿失敗後只在 stale 剛出現時補送一次 | low | 只有 IPC 失敗才會發生，`set-draft` 只有格式錯誤或逾時會失敗 | reject：機率低，修法要加狀態 |
| 13 | BH5 | 預覽列的錯誤訊息要等下次按才清掉 | low | 要預覽請求先失敗才會發生 | reject：機率低，修法要加 effect |
| 14 | BH6 | 預覽中再按「在畫面上預覽」會重新從休息中開始 | false | 這是示範模式原有的語意(同一隻角色再選一次就重載)，spec 也決定按鈕一律顯示 | reject |
| 15 | BH10 | App 每次 render 算兩次整頁 view | low | 純函式，代價很小，使用者感覺不到 | reject |
| 16 | BH11 | `previewOf` 與 `charactersOf` 各寫一次 effective 計算，`characterAt` 用線性掃描 | low | 兩處都呼叫 `shared/params` 的同一組純函式，規則只有一份；manifest 很小 | reject |
| 17 | BH12 | sprint-status 是 in-progress，spec 是 in-review | false | step-05 會同步成 `review` | reject |
| 18 | BH14 | `main.ts` 的 `batch` closure 引用之後才宣告的 `stageView`(TDZ) | low | 建立時不會呼叫 batch；將來誤用時，啟動或 e2e 會立刻出錯 | reject |
| 19 | ECH1 | 系統匣剛切換角色時，面板的切狀態或結束會作用在另一隻角色 | low | 要在同一次 render 內同時操作系統匣和面板 | reject：機率極低，修法要改 IPC 參數 |

## Design Notes

為什麼不把草稿直接算進 `characters`：面板拿 `characters` 當「已存的值」，用來判斷哪些欄位改過、要送哪些 op。混進草稿後，`patch` 會變成空的，儲存就什麼都送不出去。所以預覽值另外放在 `demo.preview`，只有 overlay 在進入點把它換進去。示範模式開著時舞台已經清場，換掉某個角色的值只會影響預覽角色。

```ts
demo: { on: true, state: 'idle', character: 'sample-pack/unit-a',
        preview: { characterKey: 'sample-pack/unit-a', fixed: {...scale: 1.2}, params: { bob: 4 } } }
```

## Verification

**Commands:**
- `npm run typecheck` -- 通過
- `npx vitest run test/shared/demo.test.ts test/main/pool-demo-mode.test.ts test/main/settings-characters.test.ts test/main/stage-view.test.ts test/panels/character-edit.test.ts` -- 通過
- `npx vitest run`(完整) -- 6121 通過、2 略過
- `npm run lint`、`npm run codemap:check` -- 通過
- `npx playwright test`(完整 e2e，2026-12-08 修正測試包 entry 後重跑) -- 46/46 通過
