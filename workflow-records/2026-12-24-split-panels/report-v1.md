# 拆面板的兩個大檔,補面板渲染測試:實作紀錄 v1

依據:`spec-v1.md`、`plan-v1.md`(2026-12-24 使用者同意)。

## 目前狀態(2026-12-30)

**完成。** commit `85dc9ca`(64 個檔)已在 `main`;`main` 的 CI 全綠(Windows 的 check 與 e2e 都成功,run 52700645620)。

- 全套檢查通過:6,942 通過、2 略過。提交之後在同一份內容上又跑一次,結果相同(見最後一節「交付與 CI」)。
- **成品沒有實際看過**:12/29 晚上講了一次「運行紀錄顯示 app 沒有開過」,12/30 使用者選「直接過」。
- **本機(macOS)e2e 沒有跑**:12/30 使用者決定所有線都先不跑本機 e2e、也不試跑(主對話轉達)。e2e 只有 CI 上 Windows 的那一次。延後清單記了一筆之後要補什麼。
- 後續都在延後清單(檔尾 3 筆),等使用者決定。

## 開工檢查(2026-12-24)

| 項目 | 結果 |
|---|---|
| `git status` | 只有這張單的紀錄資料夾,沒有別人的未存檔改動 |
| `npm run typecheck` | 通過(exit 0) |
| `npm run lint` | 通過(exit 0) |
| `npm run depcruise` | 0 違反(395 modules, 2230 dependencies) |
| `npm run codemap:check` | 通過(exit 0) |
| `npx vitest run` | 6,788 通過、2 略過 |
| 主線有沒有新 commit | 開工時 1 個(`eb61e60`,只改 README);12/29 再查多 1 個(`761c70e`,延後清單整理成兩個檔);12/29 傍晚又多 1 個(`b62060a`,第 4 項的 NFR1 量測,多 52 個測試與 5 個 e2e)。這個分支還停在 `1f7e397`,交付前一起接上 |

## 誰做了什麼

計畫有 7 個任務,照 `phase4-implement.md` 的規定(5 個以上)依分層拆給子代理,一個做完再換下一個:

| 誰 | 負責 | 說明 |
|---|---|---|
| 主對話 | 安裝與設定;測試工具 `harness.tsx`;任務 2 ~ 5 的程式;任務 7;全部驗證與這份紀錄 | 搬移不用手重打:用 repo 外的腳本,從 `git show HEAD:<檔>` 依行號切出每一段、自動補 import 與 `export`,再用另一支腳本逐個宣告比對。任務 4、5 的改寫也寫成腳本,先在 repo 外的副本上跑過全部面板測試,再套用到 worktree |
| 子代理 A(測試層) | 任務 1 的測試資料 `stage-views.ts` 與 6 個測試檔 | 在還沒動 `src/` 之前寫好、錄下基準。主對話看過每個檔,另加一條 C3b |
| 子代理 B(邏輯測試與規則層) | 任務 5 的新測試(T8、T9)、任務 6 | 四個檔寫完、它自己還沒驗證時,因為用量上限由主對話停掉。四個檔由主對話逐行看過、重跑、做反向檢查(見下)。檔案修改時間確認它沒有碰 `src/`:`src/` 最後一次寫入是 12-24 15:15:42,它的四個檔是 15:21:44 ~ 15:23:15 |

兩個子代理的檔案範圍不重疊,沒有同時改同一個檔。

## 任務紀錄

| 任務 | 做了什麼 | 驗證指令 | 結果 |
|---|---|---|---|
| 1 | `npm install -D -E happy-dom@21.0.4`:`package.json` 的 `devDependencies` 多一行;`package-lock.json` 多 73 行、6 個套件(`happy-dom`、`whatwg-mimetype`、`entities`、`buffer-image-size`、`@types/ws`、`@types/whatwg-mimetype`) | `git diff package.json`、`git diff --stat package-lock.json` | 如左,沒有其他套件被動到 |
| 1 | `vitest.config.mts` 的 `include` 加 `test/**/*.test.tsx`;`tsconfig.node.json` 加 `exclude: test/panels/render/**/*`;`tsconfig.web.json` 的 `include` 加 `test/panels/render/**/*` | `npm run typecheck` | 通過(exit 0) |
| 1 | 測試工具 `test/panels/render/harness.tsx`(397 行;審查後改成 429 行,見 Phase 5):假的 `window.awp`、把 `App` 畫出來、按按鈕與輸入、把畫面轉成文字的 `domText`;`harness.test.tsx` 5 條測這些工具本身(審查後 6 條) | `npx vitest run test/panels/render/harness.test.tsx` | 5 條通過 |
| 1 | 測試資料 `stage-views.ts`(8 份 StageView,每份都過 `stageViewSnapshotSchema.parse`,名字全是編的);基準 `pages.test.tsx` 13 條(16 份);接線測試 `frame`(F1 ~ F4)、`stage-settings`(S1 ~ S4)、`sessions`(M1 ~ M5)、`packs`(P1 ~ P4)、`character-edit`(C1 ~ C8,加一條 C3b) | 在還沒動 `src/` 的程式上:`npx vitest run test/panels/render` 連跑兩次;`npm run typecheck`;`npm run lint`;`npm run depcruise` | 7 個檔、44 條通過,兩次都沒有寫入基準;typecheck、lint 通過;depcruise 0 違反(404 modules) |
| 1 | 反向檢查(拆之前):舊 `App.tsx` 的 37 個事件處理逐一換成空的 | repo 外的腳本,每個改動跑一次 `npx vitest run test/panels/render` | 37 個都有測試變紅(見「反向檢查」) |
| 1 | 凍結基準:記下 5 個 `.snap` 的 sha256(當時 `git status --short src` 沒有輸出) | `shasum -a 256 test/panels/render/__snapshots__/*.snap` | 見「基準」 |
| 2 | `character-edit.ts`(1,729 行)搬到 `src/panels/character/` 的 9 個邏輯檔;`character-edit.ts` 只剩轉出口(130 行);`App.tsx` 的 import 改指向新檔;`hash-page.ts:12` 的註解 | `npm run typecheck`;`npx vitest run test/panels`;`git diff test/panels`;對外名稱比對;基準 sha256;`npm run depcruise`;逐字比對 | typecheck 通過;14 個檔、474 條通過;既有測試檔沒有 diff;對外名稱拆之前 91 個、拆之後 91 個,沒有少、沒有多;sha256 5 個都相同;0 違反(413 modules);157 個宣告全部原樣找到 |
| 3 | `App.tsx`(1,867 行)拆成 `App.tsx`(143 行)與 11 個畫面檔;兩個 e2e 檔 4 處註解裡的 `App.tsx` 改成新檔名 | `npm run typecheck`;`npx vitest run test/panels`;基準 sha256;`wc -l`;逐字比對;其他資料夾的 `git diff --stat`;`npm run depcruise`;`npm run lint` | typecheck 通過;474 條通過;sha256 相同;`App.tsx` 143 行,當時最大的新檔 489 行;157 個宣告全部原樣找到;`index.css`、`main.tsx`、`src/shared`、`src/main`、`src/preload`、`src/overlay`、`src/sandbox` 沒有改動;0 違反(424 modules);lint 通過 |
| 4 | 新檔 `character/fields.tsx`(356 行):`ToggleControl`、`RangeControl`、`RadioControl`、`AreasControl`、`SelectControl`、`FieldLine`,都宣告在模組最外層;`AssetThumbnail` 搬進來;`CharacterEditForm.tsx` 從 489 行變 342 行,`control()` 與 `paramControl()` 只剩「哪個欄位用哪個控制項、改了呼叫誰」 | `npm run typecheck`;`npx vitest run test/panels`;基準 sha256;`grep -c 'type="range"'`、`'type="radio"'`;`npm run lint` | typecheck 通過;474 條通過;sha256 相同(畫出來的 HTML 一模一樣);滑桿、單選、勾選在 `character/*.tsx` 各只剩 1 處;lint 通過 |
| 5 | 新檔 `one-at-a-time.ts`(78 行;審查後只改註解,80 行);8 份送出邏輯改用它:`display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`(2 份)、`session-rows.ts`、`character/save.ts`、`character/preview.ts` | `npm run typecheck`;`npx vitest run test/panels`;`git diff --stat test`;基準 sha256;`grep -rn "} finally {" src/panels` | typecheck 通過;474 條通過(既有 7 個邏輯測試檔一行沒改);sha256 相同;`finally` 剩 2 處(`one-at-a-time.ts` 與 `createPreviewDraftSender`) |
| 5 | 新測試:`test/panels/one-at-a-time.test.ts` 7 條(T8);`test/panels/display-options.test.ts` 檔尾新的 `describe` 3 條(T9),既有的行沒有改(`git diff` 沒有刪除的行) | `npx vitest run test/panels/one-at-a-time.test.ts test/panels/display-options.test.ts`;反向檢查兩種 | 38 條通過。把 `display-options.ts` 換回舊版:新的 3 條變紅、原有的 28 條仍通過。把 `one-at-a-time.ts` 用 12 種方式改壞:12 種都有測試變紅(見「反向檢查」) |
| 6 | `.dependency-cruiser.cjs` 加三條規則(接在 `react-only-in-panels` 後面);`test/tooling/guard-rules.test.ts`:`RULES` 加 3 個名稱、假專案加 5 個檔、違反表加 4 列、`uses-react.ts` 改名 `uses-react.tsx`(2 處)。審查後再加 2 個假檔、3 列(共 97 條) | `npx vitest run test/tooling/guard-rules.test.ts`;`npm run depcruise`;把三條規則逐一拿掉 | 94 條通過(原本 87 條);0 違反(427 modules, 2397 dependencies);拿掉任何一條,測試都變紅 |
| 7 | `.claude/skills/dev-workflow/references/where-to-look.md:11` 的程式入口改成 `src/panels/character/` | — | 已改 |
| 7 | 反向檢查(拆完之後):13 個畫面檔的 44 個事件處理逐一換成空的 | repo 外的腳本,每個改動跑一次 `npx vitest run test/panels/render` | 44 個都有測試變紅(見「反向檢查」) |
| 7 | `npm run codemap` 重新產生 `CODEMAP.md`(多一段 `src/panels/character` 13 列;`src/panels` 多 9 列) | `npm run codemap:check` | 通過(224 files) |
| 7 | `_bmad-output/implementation-artifacts/deferred-work.md` 檔尾加 6 項(只新增 18 行) | `git diff --stat`;`git diff` 裡刪除的行數 | 18 insertions;刪除 0 行 |
| 7 | 相關檢查(2026-12-29,全部改動到位之後) | `npm run typecheck`;`npm run lint`;`npm run depcruise`;`npm run codemap:check`;`CI=true npx vitest run test/panels test/tooling`;基準 sha256;`wc -l` | 全部 exit 0;depcruise 0 違反(427 modules);19 個檔、602 條通過;sha256 5 個都與凍結時相同;`App.tsx` 143 行,新檔最大 397 行(`field-views.ts`) |
| 7(計畫外) | 用正式建置的設定單獨編出面板(輸出在 repo 外),拆之前與拆之後各一次 | Vite 的 `build`(`root: src/panels`、`@vitejs/plugin-react`) | 兩次都成功。拆之前 139 個模組、JS 397.06 kB;拆之後 160 個模組(多 22 個新檔、少 1 個不再被用到的 `character-edit.ts`)、JS 397.45 kB;CSS 兩次逐位元相同 |
| 7(計畫外) | 用 repo 自己的敏感內容規則(`scripts/scan-sensitive.mjs` 的 `findSensitive`)預掃全部改動與新檔 | repo 外的腳本,61 個檔、21,287 行 | 沒有發現 |

