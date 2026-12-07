---
title: 'Story 5.2：依角色包宣告自動產生參數欄位'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: '1ba2d15825467340e3b5f875c8c97906fcab7a19'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色包在 manifest 宣告的參數（`bool`／`int`／`number`／`choice`／`asset`）目前一律用包預設值：settings.json 沒地方存使用者的值，編輯頁也沒有欄位。

**Approach:** settings.json 新增 `paramOverrides`（以角色為單位）與 `setParam` op，main 依當下 manifest 驗證後才寫入；StageView 每個角色多帶參數宣告、各參數來源與 asset 縮圖；編輯頁下半部「角色包參數」依型別自動產生欄位，跟上半部共用草稿、儲存、還原預設、離開前先問。

**定案（沿用 5.1 使用者的選擇）：** 按「儲存」才生效（上下兩區一次送出）；「還原預設」只改草稿；有草稿時換角色或換頁先問；關面板直接丟掉。

**定案（2026-12-02 使用者選擇）：** `int`／`number` 用滑桿＋右邊顯示目前值，跟「大小」一樣（依宣告的 min／max／step；`number` 沒宣告 step 時滑桿連續）。

## Boundaries & Constraints

**Always:**
- 有效值只由 `main/settings` 算：`effectiveParams(decls, paramOverrides[key])`。覆蓋值符合目前宣告才套用，否則用包預設值，覆蓋值留在檔裡不刪。
- 寫入只走 `settings:patch`；`setParam` 的非 null 值要在 main 依當下 manifest 驗證（角色存在且相容、key 有宣告、`isValidParamValue`），任一不過整個 patch 拒絕、什麼都不改。`null`（還原）不驗證。面板的檢查只做提示。
- 包收到完整有效值的 `params`：沿用 overlay `stage-messages.ts` 既有邏輯（每 tick 每角色至多一則、在 `frame` 前），overlay 不改。
- 共用檔只新增（不改名不刪）；顯示字串只定義一處；判別值用英文代碼；控制項無障礙名稱帶角色名與欄位名。

**Never:**
- 不改 pack-api 契約與 API 版本、不改 settings `schemaVersion`、不改 overlay。
- 不做預覽（5.3）、不提示「舊設定不符合目前宣告」（來源照實顯示角色包建議即可）。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 改包參數後儲存 | contract pack `probe-one`：關「發光」、上下擺動改 4、外觀選 `probe-one-dots`，按儲存 | 一個 patch 送三個 `setParam`；三欄來源變「我的設定」；StageView 該角色 `params` 是新值 | 失敗：顯示錯誤，草稿保留 |
| 與固定參數一起存 | 同時改大小與一個包參數 | 一個 patch 同時含 `setFixed` 與 `setParam` | 同上 |
| 還原 | 來源「我的設定」的參數按還原再儲存 | 先顯示宣告的 `default`、來源「角色包建議」；儲存送 `value: null`，該 key 從 `paramOverrides` 移除，角色項空了整項刪 | — |
| 跟已存值相同 | 草稿改回目前顯示的值 | 不算修改（同遊走欄位規則） | — |
| main 驗證 | patch 帶未宣告的 key、型別錯、超出範圍或不在 step 上、不是選項 | 整個 patch 拒絕，值不變 | 面板顯示既有的儲存失敗文字 |
| 包更新後宣告改變 | 覆蓋值不在新範圍、或 key 已不存在 | 用包預設值、來源「角色包建議」、不能還原；覆蓋值仍在 settings.json | — |
| 沒有參數 | 角色 `params` 為空陣列 | 下半部顯示「這個角色沒有可調整的參數」 | — |
| 縮圖讀不到 | spritesheet JSON 讀不到或不合格 | 該選項只顯示 key 文字，不擋其他欄位 | 記一行 log |

</frozen-after-approval>

## Code Map

