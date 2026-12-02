---
title: 'Story 5.1（下）：角色編輯頁的遊走偏好'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '81a3bd7753a826cd94c87222c9a7a41eda57a7b3'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-5-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 5.1 上段的角色編輯頁只能改大小、加入池子、名牌與標記；遊走偏好（是否遊走、九宮格偏好區域、活動量、速度）還不能存、不能改，也看不出值從哪來。

**Approach:** 照上段同一套做法延伸到遊走四欄：`fixedOverrides` 與 `setFixed` 加上 `wander` 的四個欄位（可還原），StageView 帶各欄來源與還原後的值，編輯頁加四個欄位，沿用草稿、儲存、還原預設、離開前先問。

**定案（沿用上段 2026-12-01 使用者的選擇）：** 按「儲存」才生效；「還原預設」也只改草稿；有草稿時換角色或換頁先問；關面板直接丟掉。遊走四欄各自有來源與還原（角色包 `defaults.wander` 可以只給其中幾欄）。

## Boundaries & Constraints

**Always:**
- 寫入只走 `settings:patch` 的 `setFixed`，存在 settings.json 的 `fixedOverrides`，不寫進角色包、不傳給包。
- 有效值與來源只由 `main/settings` 算，沿用 `effectiveFixed` 的逐欄規則：我的設定 ?? 角色包 `defaults.wander` ?? 舞台預設，無效值略過。
- 共用檔只新增：既有的 `setFixed` 三種 param、`fixedSources` 既有三欄、`StageCharacter` 既有欄位都不變。
- 顯示字串只定義一處；判別值用英文代碼；控制項的無障礙名稱帶角色名與欄位名。

**Never:**
- 不做畫面上的遊走行為（A 線 4.1 讀 `fixed.wander`）、包參數欄位（5.2）、預覽（5.3）。
- 不改 settings.json 的 `schemaVersion`。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 改遊走後儲存 | 關「是否遊走」、九宮格加選左上、活動量選高、速度選快，按儲存 | 一個 patch 送四個 `setFixed`；四欄來源變「我的設定」；StageView `fixed.wander` 變成新值 | 失敗：顯示錯誤，草稿保留 |
| 逐欄來源 | 角色包 `defaults.wander` 只給 `speed` | 速度顯示「角色包建議」，其餘三欄「舞台預設」 | — |
| 還原一欄 | 來源為「我的設定」的偏好區域按還原，再按儲存 | 先顯示角色包建議或舞台預設的區域與來源；儲存送 `wanderAreas: null`，其他三欄不動 | — |
| 九宮格最後一格 | 只剩一格選取 | 那格不能取消（停用），旁邊提示至少選一格 | — |
| 區域順序 | 先選 8 再選 0 | 草稿與送出的區域依格號由小到大排；跟已存的值內容相同時不算修改 | — |
| 遊走欄位全部還原 | 四欄都還原後儲存 | 該角色 `fixedOverrides` 裡的 `wander` 整個移除；其他固定參數不動 | — |

</frozen-after-approval>

## Code Map

**Shared files touched（只新增）：**
- `src/shared/settings.ts` -- `fixedOverrideSchema` 加選填 `wander`：strictObject，四欄 `enabled`／`areas`（`wanderAreasSchema`）／`activity`／`speed` 皆選填。`setFixedOpSchema` 加四個 variant：`wanderEnabled`（布林）、`wanderAreas`、`wanderActivity`、`wanderSpeed`，`value` 皆可為 `null`。更新「`wander` comes with Story 5.1's second half」等註解。
- `src/shared/params.ts` -- `fixedSources` 回傳多一個 `wander: { enabled, areas, activity, speed }`（`'user' | 'pack' | 'stage'`，用 `sourceOf` 逐欄判）；新增 `wanderDefault(characterDefaults)`：不帶覆蓋值時 `effectiveFixed` 的 `wander` 與各欄來源（`'pack' | 'stage'`），跟 `scaleDefault` 同一寫法。
- `src/shared/stage-view.ts` -- `stageFixedSourcesSchema` 加 `wander`；`stageCharacterSchema` 加 `wanderDefault`（`.exactOptional()`）。
- `src/main/settings/store.ts` -- `withFixed` 加四個 `case`：`null` 移除該欄、其他照存（角色包可能建議別的值，跟 `scale` 同理）；`wander` 子物件空了就刪；`default` 的 `never` 檢查保留。
- `src/main/settings/characters.ts` -- 每個角色多發佈 `wanderDefault`。