「逐字比對」是 repo 外的腳本:把拆之前每個最外層宣告(含它的註解)切成語法單位,到新檔裡找一模一樣的;只忽略開頭多出來的 `export` 與格式化工具加的行尾逗號。它抓得到一個字的差異(改一個識別字、改一句註解都試過)。

repo 外的腳本與副本放在系統的暫存資料夾,12/29 凌晨被系統清掉了。上表 12/24 的結果是當時記下的;12/29 能只靠 repo 重跑的檢查都重跑了一次(「相關檢查」那一列、任務 5 與 6 的反向檢查、面板的建置)。

## 基準(凍結,任務 2 之後沒有更新過)

```
8f655b17b3f30047f19e43ab5d20cbb6ee62534b10601ff58f8e3bafbe0705c7  character-edit.test.tsx.snap
ec603ff65e68185492920c7c27c409faccfe1b5952e43ac3cffb7e1880ff3c38  packs.test.tsx.snap
9f3ea9ce627fa66274d69ddde3535b04c73cedac4a3e3258909b9721c919d0e7  pages.test.tsx.snap
0c38b1a03ab303cb1fbae979fb9adde0cb90af5ed37fd08b77e77ae0c0b16d8a  sessions.test.tsx.snap
5fb3aa50ff1f0befbd99b618e9a2ac2dfb801e38ae90112e82be7bdc3c6f8ecb  stage-settings.test.tsx.snap
```

共 21 份:`pages` 16 份(13 條測試,「StageView 還沒到」那條四頁各一份)、另外 5 份是操作到一半的畫面(S4 輸入不合法、M3 全部釋放的確認、P3 移除的確認、C5 離開前的詢問、C3b 九宮格只剩一格)。

之後有人在面板加東西而改到畫出來的 HTML 時,基準會變紅,這是預期的:確認差異是要的之後用 `npx vitest run test/panels/render -u` 更新。

## 反向檢查

都在 repo 外、與 worktree 內容相同的副本上做(`diff -rq` 確認相同),跑完副本還原;worktree 沒有被改過。

### 拆之前:舊 `App.tsx` 的 37 個事件處理

37 個都有測試變紅,沒有漏網的。行號:309、325、418、471、481、498、519、528、648、692、755、777、879、886、913、929、1030、1069、1239、1261、1291、1329、1362、1384、1405、1437、1485、1495、1530、1598、1618、1637、1708、1719、1736、1775、1853。逐行「被哪個測試抓到」的明細在被清掉的暫存檔裡,沒有留下來;拆完之後的那一次(下表)有明細。

### 拆完之後:13 個畫面檔的 44 個事件處理(T7)

44 個都有測試變紅。多的 7 個都在角色編輯表單:控制項抽成元件後,原本直接接在元素上的 11 個,變成表單裡 12 個轉手加 `fields.tsx` 裡 6 個。其他各頁的數目跟拆之前一樣。

| 檔案:行 | 事件處理 | 變紅幾條 | 第一個變紅的測試 |
|---|---|---|---|
| `App.tsx:129` | `onDraft`(草稿交給編輯頁) | 7 | C2(另有 C3、C3b、C4、C5、C7、C8) |
| `PackImport.tsx:64` | 「匯入角色包…」 | 1 | P4 |
| `PackImport.tsx:103` | 「取代」「取消」 | 1 | P4 |
| `PackList.tsx:55` | 勾選框 | 2 | P1(另有 P2) |
| `PackList.tsx:77` | 列上的按鈕 | 1 | P3 |
| `PackList.tsx:179` | 包的「上場」 | 1 | P1 |
| `PackList.tsx:186` | 包的「匯出…」「移除…」 | 1 | P3 |
| `PackList.tsx:213` | 移除確認的按鈕 | 1 | P3 |
| `PackList.tsx:229` | 角色的「加入池子」 | 1 | P2 |
| `SessionToolbarField.tsx:42` | 「全部釋放」 | 1 | M3 |
| `SessionToolbarField.tsx:52` | 「全部顯示」 | 1 | M4 |
| `SessionToolbarField.tsx:69` | 「鎖定展示」開關 | 1 | M4 |
| `SessionToolbarField.tsx:90` | 確認裡的「全部釋放」 | 1 | M3 |
| `SessionToolbarField.tsx:99` | 確認裡的「取消」 | 1 | M3 |
| `Sessions.tsx:139` | 一列的鎖定勾選 | 1 | M2 |
| `Sessions.tsx:183` | 一列的「釋放」 | 1 | M1 |
| `StageSettings.tsx:58` | 選螢幕 | 2 | S1 |
| `TimingSettings.tsx:56` | 計時的「儲存」 | 2 | S3 |
| `TimingSettings.tsx:72` | 計時欄位輸入 | 2 | S3 |
| `character/CharacterEdit.tsx:75` | 離開詢問的「放棄」 | 1 | C5 |
| `character/CharacterEdit.tsx:86` | 離開詢問的「留下」 | 1 | C5 |
| `character/CharacterEdit.tsx:103` | 選角色 | 2 | C1 |
| `character/CharacterEdit.tsx:142` | `onDraft`(草稿交給表單) | 7 | C2 |
| `character/CharacterEditForm.tsx:140` | 「大小」 | 4 | C2 |
| `character/CharacterEditForm.tsx:155` | 固定參數的勾選 | 1 | C3 |
| `character/CharacterEditForm.tsx:165` | 偏好區域 | 2 | C3 |
| `character/CharacterEditForm.tsx:186` | 固定參數的單選 | 1 | C3 |
| `character/CharacterEditForm.tsx:213` | 包參數的勾選 | 1 | C4 |
| `character/CharacterEditForm.tsx:230` | 包參數的滑桿 | 1 | C4 |
| `character/CharacterEditForm.tsx:240` | 包參數的下拉 | 1 | C4 |
| `character/CharacterEditForm.tsx:261` | 包參數的素材單選 | 1 | C4 |
| `character/CharacterEditForm.tsx:276` | 表單的「儲存」 | 4 | C2 |
| `character/CharacterEditForm.tsx:283` | 固定參數的「還原預設」 | 1 | C3 |
| `character/CharacterEditForm.tsx:300` | 包參數的「還原預設」 | 1 | C4 |
| `character/CharacterEditForm.tsx:315` | 「放棄修改」 | 2 | C3 |
| `character/CharacterPreviewBar.tsx:60` | 「在畫面上預覽」 | 2 | C6 |
| `character/CharacterPreviewBar.tsx:80` | 預覽的狀態下拉 | 1 | C6 |
| `character/CharacterPreviewBar.tsx:99` | 「結束預覽」 | 1 | C6 |
| `character/fields.tsx:82` | 勾選控制項 | 2 | C3 |
| `character/fields.tsx:135` | 滑桿控制項 | 5 | C2 |
| `character/fields.tsx:206` | 單選控制項 | 2 | C3 |
| `character/fields.tsx:259` | 九宮格的格子 | 2 | C3 |
| `character/fields.tsx:300` | 下拉控制項 | 1 | C4 |
| `character/fields.tsx:350` | 「還原預設」按鈕 | 2 | C3 |