**Shared files touched（只新增）：**
- `src/shared/constants.ts` -- 新增 `PARAM_OVERRIDES_MAX_ENTRIES`（同 `FIXED_OVERRIDES_MAX_ENTRIES`＝4096）。
- `src/shared/settings.ts` -- `settingsFieldSchemas` 加 `paramOverrides: keyedRecord(characterKeySchema, paramValuesSchema, PARAM_OVERRIDES_MAX_ENTRIES)`；`SETTINGS_KEYED_FIELDS`、`SETTINGS_DEFAULTS`（`Object.freeze({})`）各加一項；新增 `setParamOpSchema`（`{ op:'setParam', characterKey, key: idSchema, value: paramValueSchema.nullable() }`）併入 `settingsOpSchema`；檔頭「Two settings are kept by key」等註解跟著改。
- `src/shared/params.ts` -- 新增 `paramSources(decls, overrides)`：每個宣告的 key → `'user'`（覆蓋值 `isValidParamValue` 過）或 `'pack'`，凍結；`effectiveParams` 不動。
- `src/shared/stage-view.ts` -- `stageCharacterSchema` 加三個 `.exactOptional()`：`paramDecls`（`paramDeclSchema` 陣列，manifest 順序）、`paramSources`（key → `fixedSourceSchema.exclude(['stage'])`）、`assetThumbnails`（asset key → `{ url: string, frame: {x,y,w,h} | null }`，只含某個 asset 參數的選項）。
- `src/main/settings/store.ts` -- `applyOp` 加 `setParam`：`null` 刪 key，其他照存（store 沒有 manifest，同 `scale` 理由）；角色項空了刪；`freezeValues` 連 `paramOverrides` 各項凍結。
- `src/main/settings/characters.ts` -- `charactersOf` 讀 `paramOverrides[key]` 傳給 `effectiveParams`，並發佈 `paramDecls`、`paramSources`、`assetThumbnails`；`CharactersSource` 新增 `isValidParam(characterKey, key, value): boolean`（用目前 manifests）；`CharactersOptions` 新增選填 `readSpritesheets?(packId, version)`（回 asset key → `PackSpritesheetEntry`）。縮圖：`image` 用 `packFileUrl(packId, version, asset.path)`、`frame: null`；`spritesheet` 用 entry 的 `image` 與 `frames` 第一項的 `frame`（`rotated` 時 `frame: null` 顯示整張）；讀不到就不放並記 log。
- `src/main/settings/ipc.ts` -- `registerSettingsHandlers` 多收 `characters`（`Pick<CharactersSource,'isValidParam'>`），在 `store.patch` 前檢查每個非 null `setParam`，不過就 throw（不改值）。
- `src/main/main.ts` -- L337 `createCharacters` 傳 `readSpritesheets`（用已 import 的 `readPackManifest(packs, id, version)`，`ok` 時取 `spritesheets`，否則 `{}`）；L379 `registerSettingsHandlers(settings, stageView, characters)`。
- `src/main/windows/csp.ts` -- `directivesOf('panels')` 的 `img-src` 加 `pack:`（overlay 不變）；更新 `test/main/windows-csp.test.ts` 的期望字串。