**B 線檔案：**
- `src/panels/character-edit.ts` -- `EDITABLE_PARAMS` 加 `wanderEnabled`、`wanderAreas`、`wanderActivity`、`wanderSpeed`；`savedOf` 的還原值與來源取自 `wanderDefault`；`sameValue` 對區域比內容；`editDraft` 把區域排序；新增顯示字串：欄位名（是否遊走、偏好區域、活動量、速度）、活動量 低／中／高、速度 慢／中／快、九宮格九格的名稱（左上…右下，供無障礙名稱）、至少選一格的提示；新增九宮格的 view（每格是否選取、是否停用）。
- `src/panels/App.tsx` -- `CharacterFixedForm` 加四個欄位：勾選框、3×3 切換按鈕（`aria-pressed`）、兩組三選一的單選鈕；每欄來源與還原照既有寫法。
- `src/panels/index.css` -- 九宮格與單選鈕排版。
- `docs/pack-api-v1.md` -- 「`wander` 的調整之後加入」改成使用者可在角色編輯頁逐欄調整與還原。
- 測試：`test/shared/{settings,params,stage-view}.test.ts`、`test/main/{settings-store,settings-characters}.test.ts`、`test/panels/character-edit.test.ts` 補 I/O 矩陣；`test/e2e/character-edit.spec.ts` 第一個測試多關掉「是否遊走」並斷言 `fixed.wander.enabled` 為 false、來源 'user'。