### 共用骨架 `one-at-a-time.ts`(T8 的測試抓不抓得到)

| 改壞的方式 | 變紅幾條 |
|---|---|
| 不擋第二次 `run` | 1 |
| `busy` 不設成 `true` | 1 |
| 不呼叫 `begin` | 6 |
| 不呼叫 `send` | 7 |
| 不呼叫 `failed` | 3 |
| 記錄的字串改掉 | 2 |
| 不記錄錯誤 | 2 |
| 記錄錯誤丟例外時不接住 | 1 |
| 結束後 `busy` 不放開 | 4 |
| 不呼叫 `end` | 6 |
| `end` 丟例外時不接住 | 1 |
| `busy` 永遠回報 `false` | 1 |

### 相依規則(T12)

把三條規則逐一從設定檔拿掉,`guard-rules.test.ts` 都變紅:`panels-logic-no-react` 3 條、`panels-logic-not-to-views` 2 條、`src-not-to-character-edit-barrel` 2 條。

## 拆完的檔案大小

`src/panels/`:`App.tsx` 143、`panel-status.tsx` 105、`StageSettings.tsx` 80、`TimingSettings.tsx` 122、`Sessions.tsx` 218、`SessionToolbarField.tsx` 110、`Packs.tsx` 29、`PackList.tsx` 282、`PackImport.tsx` 120、`one-at-a-time.ts` 80、`character-edit.ts` 130。

`src/panels/character/`:`CharacterEdit.tsx` 149、`CharacterEditForm.tsx` 342、`CharacterPreviewBar.tsx` 115、`fields.tsx` 356、`texts.ts` 92、`characters.ts` 80、`draft.ts` 221、`values.ts` 316、`field-views.ts` 397、`view.ts` 307、`navigation.ts` 104、`save.ts` 108、`preview.ts` 255。

既有 5 個邏輯檔(位置不動,只有送出那一段改寫):`display-options.ts` 228 → 233、`timing-fields.ts` 316 → 308、`pack-import.ts` 507 → 498、`pack-list.ts` 733 → 721、`session-rows.ts` 619 → 617。

## 看得到的行為有沒有變

設計上不變:畫面、文字、IPC 通道、存檔格式、角色包 API 都沒有改。依據:21 份畫面基準在每一步之後逐字相同;面板打包出來的 CSS 逐位元相同;`src/shared`、`src/main`、`src/preload`、`src/overlay`、`src/sandbox`、`src/panels/index.css` 沒有 diff。

唯一刻意改的行為在 `display-options.ts`(規格 R4、計畫任務 5 已寫明),平常操作看不出來:頁面或錯誤紀錄自己丟例外時,選螢幕這個動作以前會卡在「送出中」、之後的選擇全部被忽略;現在照樣把結果交給頁面,下一次選擇照常送出。

## 跟計畫的出入

| 計畫寫的 | 實際 | 原因 |
|---|---|---|
| 任務 2 要新加 `export` 的型別有 `EditableValue`、`Saved`、`Shown`、`SavedParam`、`ShownParam` | 只加 `ShownParam` | 另外四個沒有別的檔用到名字,不需要匯出 |
| 任務 1 / T1 的基準「共 13 份」 | 13 條測試、16 份 | 「StageView 還沒到」那一條四頁各錄一份 |
| T3 ~ T6 只列斷言 | 另外多錄 5 份操作到一半的畫面(S4、M3、P3、C5、C3b);C4 多一步還原 | 任務 4 會改寫這些分支(提示、停用的格子、「未儲存」標記),只靠斷言看不到整段 HTML 有沒有變 |
| 任務 3:兩個 e2e 檔 5 處註解 | 改 4 處 | `character-edit.spec.ts:108` 講的 `data-page` 仍在 `App.tsx`,不用改(計畫同一段也寫了) |
| 任務 7:反向檢查在 worktree 裡改檔、跑完還原 | 在 repo 外的相同副本上做 | 中途被打斷也不會留下改壞的檔 |
| 任務 7:延後清單寫明已處理的 53、161、206、209、251、254、341、347 行與 386 行的一項;新延後 1 筆 | 加 6 項:已處理或部分處理 4 項(原第 18、54、116、129 項),新延後 2 項 | 主線 12/24 已把清單整理過(`761c70e`):206、209、251、254、347 行被歸為原第 18、116 項的重複;341 行(原第 114 項)已標為已解決。所以照整理後的編號寫。多的 1 筆是渲染測試還沒涵蓋的畫面 |
| 沒有寫 | 多做兩項檢查:面板的正式建置(拆前、拆後)、敏感內容預掃 | 讓使用者跑 e2e 與提交之前先擋掉會白跑的情況 |
| 計畫的可行性試驗與任務 1:「happy-dom 不會自己發 `hashchange`,測試工具自己發一次」(規格的試驗紀錄也這樣寫) | 這個前提是錯的。happy-dom 21.0.4 會發,只是用計時器晚一點發(`node_modules/happy-dom/lib/location/Location.js` 的 `setURL`)。測試工具改成等它發完,不再自己發 | 審查發現(B1、A5)。見「審查的發現與處理」 |
| 任務 1:`domText` 會在輸入欄位後面加 `:value`、`:checked`、`:disabled` | 加的是 `:value`、`:checked`、`:focus`,沒有 `:disabled` | `disabled` 本來就是屬性,會印在那一行;另有 `isDisabled()` 判斷「在停用的 fieldset 裡」。沒有少驗到東西 |
| 任務 1:基準寫在 `__snapshots__/pages.test.tsx.snap` | 基準檔有 5 個(`pages` 16 份,`character-edit` 2 份,`packs`、`sessions`、`stage-settings` 各 1 份) | 多錄的 5 份操作到一半的畫面各自寫在自己的測試檔旁邊。提交時 5 個都要加 |
| 規格與計畫:`happy-dom` 是 MIT | `happy-dom` 本身是 MIT;它帶進來的 5 個套件裡,`entities` 7.0.1 是 BSD-2-Clause,其餘 4 個是 MIT | 審查發現(B5、A8)。6 個都只在開發時用(`package-lock.json` 標 `dev: true`),不會打包進 app |
| 測試計畫 T2 ~ T6 的清單 | 審查後多 4 條:`harness.test.tsx` 的「網址片段每改一次只通知一次」、S5、P5、C9;相依規則的假專案多一個子資料夾的檔與 3 列 | 見「審查的發現與處理」 |
| 影響檔案清單沒有 `playwright.config.ts`、`scripts/preview/playwright.config.ts` | 各改一處註解(「vitest 只收 `*.test.ts`」改成也收 `*.test.tsx`) | 審查發現(A7):`vitest.config.mts` 改了之後這兩句話不對了 |