**B 線檔案：**
- `src/panels/character-edit.ts` -- `CharacterDraft` 加 `params?: { [key: string]: ParamValue | null }`；新增 `editParamDraft(draft, key, paramKey, value)`（數字吸附到宣告的格點，避免浮點尾數；不要走 `editDraft`，它把任何數字當 scale）；`characterEditView` 的 ready 多 `paramFields`（manifest 順序）與 `paramsEmptyText`；欄位 view 依型別：toggle、range（min/max/step、valueText）、select（options 的 label）、asset（每個選項 key、縮圖、是否選取）；來源用 `paramSources`，還原值＝宣告的 `default`、來源 `'pack'`；`patch` 合併 `setFixed` 與 `setParam`；`unsaved`／離開判斷涵蓋包參數。新增字串：「角色包參數」、「這個角色沒有可調整的參數」。
- `src/panels/App.tsx` -- `CharacterFixedForm` 在固定參數 fieldset 之後、按鈕之前加第二個 fieldset「角色包參數」，`control` 對新 view 加 case（保留 `never` 檢查）；asset 用單選鈕組，每個附 `<img src=url>`（`frame` 非 null 時用外框裁出那格）。
- `src/panels/index.css` -- 縮圖（約 48px、`object-fit: contain`）與 asset 選項排版。
- `docs/pack-api-v1.md` -- 參數一節補：使用者可在角色編輯頁逐項調整與還原，存在舞台設定、不寫進包，宣告改變時不符合的值改用 `default`。
- 測試：`test/shared/{settings,params,stage-view}.test.ts`、`test/main/{settings-store,settings-characters,settings-patch-batch}.test.ts`（ipc 的拒絕路徑補在 patch-batch）、`test/panels/character-edit.test.ts` 補 I/O 矩陣主路徑；`test/e2e/character-edit.spec.ts` 新增一個測試：改「發光」與「上下擺動」、選外觀，儲存，斷言 StageView `params` 與來源。

**沿用：** `effectiveParams`、`isValidParamValue`、`paramDeclSchema`／`paramValuesSchema`、`packFileUrl`、`readPackManifest`、5.1 的草稿／`panelNavigation`／`createCharacterEditActions`／`sourceText`、`test/helpers/manual-patch.ts`。
**不動：** `src/overlay/`、`src/shared/pack-api/`、`panel-window.ts`、settings `schemaVersion`。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/{constants,settings,params,stage-view}.ts`、`src/main/settings/{store,characters,ipc}.ts`、`src/main/main.ts`、`src/main/windows/csp.ts` -- 存、驗證、有效值、來源、縮圖、CSP -- 測試補在對應的 `test/shared/`、`test/main/`
- [x] `src/panels/character-edit.ts`、`App.tsx`、`index.css` -- 下半部欄位 -- 測試補在 `test/panels/character-edit.test.ts`、`test/e2e/character-edit.spec.ts`
- [x] `docs/pack-api-v1.md`、`CODEMAP.md`（`npm run codemap`）

**Acceptance Criteria:**
- Given 角色 manifest 宣告的參數，when 打開編輯頁，then 下半部依型別產生欄位：`bool` 勾選框、`int`／`number` 依 min／max／step、`choice` 下拉、`asset` 只列宣告的選項並附縮圖；每欄顯示有效值與來源，可還原。
- Given 修改包參數並儲存，then main 依當下 manifest 驗證後寫入，StageView 該角色 `params` 更新，包在下一個 tick 收到完整有效值的 `params`。
- Given 重新匯入或更新包、某參數已不存在或宣告改變，then 覆蓋值留在 settings.json；符合才套用，不符合用包預設值。

## Implementation Notes

- 一層一個開發代理，依序：第 1 層共用契約與 main（Execution 第 1 項），第 2 層面板與 e2e、docs、codemap。
- 舊版 build 讀到 `paramOverrides` 會丟掉該欄並另存 `.broken-` 備份（`store.ts` `readFields` 逐欄載入、未知頂層 key 丟棄）。5.2 合進 main 後，A 線預覽前要先 `git merge main`（已告知 A 線）。
- A 線 2026-12-02 回覆：4.2 不碰上面列的任何共用檔，最多只在 README.md 加一段，不改 pack-api、不升版本。合併一次一線、誰先好誰先合。
- 第 1 層完成（2026-12-02），第 2 層要用的名稱與形狀：
  - `StageCharacter`（`src/shared/stage-view.ts`）新增三個選填欄位，main 一律送：`paramDecls: readonly ParamDecl[]`（manifest 順序，已凍結）；`paramSources`（型別 `StageParamSources`，key → `ParamSource` = `'user' | 'pack'`）；`assetThumbnails`（型別 `StageAssetThumbnails`，asset key → `StageAssetThumbnail` = `{ url: string; frame: { x, y, w, h } | null }`）。`frame: null` 顯示整張圖；有值時只顯示該矩形（整數像素，原圖座標；StageView 不帶原圖尺寸）。只含做得出縮圖的 key，查不到就只顯示 key 文字。
  - 寫入：`{ op: 'setParam', characterKey, key, value }`（`setParamOpSchema`、`SetParamOp`，`src/shared/settings.ts`），`value: null` 是還原。和 `setFixed` 放同一個 `ops` 陣列即可。main 驗證不過時整個 patch 拒絕，IPC 回 `{ ok: false, error: { code: 'handler-failed' } }`，面板沿用 `CHARACTER_EDIT_PATCH_FAILED`。
  - 還原值＝該宣告的 `default`、來源 `'pack'`；來源已是 `'pack'` 就不能還原（包更新後舊值不符合時也是 `'pack'`）。
  - settings 新欄位 `paramOverrides`（`SETTINGS_KEYED_FIELDS` 第三項、`PARAM_OVERRIDES_MAX_ENTRIES`），面板不直接讀它，讀 StageView `characters`。
  - panels CSP 的 `img-src` 已含 `pack:`。契約包 probe-one 的「外觀」兩個選項都是 `image`（`pack://contract-pack/1.0.0/img/probe-one-plain.png`、`…/probe-one-dots.png`），e2e 斷言縮圖可用這兩個 URL。
  - 測試沿用：`test/main/settings-characters.test.ts` 的 `CONTRACT_CHARACTERS` 已含新欄位；`registerSettingsHandlers` 第三個參數 `characters` 是必填。
  - 已知小瑕疵：spritesheet 縮圖借用 `readPackManifest`，讀不到時它記的 log 文字是 `manifest not handed to the overlay (...)`，另有一行 `[settings] pack <id>: N asset option(s) has no thumbnail`。