**沿用上段：** `sourceOf`、`scaleDefault` 的寫法、`fixedSources`、草稿與 `panelNavigation`、`createCharacterEditActions`、`WANDER_ACTIVITY_CODES`／`WANDER_SPEED_CODES`、`FIXED_PARAM_DEFAULTS.wander`、`test/helpers/manual-patch.ts`。
**不動：** overlay、`panel-window.ts`、`menu.ts`。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/{settings,params,stage-view}.ts`、`src/main/settings/{store,characters}.ts` -- 遊走四欄的存、還原、來源與還原值 -- 測試補在對應的 `test/shared/`、`test/main/`
- [x] `src/panels/character-edit.ts`、`App.tsx`、`index.css` -- 編輯頁四個欄位 -- 測試補在 `test/panels/character-edit.test.ts`、`test/e2e/character-edit.spec.ts`
- [x] `docs/pack-api-v1.md`、`CODEMAP.md`（`npm run codemap`）

**Acceptance Criteria:**
- Given 角色編輯頁，then 固定參數多出是否遊走、偏好區域（九宮格可多選）、活動量、速度四欄，每欄顯示來源、可還原。
- Given 改遊走欄位並儲存，then StageView 該角色的 `fixed.wander` 是新值，包不會收到它（畫面上的遊走等 A 線 4.1）。
- Given 有遊走欄位的草稿，when 換角色或換頁，then 跟其他欄位一樣先問放棄或留下。

## Implementation Notes

- 一個開發代理做完全部三個任務。
- 遊走欄位「跟已存的值相同就不算修改」，不管原本來源（照 I/O 列「區域順序」的字面；也跟勾選框關掉再打開等於沒改一致）。跟大小不同：大小從角色包或舞台來時，拖回同一個值仍算「我的設定」。
- `fixedSources.wander` 與 `wanderDefault` 在 StageView 合約裡都是選填（main 一定送），讓 A 線只有三欄的 fixture 合併後仍能編譯；`wanderDefault` 是逐欄 `{ value, source }`，四欄各像一個 `scaleDefault`。
- 新增 `WANDER_PARAM_FIELDS`／`WanderParam`（settings.ts）把 param 對到 `wander` 欄位；store 的 `freezeValues` 連 `wander` 與 `areas` 也凍結。
- 越界紀錄：開發代理中途用 `npx prettier` 格式化兩個測試檔，npx 把 prettier 下載到自己的快取（專案的 node_modules、package.json、lock 檔都沒動）；兩個檔已用 `git show HEAD:<file>` 還原後重做，再用專案的 oxfmt 格式化。
- 驗證：改到的 6 個測試檔 817 個全過、`typecheck` 無錯。e2e 只改寫法、還沒跑。App.tsx 的九宮格與單選鈕接線只有 e2e 能驗，e2e 目前只點「是否遊走」。

- 審查後修正（第 1 輪，無回頭）：e2e 第一個測試改為實際按九宮格與兩組單選鈕；其餘見 Review Triage Log。開發代理跑 e2e 時被權限檢查擋下，沒有繞過，改由使用者在 Terminal 面板跑。完整驗證：`vitest` 5942 過、`npm run lint`、`typecheck`、`codemap:check` 通過；`character-edit.spec.ts` 3 個全過（使用者執行）。

## Spec Change Log

## Review Triage Log

第 1 輪（2026-12-02）。VG＝Verification Gap、E＝Edge Case Hunter、B＝Blind Hunter。

| ID | 判定 | 去向 | 依據 |
|---|---|---|---|
| VG1、B1 | medium | patch | 確認：e2e 只點「是否遊走」，九宮格按鈕與兩組單選鈕的 `App.tsx` 接線沒有任何測試會紅（RP-14）；這是 I/O 列「改遊走後儲存」的主路徑。擴充 e2e 第一個測試並改標題。 |
| B2 | low | patch | `docs/pack-api-v1.md` 說存過的 `wander` 欄位等於 `defaults` 時也算使用者的；實際上頁面在草稿等於目前值時不送（照凍結列「跟已存的值內容相同時不算修改」，使用者預覽時已知道並核准），所以跟角色包建議相同的值存不下來。照實際行為改文件。 |
| B3 | low | reject | 缺「覆蓋值等於 manifest 值時來源仍是 user」的單元測試；不是 AC 主路徑，`sourceOf` 不比對值。 |
| B4 | low | reject | `fixedSources` 對重複或越界格子、載入時凍結 `wander` 的測試缺口；不是 AC 主路徑。 |
| B5 | low | patch | 只剩一格時「至少選一格」提示塞進九宮格同一列，第二欄變寬、來源文字被推動；每次剩一格都會看到。CSS 預留空間或移到下方。 |
| B6 | low | reject | 最後一格用原生 `disabled`，鍵盤 Tab 不到、外觀跟其他已選格一樣；旁邊有提示說明，修法要改成 `aria-disabled` 加點擊攔截與樣式。 |
| B7 | false | reject | 「是否遊走」關掉時其他三欄仍可改，是 spec 定案的設計（值留著等重新開啟），預覽時已告知使用者並核准。 |
| B8 | false | reject | `setFixedOp` 型別不符時送 `null`：草稿值經 `editDraft` 的 `DraftValue<P>` 型別約束，型別正確的程式碼走不到這條路。 |
| B9 | low | reject | `fixedSources.wander`／`wanderDefault` 缺值時的退路只為測試 fixture 存在，main 一律送（同上段 B5）。 |
| B10 | low | patch | `stage-view.ts` 新增 `resetSourceSchema`，緊鄰的 `stageScaleDefaultSchema` 仍 inline 寫同一規則，之後改一處會漏另一處；改用它。`isActivityCode`／`isSpeedCode` 與 params 的私有版本只是各自 `safeParse`，不動。 |
| B11 | low | patch | `App.tsx` 的 `control()` 沒有回傳型別也沒有 `never` 檢查，之後加欄位漏 case 時只回 undefined、typecheck 不報；比照 store 加上。 |
| B12 | low | reject | 九宮格 onClick 用當次 render 的 `entry.areas`；React 對點擊同步 render，碰不到；修法要把 saved 值帶進 updater。 |
| B13 | low | reject | `effectiveFixed`／`fixedSources` 每角色多算兩次；角色數個位數，可忽略。 |
| B14 | low | patch | `store.ts` 檔頭與 `App.tsx` 各一行註解沒重新折行；e2e 測試標題沒有改大小卻寫「改大小後儲存」。 |
| B15 | false | reject | `CODEMAP.md` 是刻意從審查 diff 排除的產生檔，`npm run codemap:check` 會驗。 |
| E1 | medium | defer | 舊版 build 讀到含 `wander` 的 settings.json 會把整個 `fixedOverrides` 退回預設；與上段 E6 同一根因，已記在 deferred-work，不重複新增。 |

## Verification

**Commands:**
- `npx vitest run <改到的測試檔>` -- expected: 全過
- `npm run typecheck` -- expected: 無錯誤
- 使用者核准方向後才跑：`npx vitest run --reporter=dot`、`npm run lint`、`npm run e2e -- test/e2e/character-edit.spec.ts`