## 已知限制(計畫〈已知限制〉照舊成立)

- 基準錄的是拆之前的畫面,拆之前就有的畫面問題會原樣留下。
- 各頁「沒有 preload 就停用控制項」的分支從 `App` 走不到,渲染測試不涵蓋。
- 渲染測試不包 `StrictMode`。
- `character-edit.ts` 轉出口留到 `test/panels/character-edit.test.ts` 另外拆掉為止(已記進延後清單)。
- 渲染測試還有抓不到的接線,清單在「還抓不到的改動」(已記進延後清單)。12/24 這裡列的「匯出中…」與計時區的「沒存到」,審查後已補上測試。
- happy-dom 驗不到版面、樣式、焦點;原本這些由 e2e 與看成品負責。12/30 使用者決定本機 e2e 與看成品都不做,所以這次沒有人在 macOS 上看過版面、樣式、焦點;會跑到真的 app 的只有 push 之後 Windows CI 的 e2e。已記進延後清單。
- 渲染測試在 Windows 上還沒跑過(CI 只跑 Windows,本機是 macOS),要等 CI。

## 跟其他線重疊的檔(合併時要注意;12/29 只讀地查過各 worktree)

| 檔 | 誰也在改 | 會不會撞 |
|---|---|---|
| `.dependency-cruiser.cjs`、`test/tooling/guard-rules.test.ts` | D8(第 6 項)加一條 `overlay-world-not-to-renderer` | 位置隔著至少一行沒改的內容,預期可以自動合併。合併後要重跑 `npx vitest run test/tooling/guard-rules.test.ts` 與 `npm run depcruise` |
| `CODEMAP.md` | D8、第 8 項 | 產生的檔。衝突時不手解,重跑 `npm run codemap` |
| `package.json`、`package-lock.json` | 第 8 項改 `version`、`author`、scripts | 不同區塊。我只加開發用套件,第 8 項的筆記寫明這種情況不用重新產生授權清單 |
| `deferred-work.md` | 每條線都在檔尾加 | 設了 union 合併,兩邊加的都會留下 |
| `src/panels/App.tsx` | A9(第 3 項)只在使用者選「面板固定一行說明」時才會動 | 12/29 它的 worktree 沒有動到 `src/panels`。之後若加了,後合併的一方要更新渲染基準(整頁基準包含導覽列) |

## 看成品(Phase 4 的關卡,2026-12-29)

- 使用者回覆「方向對」。
- **沒有實際看過。** 依據:app 的運行紀錄(`userData/logs/`)最後一個檔是 `2026-12-24-14.log`,12/25 之後沒有任何紀錄;這個 worktree 沒有 `.vite/`(`npm start` 會建立),也沒有從這裡啟動的 app 在跑。
- 12/29 晚上在回報裡講了一次,請他選「再看一次」或「直接過」。
- **12/30 使用者選「直接過」。** 所以這一項的結果是「沒有實際看過」,不是「已看過」。
- 12/30 稍後主對話轉達使用者的決定:所有線都先不跑本機 e2e、也不試跑。這條線因此不再請他跑 `npm run e2e`、`npm start`、`npm run preview`。

## Phase 5:審查與完整測試(2026-12-29)

### 規格 → 程式

| 規格 | 實作在哪 | 對得上嗎 |
|---|---|---|
| R1 `App.tsx` 只留外框,各頁搬到自己的檔 | `src/panels/App.tsx`(143 行):`useHashTarget` 54、`App` 60、離開詢問 67、預覽同步的兩個 effect 73 與 90、導覽 98、頁面 113、狀態列 138-139。各頁:`StageSettings.tsx:24`、`TimingSettings.tsx:26`、`Sessions.tsx:47`、`SessionToolbarField.tsx:25`、`Packs.tsx:13`、`PackList.tsx:102`、`PackImport.tsx:27`、`panel-status.tsx:28,69,99`、`character/CharacterEdit.tsx:33`、`character/CharacterEditForm.tsx:62`、`character/CharacterPreviewBar.tsx:30`、`character/fields.tsx:58-320`。新檔最大 397 行 | 對得上 |
| R2 `character-edit.ts` 依工作拆開,原檔只剩轉出口 | `src/panels/character/` 的 9 個 `.ts`(80 ~ 397 行);`src/panels/character-edit.ts:1-130` 只有 `export … from` | 對得上 |
| R3 畫面與行為不變 | `git diff --stat test`:既有檔只有 4 個有 diff(2 個 e2e 檔只改註解、`display-options.test.ts` 只有新增、`guard-rules.test.ts` 是計畫任務 6 寫明的改動);不該動的資料夾 `git status` 0 行;21 份基準 sha256 相同;逐字比對(見下) | 對得上;本機 e2e 沒有跑(12/30 使用者決定) |
| R4 八份送出邏輯共用骨架 | `src/panels/one-at-a-time.ts:45-80`;使用處 `display-options.ts:171,179`、`timing-fields.ts:268,283`、`pack-import.ts:461,469`、`pack-list.ts:358,363` 與 `630,650`、`session-rows.ts:513,532`、`character/save.ts:72,83`、`character/preview.ts:218,226` | 對得上 |
| R5 面板渲染測試 | 四頁都畫出來:`test/panels/render/pages.test.tsx`(16 份基準);每組控制項的接線:`frame`、`stage-settings`、`sessions`、`packs`、`character-edit` 五個 `.test.tsx`(審查後共 48 條,含測試工具自己的 6 條);拿掉接線就變紅:反向檢查 44 個,12/29 修完後重跑仍是 44 個 | 對得上 |
| R6 相依規則、`CODEMAP.md`、`where-to-look.md` | `.dependency-cruiser.cjs:138,146,154`;`test/tooling/guard-rules.test.ts:255-257`(名稱)、`373-389`(假專案,含審查後加的子資料夾)、`501-535`(違反表);`CODEMAP.md` 重新產生;`where-to-look.md:11` | 對得上 |
| R7 全部檢查通過 | 見「全套檢查」 | 我能跑的都過;本機 e2e 沒有跑(12/30 使用者決定) |
| 同時發生的四種情況都維持 | 一次只送一個:`one-at-a-time.test.ts` 與各頁「回覆前停用」(S1、S3、M1、P1,審查後補上角色編輯的 C9);離開前先問:C5;預覽中草稿送給 main:C7;換角色不帶狀態:C8 | 對得上 |

### 程式 → 規格

- 新增的 IPC 通道:0。新增的設定欄位:0。`src/shared`、`src/main`、`src/preload` 沒有 diff。
- 新增的對外名稱:41 個(repo 外的腳本用 TypeScript 的剖析器列出 `src/panels` 現在與 `HEAD` 的匯出,相減)。全部對得回計畫:任務 2 的 17 個(原本私有、跨檔要用的函式與型別)、任務 3 的 15 個(各頁元件、`useVersionLine`、`useStageView`、`Status`、`LOCKING_NOTE_ID`、`DraftUpdate`)、任務 4 的 6 個控制項、任務 5 的 3 個(`OneAtATimeSteps`、`OneAtATime`、`createOneAtATime`)。
- 每個新名稱都有別的檔在用,只有 `OneAtATime` 例外:它是 `createOneAtATime` 回傳值的型別,計畫的程式碼裡就有。
- `HEAD` 有的匯出名稱,現在一個都沒少。
- 多做的:沒有。

### 逐字比對(12/29 重寫腳本重跑)

拆之前兩個大檔的每個最外層宣告(153 個敘述),到現在的 `src/panels` 找同名的宣告,逐個語法單位比對程式與它的說明註解;只忽略開頭的 `export` 與格式化工具加的行尾逗號。

| 結果 | 數量 |
|---|---|
| 程式與說明註解都相同 | 150 |
| 程式不同 | 3:`CharacterEditForm`(任務 4)、`createCharacterEditActions` 與 `createCharacterPreviewActions`(任務 5),都是計畫內的改寫 |
| 只有說明註解不同 | 0 |
| 找不到 | 0 |

12/24 那次記的是 157 個,這次是 153 個:兩支腳本切「一個宣告」的方式不同(這次以敘述為單位),涵蓋的內容相同。`saveErrorText` 在 `character/save.ts` 與 `timing-fields.ts` 各有一份,拆之前就是這樣(`HEAD` 的 `character-edit.ts:1398` 與 `timing-fields.ts:217`)。

### 自己檢查