- 第 2 層完成（2026-12-02）：
  - `editParamDraft(draft, key, decl, value)` 第三個參數收整個宣告（不是只有 key），因為吸附格點要 min／max／step；數字吸附到最近的格點、不超過 `max`（`number` 的 `max` 可不在格點上），小數位數取 `min` 與 `step` 較多者（0.1 × 7 存成 0.7）；沒 step 的 `number` 只夾在範圍內；非數字用 `default`。`editDraft` 與 `editParamDraft` 互相保留對方的草稿。
  - 草稿值不符合「目前」宣告（編輯中包更新了）就當沒有草稿：不顯示、不送出，避免送出必被 main 拒絕的 patch。
  - 包的 `label`、`choice` 選項的 `label` 跟角色名一樣用 `isolatedName` 包起來；欄位 id 是 `character-param-<key>`。
  - `App.tsx`：兩個 fieldset（固定參數、角色包參數）之後才是儲存／放棄修改，按鈕改成各自帶 `disabled`（原本靠 fieldset）。spritesheet 縮圖用外框＋`transform: scale() translate()` 裁出那格（StageView 沒原圖尺寸，不能用 background-size）。
  - e2e 新增兩個測試（未執行）：兩個縮圖 `<img>` 的 `naturalWidth > 0`（證明 CSP 與 `pack://` 在面板可用）、改發光／上下擺動（方向鍵 4 下）／外觀，儲存後斷言 StageView `params` 與 `paramSources`；接著按上下擺動的還原預設再儲存，斷言回到 2、來源 `pack`、`paramOverrides` 已無 `bob`。另一個 e2e 在 probe-two 把「心情」下拉選 `busy` 後儲存。審查後修正：來源行 id 改用 `_source`（`_` 不在 ID_PATTERN，參數 key 不會撞 id）、縮圖框 `box-sizing: content-box`、表單元件改名 `CharacterEditForm`。
  - `docs/pack-api-v1.md` 第 4 節補「使用者怎麼調整」；`npm run codemap` 已跑。

## Spec Change Log

## Review Triage Log