| 項目 | 結果 |
|---|---|
| 沒有 `TODO`、除錯輸出、被註解掉的舊程式、被略過的測試 | 改動與新檔裡搜尋 `TODO`、`FIXME`、`console.log`、`debugger`、`.only(`、`.skip`:0 筆 |
| IPC 失敗時畫面有反應 | 行為沒改。測試:M1(被拒 → 錯誤區)、S2、S4、P4、C6;F3(StageView 取不到 → 狀態列顯示錯誤、頁面保留上一份) |
| 丟出例外後旗標會復原 | `one-at-a-time.ts:69-71` 的 `finally`;`display-options` 原本缺的也補上了(T9) |
| 舊的設定檔和已匯入的角色包還能用 | 沒有動存檔格式(`src/shared`、`src/main` 沒有 diff) |
| 角色包 API | 沒動(`src/shared/pack-api`、`docs/` 沒有 diff) |
| 新套件都同意過 | `happy-dom` 21.0.4 與它帶進來的 5 個套件,2026-12-24 使用者同意。來源都是 npm 官方倉庫,沒有安裝腳本;`npm ls --depth=0` exit 0 |
| 沒有金鑰、個人路徑、真實角色或作品名稱 | 用 repo 的規則預掃 61 個檔:沒有發現;修完後重掃 63 個檔、21,732 行:沒有發現 |
| `review-patterns.md` 的舊錯沒有重犯 | RP-05(例外後旗標沒復原):這次修掉 `display-options` 的那一個。RP-14(接線沒有測試):這次補上。RP-17(新規則要有反向測試):三條都有,拿掉規則測試會變紅。RP-25、RP-26(註解與文件要跟著改):搜尋 `App.tsx`、`character-edit` 的說明,只剩 1 處仍然正確的;延後清單已補。RP-21(Windows 靠推測):渲染測試在 Windows 上的結果要等 CI |

### 審查(兩個子代理,只讀)

同時派出,只給規格與計畫的路徑、改動範圍,不給結論;規定不讀這份報告、不改任何檔,實驗只在 repo 外的暫存資料夾做。

| 誰 | 看什麼 | 結果 |
|---|---|---|
| 審查 A | 正確性:搬移有沒有漏、改寫前後行為、測試抓不抓得到 | 嚴重 0、高 0、中 0、低 8 |
| 審查 B | 接縫與安全:送出邏輯的時序、打包、套件、合併 | 嚴重 0、高 0、中 1、低 4 |

審查沒有動到 repo:審查前後 `git status --short` 都是 34 行、逐行相同;審查前留下的 415 個檔的 sha256(`src/`、`test/` 與設定檔)全部相同;5 個基準檔相同。

兩邊都獨立確認的事:新的渲染測試連同現有基準拿去跑拆之前的 `src/`,44 條全過(基準確實是舊畫面);44 個事件處理逐一換成空的都有測試變紅;轉出口 91 個名稱相同;搬移的宣告沒有缺、沒有重複,內容不同的只有計畫內的 3 個。

### 審查的發現與處理

每一項我都回到程式或用實驗查證過才處理。兩邊重複的併成一項。

| # | 來源 | 等級 | 發現 | 查證 | 處理 |
|---|---|---|---|---|---|
| 1 | B1、A5 | 中 | 測試工具以為 happy-dom 不會自己發 `hashchange`,其實會,而且是用計時器晚一點發。結果:每次換頁頁面收到兩次通知;上一個測試清場留下的通知會帶到下一個測試 | 是真的。`node_modules/happy-dom/lib/location/Location.js:249-259`。在副本用舊工具跑新加的測試,頁面聽到的是 `['#/settings', '#/packs', '#/packs']`。現有 44 條不受影響(頁面讀的是當下的網址片段,重複通知結果相同;連跑 3 次沒有 act 警告),但之後有人寫「還沒通知前頁面不變」的斷言會時過時不過 | 已修。`harness.tsx`:新的 `domSettled`(169)等 happy-dom 把事做完,`setHash`(182)改網址片段後等它發完;`showPanel`、`showPage`、`closePanel` 都走 `setHash`,`hashChanged`(260)只等不發。檔頭改正,並寫明清場靠 vitest 每個測試檔各載入一次這個模組。加一條測試釘住:`harness.test.tsx:122`(每改一次只通知一次、之後不會再來) |
| 2 | B2、A6 | 低 | 三條新相依規則的假專案只有 `src/panels/` 第一層的檔,規則被改成只管第一層測試也不會紅;另外規則只認 `.ts`、`.tsx` | 前半是真的:邏輯檔有 9 個在 `character/`。後半是理論上的洞:`src/` 沒有 `.mts`、`.js`、`.jsx` | 修前半:假專案加 `src/panels/character/logic.ts` 與 `view-target.tsx`(`guard-rules.test.ts:383-389`),違反表加 3 列(`521-535`)。後半不處理 |
| 3 | A1 | 低(計畫的缺口) | 計畫的對照表寫「T3 ~ T6 每組的『回覆前停用』」,角色編輯(T6)卻沒有 | 是真的:把表單的 `state.saving` 或預覽列的 `state.sending` 拿掉,原本 44 條都過 | 補 C9(`character-edit.test.tsx:421`):儲存送出後表單整組停用、預覽列不受影響;預覽列送出後三個控制項停用;回覆後恢復 |
| 4 | A3 | 低(規格的缺口) | 規格把原第 70、85 項列為這次處理,但計時區的「沒存到」、「匯出中…」與匯出中每列停用沒有測試 | 是真的。12/24 我記進了延後清單,帳沒有錯,但跟規格的表對不上 | 補 S5(`stage-settings.test.tsx:216`)、P5(`packs.test.tsx:168`) |
| 5 | A3、A2 | 低 | 延後清單「還沒涵蓋的畫面」漏列很多;角色編輯儲存被拒、沒存到、改欄位後收起結果都沒有渲染測試 | 是真的,見「還抓不到的改動」 | 不補測試(計畫沒有列,等級低)。延後清單最後一筆改寫成今天查到的清單 |
| 6 | A4 | 低 | 改寫過的送出邏輯有兩行沒有測試釘住:預覽請求 reject 時的通用錯誤文字、`session-rows.ts` 送出中把 `sending` 存回狀態 | 是真的。兩段我逐行對過拆之前的程式(`git show HEAD:src/panels/character-edit.ts`),行為相同;拆之前同樣沒有這兩條測試 | 不補(低)。記在延後清單同一筆 |
| 7 | A7 | 低 | 四處文字跟實作對不上 | 都是真的 | 兩個 Playwright 設定檔的註解改了;`one-at-a-time.ts` 把「不會 reject」的範圍寫清楚(`failed` 自己丟例外不在內,跟拆之前一樣),只改註解;計畫裡 `domText` 的 `:disabled` 記在「跟計畫的出入」 |
| 8 | B3 | 低 | 基準檔有 5 個、都還沒進 git;本機不設 `CI` 時,缺的基準會被直接寫出來而不是失敗 | 是真的(vitest 的預設;CI 上會失敗) | 提交指令 5 個都列。其餘不處理 |
| 9 | B4 | 低 | 合併時有三處別人也在改 | 跟我 12/29 查的結論相同 | 交付時處理,見「跟其他線重疊的檔」 |
| 10 | B5、A8 | 低 | 新增的 6 個套件裡 `entities` 是 BSD-2-Clause,規格只寫 MIT | 是真的(`node_modules/entities/package.json`) | 記在「跟計畫的出入」,並回報使用者。只在開發時用,不進安裝檔 |

修正的範圍:測試、測試工具、註解、文件。`src/` 只有 `one-at-a-time.ts` 的三段註解有改,程式一行都沒動,所以看得到的行為沒有變,不用回 Phase 4。沒有嚴重或高的修正,不用請原審查複查。

修正途中的一次失敗:加完 P5 後 `npm run lint` exit 1(`test/panels/render/packs.test.tsx` 格式不符)。原因是我把一個運算式手動折成三行,專案的格式化工具要它在一行。用 `npx oxfmt` 整理那個檔後 exit 0。

### 修完之後的反向檢查(12/29)

在 repo 外、同步成修完內容的副本上做,跑完副本與 worktree 逐檔相同。改壞用的腳本是審查 A 留下的(我讀過:只肯改暫存資料夾裡的檔,每個改動跑一次測試後還原)。

| 改壞什麼 | 跑哪些測試 | 幾個 | 有測試變紅 | 沒變紅 |
|---|---|---|---|---|
| 事件處理換成空的 | `test/panels/render` | 44 | 44 | 0 |
| `disabled` 改成永遠不停用 | `test/panels/render` | 26 | 21 | 5 |
| 審查 A 列的畫面接線 | `test/panels/render` | 73 | 56 | 17 |
| 共用骨架與 8 個送出點 | `test/panels` | 31 | 26 | 5 |
| 三條相依規則 | `test/tooling/guard-rules.test.ts` | 7 | 5 | 2 |

針對這次修正的幾個:

- 把表單的 `state.saving`、預覽列的 `state.sending`、預覽列兩個 `disabled` 拿掉:C9 變紅(修之前都不會紅)。
- 計時區把「沒存到」畫成「已儲存」:只有 S5 變紅。「匯出中」沒有傳給每列的按鈕,或沒有傳給狀態列(另外加的 2 個改動):只有 P5 變紅。
- 規則改成只管 `src/panels/` 第一層(兩條):`guard-rules.test.ts` 變紅(修之前不會紅)。
- 把舊的測試工具放回去:`harness.test.tsx` 新加的那一條變紅。

### 還抓不到的改動

改壞之後測試仍然全過的,全部列在這裡,也記進延後清單(等級低)。

畫面接線(`test/panels/render`):

- `App.tsx`:過期的草稿丟掉(`dropDraft` 那個 effect)。
- `panel-status.tsx`:版本請求 reject;卸載之後才到的版本回覆;訂閱 StageView 時丟例外。
- `character/CharacterEditForm.tsx`:儲存被拒的錯誤區(`role`、樣式)、「沒存到」的樣式;改固定欄位、改角色包參數、放棄修改之後收起上次的結果;放棄修改只丟這個角色的草稿;送出時的 `preventDefault`。
- `PackList.tsx`:列操作的錯誤區、勾選的錯誤區、勾選的「沒存到」提示。
- `PackImport.tsx`:匯入區不知道送出中;確認區按鈕的停用。
- `SessionToolbarField.tsx`:鎖定展示開關的停用、確認區兩顆鈕的停用、開關不跟著 StageView。`Sessions.tsx`:每列鎖定勾選框的停用。

邏輯(`test/panels`):

- `session-rows.ts`:送出中沒有把 `sending` 存回狀態。
- `character/preview.ts`:預覽請求 reject 時沒有通用錯誤文字。
- `pack-import.ts`:記錄被拒的回覆時丟例外,通用錯誤文字蓋掉被拒的文字。
- 另外兩個是行為沒有差別的改動,本來就抓不到:骨架裡 `busy` 改在 `begin` 之後才設(只有頁面在收到「送出中」的當下又同步送一次才有差別,面板不會這樣做);計時區先算 patch 再檢查忙不忙。

規則(`guard-rules.test.ts`):

- `src-not-to-character-edit-barrel` 改成只管 `src/panels/` 底下:假專案沒有面板以外的檔去 import 那個轉出口。
- `panels-logic-no-react` 的嚴重度改成警告:這個測試檔對每條規則都不驗嚴重度。

### 全套檢查

| 指令 | 審查前(12/29) | 修完之後(12/29) |
|---|---|---|
| `npm run codemap` | `CODEMAP.md written (224 files)` | 同左,內容沒變 |
| `npm run typecheck` | exit 0 | exit 0 |
| `npm run lint` | exit 0 | exit 0 |
| `CI=true npx vitest run --reporter=dot` | 147 檔通過、1 檔略過;6,849 通過、2 略過;11.15 秒 | 147 檔通過、1 檔略過;**6,856 通過、2 略過**;11.01 秒;log 裡沒有 act 警告 |
| `npm run depcruise` | 0 違反(427 modules、2,397 dependencies) | 0 違反(427 modules、2,401 dependencies) |
| `npm run codemap:check` | exit 0 | exit 0 |
| 5 個基準檔的 sha256 | 與凍結時相同 | 與凍結時相同 |

6,856 = 原有 6,788 + 渲染 48 + 共用骨架 7 + 畫布螢幕 3 + 相依規則 10。

本機 e2e 沒有跑:12/30 使用者決定所有線都先不跑(主對話轉達)。push 之後由 Windows CI 的 e2e 驗。

### 預先確認:接上 `main` 之後(12/29,在 repo 外的副本)

`main` 在這個分支的基準之後多了 3 個 commit(`eb61e60`、`761c70e`、`b62060a`),改到 14 個檔,跟我沒提交的改動只重疊 `CODEMAP.md` 與 `deferred-work.md`。在 repo 外組出接上之後的樣子(我的工作目錄加上那 14 個檔在 `main` 的內容;`CODEMAP.md` 重新產生;延後清單在 `main` 的檔尾接上我的 6 筆),跑同一套檢查:

| 指令 | 結果 |
|---|---|
| `npm run codemap` | `CODEMAP.md written (226 files)`,比現在多 `test/helpers/nfr1-latency.ts`、`synthetic-sessions.ts` 兩列 |
| `npm run typecheck`、`npm run lint` | exit 0 |
| `CI=true npx vitest run --reporter=dot` | 148 檔通過、1 檔略過;6,908 通過、2 略過(6,856 + 第 4 項的 52) |
| `npm run depcruise` | 只報出 4 筆假違反:副本的 `node_modules` 是連結,`electron` 的路徑落在副本外面。沒接 `main` 的副本報出一模一樣的 4 筆,而 worktree 本身是 0 違反,所以跟接上 `main` 無關 |
| 5 個基準檔 | 相同 |

這只是預演,不是結果:真的接上之後要在 worktree 重跑一次。

## 接上 `main`:第二次(2026-12-30)

- 14:27 使用者跑了 `git merge --ff-only b62060a`,成功(14 個檔)。我重新產生 `CODEMAP.md`(226 files,跟預演的副本逐位元相同)、把 7 筆接回延後清單檔尾。
- 同一時間(14:26)第 6 項(D8)的 commit `9304de7` 進了 `main`,改 38 個檔,其中 5 個我也改過:`.dependency-cruiser.cjs`、`test/tooling/guard-rules.test.ts`、`CODEMAP.md`、`deferred-work.md`、`review-patterns.md`。有沒提交的重疊改動時 git 不讓快轉,所以照第一次的做法再來一次:先備好合併後的內容,把這 5 個檔還原,請使用者快轉到 `9304de7`,再放回去。

5 個檔的合併方式(都在 repo 外做,只讀取 git):

| 檔 | 做法 | 怎麼確認是對的 |
|---|---|---|
| `.dependency-cruiser.cjs` | `main` 的版本,在 `react-only-in-panels` 後面插入我的三條規則(跟原本的相對位置相同) | 跟 `main` 比:只多我原本加的那 24 行;跟我的版本比:只多 D8 加的那 8 行。設定檔載入得了,共 23 條規則 |
| `test/tooling/guard-rules.test.ts` | 把 D8 的改動套到我的版本,另外反過來把我的改動套到 `main` 的版本,兩個結果逐位元相同(733 行 = 667 + 50 + 16) | 跟 `main` 比:增 52、刪 2,正是我原本的改動;跟我的版本比:增 16,正是 D8 的改動。副本上 100 條全過(我的 97 加 D8 的 3) |
| `deferred-work.md`、`review-patterns.md` | `main` 的內容,檔尾接上我的 21 行、1 行 | 延後清單 56 項變 63 項 |
| `CODEMAP.md` | 重新產生 | `codemap:check` 通過(233 files) |

這裡踩到一個坑:macOS 內建的 `diff3 -m` 合併 `guard-rules.test.ts` 時沒有回報衝突(exit 0、沒有衝突標記),結果卻是錯的:規則清單少了 `'react-only-in-panels'` 一行,後面還重複了一段(763 行,應該是 733 行)。靠行數與「跟兩邊各比一次」才發現,沒有採用它的結果。`.dependency-cruiser.cjs` 它則回報衝突(兩邊都在同一條規則的前後插入區塊),真的用 `git merge` 也會停在這裡。

副本(`9304de7` 加上我的改動)上的檢查,12/30 跑的:

| 指令 | 結果 |
|---|---|
| `npm run codemap` | `CODEMAP.md written (233 files)` |
| `npm run typecheck`、`npm run lint` | exit 0 |
| `CI=true npx vitest run --reporter=dot` | 154 檔通過、1 檔略過;6,942 通過、2 略過(`main` 的 6,874 加上我的 68);沒有 act 警告 |
| `CI=true npx vitest run test/tooling/guard-rules.test.ts` | 100 條通過 |
| `npm run depcruise` | 只有副本的連結造成的 4 筆假違反(見「預先確認」),沒有別的 |
| `npm run codemap:check` | exit 0 |
| 5 個畫面基準檔 | sha256 與凍結時相同 |