第 1 輪（review_loop_iteration 0）。來源：VG＝驗證缺口、EC＝邊界情況、BH＝盲審。

| # | 來源 | 發現 | 判定 | 依據 | 去向 |
|---|------|------|------|------|------|
| 1 | VG | `choice` 下拉在 `App.tsx` 的接線沒有測試跑到 | medium | 已預先查證：沒有測試 render App.tsx，e2e 沒開 probe-two。AC 1「`choice` 下拉」的主路徑沒驗到 | patch（e2e 選「心情」→ busy 後儲存） |
| 2 | VG | 包參數「還原預設」按鈕送 `null` 的接線沒人按過 | medium | 已預先查證：e2e 只斷言按鈕 enabled。AC 1「可還原」和 I/O「還原」的主路徑沒驗到 | patch（延長既有 e2e：按還原再儲存） |
| 3 | VG | 沒宣告 `step` 的 `int` 預設 step 1 沒測試 | low | 已預先查證，但這不是 AC 主路徑 | 依 toml 只修 AC 主路徑缺口，捨棄 |
| 4 | EC | key `ab` 與 `ab-source` 的 DOM id 會撞 | low | `paramFieldOf` 的 id 是 `character-param-${key}`，`fieldLine` 再加 `-source`；ID_PATTERN 允許 `-`，所以會撞。少見，但修法只是換一個字元 | patch（改用 ID_PATTERN 外的分隔字元） |
| 5 | EC | 步數上千萬時，浮點誤差讓 `lastStep` 少一格 | low | 誤差要累積到 1e-9 才會發生，大約要一千萬步；修法要加分支 | 捨棄（實際用不到） |
| 6 | EC | min／max 大到 `max - min` 溢位成 Infinity | low | 數值要超過約 8.9e307 才會發生；修法要加防護 | 捨棄（實際用不到） |
| 7 | EC | step 的小數位超過 100 時 `toFixed(100)` 失準 | low | `decimalsOf(1e-150)` 是 150，上限 100，所以會偏離格點；只有極端宣告會遇到 | 捨棄（實際用不到） |
| 8 | EC | 純數字格名會被排到最前面，「第一格」不一定是檔案裡的第一格 | low | `Object.values` 確實先排整數 key；但打包工具的格名少有純數字，修法要另訂排序規則 | 捨棄 |
| 9 | EC | 包裡任一張 sheet 壞掉，所有 sheet 選項的縮圖都消失 | low | `readPackManifest` 是全有或全無；但這時 overlay 也拿不到這包（同一個函式失敗），整包本來就跑不起來，縮圖已無意義 | 捨棄 |
| 10 | EC | 讀不到 sheet 時記 2～3 行 log，其中一行說「not handed to the overlay」 | low | 那行是 `readPackManifest` 記的。這時 overlay 確實也拿不到這包，所以內容沒錯，只是重複；沒傳 `readSpritesheets` 只發生在測試 | 捨棄 |
| 11 | EC | 圖片 404 或解碼失敗時顯示破圖，不是「只顯示 key」 | low | I/O「縮圖讀不到」指的是 main 讀不到 sheet JSON，這部分已處理。圖片 404 只在包被移除或更新的瞬間發生，StageView 隨即更新；修法要加 state | 捨棄 |
| 12 | EC | `paramOverrides` 滿 4096 個角色後，新角色存不進去 | low | 要編輯過 4096 個不同角色才會發生；保留覆蓋值是既定設計（AD-23） | 捨棄 |
| 13 | BH | 一次改 58 個以上參數會超過 patch 的 64 op 上限 | low | manifest 的 `params` 確實沒有上限，但要一次改 58 個參數才會發生；修法要動 pack-api 或分批送 | 捨棄 |
| 14 | BH | main 拒絕被當成程式錯誤，記 error log，面板顯示籠統的失敗訊息 | low | I/O「main 驗證」本來就要求面板顯示既有的儲存失敗文字。只有存檔當下包剛好更新才會遇到；改成有型別的結果要新增公開介面 | 捨棄 |
| 15 | BH | 縮圖全有或全無、失敗原因被丟掉、manifest 讀兩次 | low | 全有或全無同 #9；manifest.json 很小，只在包狀態變動時讀 | 捨棄 |
| 16 | BH | 每次包狀態變動都同步重讀所有 sheet，沒有快取 | low | 包狀態只在匯入、移除、開關、沙盒失敗時變動，sheet JSON 很小；修法要加快取 | 捨棄 |
| 17 | BH | 第一格旋轉存放或沒有格時顯示整張圖，文件沒寫 | low | 程式確實是 `rotated === true` 時用 `frame: null`；文件只寫「顯示第一個 frame」，作者會誤會。補一句文件就能修 | patch（文件） |
| 18 | BH | 縮圖外框蓋到內容：border-box 讓內容只剩 46px，裁切卻用 48px 算 | low | `index.css` 的 `* { box-sizing: border-box }` 加 1px 邊框屬實，外層沒有 `overflow: hidden`，長邊左右各超出 1px。修法只要一行 CSS | patch |
| 19 | BH | 沒宣告 `step` 的 `number` 會存、也會顯示很長的小數 | low | 屬實（`step="any"` 加 `String(value)`），但目前的包都有宣告 step；要修得先定顯示精度規則，spec 沒有 | 捨棄（先記在交付說明） |
| 20 | BH | 畫面上的 spritesheet 裁切、choice、還原都沒在 Electron 跑過 | medium | choice 和還原跟 #1、#2 同一個缺口。sheet 裁切不是 AC 主路徑（AC 的縮圖主路徑由 image 縮圖的 e2e 驗） | choice／還原併入 #1、#2；裁切依 toml 捨棄 |
| 21 | BH | AC 2「包下一個 tick 收到 `params`」沒有驗到 | false | `settings-characters.test.ts:942` 驗了 `paramOverrides` 會變成 StageView `params`；`stage-messages.test.ts` 驗了 StageView 的 `params` 會送給包。兩段接起來就是完整路徑 | 駁回 |
| 22 | BH | `paramOverrides` 只累積不清，單一角色的 key 數和字串長度沒上限 | low | 保留覆蓋值是既定設計；超大內容只會出現在手改的 settings.json | 捨棄（同 #12） |
| 23 | BH | 面板開放 `img-src pack:` 的安全決定沒寫進架構文件；`url` schema 沒限定 `pack://` | low | 本 spec 的 Code Map 已記下這個決定和理由；CSP 本身就只放行 `'self'` 和 `pack:`，schema 寬鬆也載不了別的來源 | 捨棄 |
| 24 | BH | `asset` 選項直接把素材 key 顯示給使用者，文件沒提醒作者 | low | pack-api 1.0 的 `asset` 沒有 label 可用，這是既有限制；文件補一句提醒就能修 | patch（文件） |
| 25 | BH | `CharacterFixedForm` 現在管兩區，名稱名不副實 | low | 元件只在 `App.tsx` 內使用（第 1117、1518、1622 行），5.3 會再改這頁；改名就能修 | patch（改名） |

## Design Notes

驗證放在 ipc 而不放 store：store 沒有 manifest，也是開機時最早建的模組；characters 已持有目前的 manifests。所以 store 照存任何合 schema 的值，main 的唯一寫入口先擋不合宣告的值。

```ts
{ op: 'setParam', characterKey: 'sample-pack/unit-a', key: 'bob', value: 4 }
{ op: 'setParam', characterKey: 'sample-pack/unit-a', key: 'bob', value: null } // 還原
```

## Verification

**Commands:**
- `npx vitest run <改到的測試檔>` -- expected: 全過
- `npm run typecheck` -- expected: 無錯誤
- 使用者核准方向後才跑：`npx vitest run --reporter=dot`、`npm run lint`、`npm run e2e -- test/e2e/character-edit.spec.ts`