14:35 使用者跑了 `git merge --ff-only 9304de7`,成功(38 個檔)。我把 5 個檔放回去、重新產生 `CODEMAP.md`,逐檔跟上面預演的合併結果比對:5 個都逐位元相同。暫存的 `hold/` 與 `deferred-entries.md`(我自己建的、沒有進過 git)已刪掉。實際重跑的結果在「Phase 6」的「接上 `main` 之後的全套檢查」。

14:34 `main` 又多一個 commit `fbb1bfa`(第 6 項標記完成):只改 `sprint-status.yaml` 與第 6 項自己的兩個紀錄檔。跟這張單的改動沒有重疊;在 `test`、`scripts`、`src` 與兩個設定檔裡搜尋,沒有任何測試或腳本讀這三個檔,`CODEMAP.md` 也不列紀錄檔。所以不另外重跑,快轉到 `fbb1bfa` 放在提交指令的第一條。

## Phase 6:逐條簽收(2026-12-30)

重新讀過 `spec-v1.md` 與這份報告。下面的指令都是 12/30 在 worktree 實際跑的。「這次不做」「不能被改到的東西」「延後清單」三張表在接上 `main` 之前核對過一次,接上之後(14:36)又跑一次,結果相同。

### 接上 `main` 之後的全套檢查(12/30 14:36,worktree:`9304de7` 加上這張單的改動)

| 指令 | 結果 |
|---|---|
| `npm run codemap` | `CODEMAP.md written (233 files)` |
| `npm run codemap:check` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0(433 個檔格式正確) |
| `CI=true npx vitest run --reporter=dot` | exit 0;154 檔通過、1 檔略過;**6,942 通過、2 略過**;11.37 秒;沒有 act 警告 |
| `npm run depcruise` | exit 0;`no dependency violations found (444 modules, 2508 dependencies cruised)` |
| 5 個畫面基準檔的 sha256 | 與凍結時相同 |
| 敏感內容預掃(repo 自己的規則) | 64 個檔、21,905 行:沒有發現 |
| e2e | **本機沒有跑**(使用者 12/30 決定) |

6,942 = `main`(`9304de7`)的 6,874 + 這張單的 68(渲染 48、共用骨架 7、畫布螢幕 3、相依規則 10)。

### 需求簽收表

| 規格編號 | 需求 | 證據 | 結果 |
|---|---|---|---|
| R1 | `App.tsx` 只留外框,各頁搬到自己的檔;`App.tsx` 250 行以內,每個新檔 500 行以內、檔頭一句話講得完 | `wc -l`:`App.tsx` 143 行;22 個新的 `src/panels` 檔最大 397 行(`character/field-views.ts`);22 個檔的第一行都是 `/**` 檔頭說明 | 通過 |
| R2 | `character-edit.ts` 依工作拆開,原檔只剩轉出口 | 用 TypeScript 剖析器數 `src/panels/character-edit.ts`(130 行):15 個 `export … from`、91 個名稱(跟拆之前一樣多)、其他敘述 0 個。內容在 `src/panels/character/` 的 9 個 `.ts` | 通過 |
| R3 | 畫面與行為不變 | 自動的部分都過:既有測試檔只有 4 個有 diff(2 個 e2e 檔只改註解;`display-options.test.ts` 只有新增;`guard-rules.test.ts` 是計畫寫明的改動),全套 6,942 通過;不該動的資料夾 `git status` 0 行;拆之前錄的 21 份畫面與拆之後逐字相同(5 個基準檔 sha256 相同)。**本機 e2e 沒有跑。成品沒有實際看過** | 沒有實際看過 |
| R4 | 八份送出邏輯共用一個骨架,對外不變 | `grep -c "createOneAtATime("`:7 個檔共 8 處(`pack-list.ts` 2 處);`CI=true npx vitest run test/panels`:15 個檔 488 條通過,其中既有的 7 個邏輯測試檔 6 個一行沒改、1 個只有新增;`one-at-a-time.test.ts` 7 條通過 | 通過 |
| R5 | 補面板渲染測試:每頁至少一個測試真的畫出來;每組控制項的主路徑有「拿掉接線就變紅」的測試 | `CI=true npx vitest run test/panels/render`:7 個檔 48 條通過;四頁都畫出來(`pages.test.tsx`,16 份基準);44 個事件處理逐一換成空的,每個都有測試變紅(12/29 修完後重跑,見「修完之後的反向檢查」) | 通過 |
| R6 | 相依規則、`CODEMAP.md`、`where-to-look.md` 跟著更新 | `guard-rules.test.ts` 100 條通過(這張單 10 條、第 6 項 3 條);三條新規則逐一拿掉,測試都變紅(T12);`npm run depcruise` 0 違反;`npm run codemap:check` exit 0;`where-to-look.md:11` 已改 | 通過 |
| R7 | 全部檢查通過 | 我跑的 5 項(`typecheck`、`lint`、`depcruise`、`codemap:check`、`vitest`)都通過,見上表。**`e2e` 本機沒有跑** | e2e 那一項無法驗證(使用者決定不跑);其餘通過 |

### 關卡 6

- [x] 每條需求都有結果和證據。
- [x] 沒有「不通過」。
- [x] 「沒有實際看過」(R3)與「無法驗證」(R7 的 e2e)使用者都知道,而且是他自己決定的:看成品 12/30 選「直接過」;本機 e2e 12/30 決定所有線都先不跑(主對話轉達)。push 之後 Windows CI 的 e2e 仍是完成的門檻。

### 使用者決定不驗的兩件事(12/30)

- **沒有實際看過**:使用者選「直接過」(見「看成品」)。
- **本機 e2e 沒有跑**:使用者決定所有線都先不跑本機 e2e、也不試跑(主對話轉達)。push 之後 Windows CI 的 e2e 仍是完成的門檻。

這兩項在簽收表裡照實寫,不寫通過。延後清單檔尾第 7 筆寫明之後要補什麼。

### 「這次不做」有沒有動到

| 規格寫的 | 查證 | 結果 |
|---|---|---|
| 不改畫面、文字、樣式、IPC 通道、存檔格式、角色包 API | `git status --short -- src/shared src/main src/preload src/overlay src/sandbox src/panels/index.css src/panels/main.tsx src/panels/index.html src/panels/env.d.ts docs`:0 行;5 個畫面基準檔的 sha256 與凍結時相同 | 沒動 |
| 不拆 `test/panels/character-edit.test.ts` | `git diff --quiet -- test/panels/character-edit.test.ts`:沒有 diff | 沒動 |
| 不搬既有的 5 個面板邏輯檔 | `display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`、`session-rows.ts` 都還在 `src/panels/` 原位 | 沒搬 |
| 不新增 e2e | `git status --short -- test/e2e`:只有 2 個既有檔有改(都是註解),沒有新檔 | 沒加 |
| 不做「第一次使用的提示」 | `src/panels` 搜尋「第一次使用」、`first-use`、`firstUse`:0 筆;`App` 函式本體沒有改字(逐字比對) | 沒做 |
| 不整理 `manualPatch` 的重複 | 有 `manualPatch` 的 4 個測試檔與 `test/helpers/manual-patch.ts` 裡,只有 `display-options.test.ts` 有 diff,而且只有新增 89 行(T9 的 3 條) | 沒動 |

### 不能被改到的東西(規格 Q5)

| 項目 | 查證 | 結果 |
|---|---|---|
| 畫面的 HTML 與 CSS class | 拆之前錄的 21 份畫面(每個元素的屬性與文字都記)與拆之後逐字相同;`src/panels/index.css` 沒有 diff | 沒變 |
| IPC 通道 | `src/shared`、`src/preload`、`src/main` 沒有 diff | 沒變 |
| 存檔格式 | 同上;面板送出的內容由既有的邏輯測試固定,那些測試檔一行沒改 | 沒變 |
| 角色包 API | `src/shared/pack-api`、`docs` 沒有 diff | 沒變 |

### 從延後清單帶進來的 11 行

規格列的是 `1f7e397` 那一版的行號。`main` 在 12/24 把清單整理過(`761c70e`),所以對照整理前的第幾項來交代。「檔尾第 N 筆」指這張單加在 `deferred-work.md` 檔尾的 7 筆。

| 規格列的舊行號 | 整理前第幾項 | 規格說 | 交代 |
|---|---|---|---|
| 53 | 18 | 處理 | 已處理(`frame.test.tsx` F1 ~ F4)。檔尾第 1 筆 |
| 161 | 54 | 處理 | 部分處理:渲染層已補(整頁基準裡有「推測」標示與空清單的提示);同一項提到的 e2e 等其餘部分仍留著。檔尾第 2 筆 |
| 206、209、251、254 | 69、70、84、85 | 處理 | 已處理。`main` 整理時把這四項併進第 18 項,檔尾第 1 筆一起寫明。其中計時區的「沒存到」(209)與「匯出中」(254)是審查後才補上的(S5、P5) |
| 341 | 114 | 處理 | `main` 整理時已標為已解決;這次的整頁基準也錄到那個提示(`pages.test.tsx.snap` 裡有 `pack-runtime-failed`) |
| 347 | 116 | 處理 | 部分處理:接線有渲染測試(M2 ~ M4);還抓不到的幾個停用狀態記在檔尾第 6 筆。檔尾第 3 筆 |
| 350 | 117 | 不處理 | 沒有處理(照規格) |
| 359 | 120 | 不處理 | 沒有處理(照規格) |
| 386 | 129 | 處理(決定 2 選 a) | 部分處理:「送出中」狀態機這一點已處理;同一項其餘的小重複仍留著。檔尾第 4 筆 |

另外新記 3 筆:`test/panels/character-edit.test.ts` 還沒跟著拆(第 5 筆)、渲染測試還抓不到的接線(第 6 筆)、之後要補跑本機 e2e 與看成品(第 7 筆)。

## 完成摘要(Phase 7,2026-12-30)

狀態:**完成(2026-12-30)**。這一節是簽收當時(push 之前)寫的;commit、push 與 CI 的結果在最後一節「交付與 CI」。

### 做了什麼

- `src/panels/App.tsx` 從 1,867 行變成 143 行,只留外框(導覽、換頁、狀態列、草稿與預覽同步);四個頁面與狀態列搬到 8 個畫面檔。
- `src/panels/character-edit.ts`(1,729 行)的內容搬到 `src/panels/character/`:9 個邏輯檔、4 個畫面檔。原檔只留轉出口(130 行),既有測試與 e2e 的 import 不用改。角色編輯的滑桿、勾選、單選原本各寫兩份,現在共用 `fields.tsx`。
- 八份「一次只送一個請求」的寫法改用 `src/panels/one-at-a-time.ts`;`display-options.ts` 因此補上原本缺的 `finally`。
- 新測試 68 條:面板渲染 48(happy-dom,只有測試用)、共用骨架 7、畫布螢幕 3、相依規則 10。
- 三條相依規則:面板的 `.ts` 不 import React、面板的 `.ts` 不 import `.tsx`、`src/` 不 import `character-edit.ts` 這個轉出口。
- 畫面、文字、IPC 通道、存檔格式、角色包 API 都沒有變。

### 改了哪些檔(64 個:既有 24 個,新檔 40 個)

- 面板程式(既有 8 個):`App.tsx`、`character-edit.ts`、`display-options.ts`、`timing-fields.ts`、`pack-import.ts`、`pack-list.ts`、`session-rows.ts`、`hash-page.ts`(只改註解)。
- 面板程式(新檔 22 個):`src/panels/` 的 `panel-status.tsx`、`StageSettings.tsx`、`TimingSettings.tsx`、`Sessions.tsx`、`SessionToolbarField.tsx`、`Packs.tsx`、`PackList.tsx`、`PackImport.tsx`、`one-at-a-time.ts`;`src/panels/character/` 的 13 個檔。
- 測試(既有 4 個):`test/panels/display-options.test.ts`、`test/tooling/guard-rules.test.ts`、`test/e2e/character-edit.spec.ts` 與 `test/e2e/crash.spec.ts`(後兩個只改註解)。
- 測試(新檔 15 個):`test/panels/render/` 的 9 個檔與 5 個基準檔、`test/panels/one-at-a-time.test.ts`。
- 設定(既有 8 個):`package.json`、`package-lock.json`、`vitest.config.mts`、`tsconfig.node.json`、`tsconfig.web.json`、`.dependency-cruiser.cjs`、`playwright.config.ts` 與 `scripts/preview/playwright.config.ts`(後兩個只改註解)。
- 文件(既有 4 個):`CODEMAP.md`、`.claude/skills/dev-workflow/references/where-to-look.md`、`_bmad-output/implementation-artifacts/deferred-work.md`(檔尾 7 筆)、`review-patterns.md`(檔尾 1 行)。
- 紀錄(新檔 3 個):這個資料夾的 `spec-v1.md`、`plan-v1.md`、`report-v1.md`。

### 測試結果

見「Phase 6」的「接上 `main` 之後的全套檢查」:型別、lint、相依規則、`codemap:check` 都過;vitest 6,942 通過、2 略過。

### 沒看過或沒驗證的

- 成品沒有實際看過(使用者 12/30 選「直接過」)。
- 本機 e2e 沒有跑(使用者 12/30 決定)。這個分支從頭到尾沒有在 macOS 上跑過 e2e。
- 渲染測試(happy-dom)在 Windows 上還沒跑過,要等 CI。

### 剩下的風險

- 版面、樣式、焦點這次沒有人看過。畫出來的 HTML 與 CSS 檔都沒變,所以風險低;會跑到真的 app 的只有 CI 的 e2e。
- 渲染測試還抓不到的接線,清單在「還抓不到的改動」。
- `character-edit.ts` 這個轉出口要等 `test/panels/character-edit.test.ts` 拆開後才能拿掉。
- 這是第一次在 CI 上跑 happy-dom。

### 留下來的

- `deferred-work.md` 檔尾 7 筆:已處理或部分處理 4 筆;新記 3 筆(測試檔還沒拆、還抓不到的接線、之後要補跑本機 e2e 與看成品)。
- `review-patterns.md` 檔尾 1 行:這次審查裡 RP-22、RP-17、RP-14、RP-25 的再現。
- `where-to-look.md` 第 11 行:角色編輯的程式入口改指到 `src/panels/character/`。
- 流程本身:合併兩條線都改過的檔時,不要相信 `diff3 -m` 沒有回報衝突就是對的(見「接上 `main`:第二次」)。這一點已寫進交接筆記,沒有改流程檔。

## 交付與 CI(2026-12-30)

- 提交指令給了兩批。第一批(14:40,5 條)只有第一條生效:分支快轉到 `fbb1bfa`。加入 64 個檔的那一條把檔名全部列在同一行(約 2,300 個字元),在終端機沒有生效,一個檔都沒加入,所以 commit 那條沒有東西可提交,後兩條是空跑。沒有弄壞任何東西。確切卡在哪一層沒有查到。
- 第二批(14:43,4 條)把加入檔案改成清單檔(`git add --pathspec-from-file`,清單就是同樣那 64 個檔)。15:10 使用者 commit `85dc9ca`(64 個檔,+10,666 / −3,657),沒有被提交前的掃描擋下;接著把 `main` 快轉到這個分支並 push(`fbb1bfa..85dc9ca`)。
- 提交之後(15:12,工作樹乾淨,內容就是 `85dc9ca`)再跑一次全套:`codemap:check`、`typecheck`、`lint`、`depcruise`(0 違反)都是 exit 0;vitest 154 檔通過、1 檔略過,6,942 通過、2 略過;5 個畫面基準檔的 sha256 相同。
- `main` 的 CI(run 52700645620,commit `85dc9ca`):`check (windows-latest)` 成功(15:10 ~ 15:12)、`e2e (windows-latest)` 成功(15:10 ~ 15:14),整次 `success`。`check` 會跑全部的 vitest,所以渲染測試(happy-dom)第一次在 Windows 上跑,通過。
- 對照簽收表:R7 的 e2e 現在有 CI 上 Windows 的這一次,macOS 本機仍然沒有跑;R3 仍然是「沒有實際看過」。
- CI 全綠之後才改:`sprint-status.yaml` 的 `epic-5-retro-d7-split-panels` 標 done(只改那一行)、規格的「目前階段」改成完成、這份報告的「目前狀態」與這一節。這三個檔是另外一個只有文件的 commit。
- 後續(都已在延後清單,等使用者決定):`test/panels/character-edit.test.ts` 還沒拆,拆完才能拿掉 `character-edit.ts` 這個轉出口;渲染測試還抓不到的接線;補跑本機 e2e、實際看一次面板。
