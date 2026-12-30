# 拆 wander.ts、命中計算搬出 renderer(D8):報告 v1

對應 `spec-v1.md`、`plan-v1.md`。

## 實作(2026-12-24,Phase 4)

開工檢查:規格已確認、計畫已同意;`git status` 只有這張單的紀錄檔;`npm run typecheck` 通過。`main` 多了一個只改 `README.md` 的 commit(`eb61e60`),不影響這張單,交付前一起合併。

| 任務 | 做了什麼 | 驗證 | 結果 |
|---|---|---|---|
| 1 | 新增 `world/geometry.ts`(世界座標的型別、框的換算與鏡像),9 個檔改 import;新增 `test/overlay/geometry.test.ts` | `npm run typecheck`、`npx vitest run test/overlay` | 通過,660 個(原 658 + 新 2) |
| 2 | 新增 `world/area.ts`(遊走範圍、可站的範圍);`wanderAreaOf` 的 2 個既有測試搬到新的 `test/overlay/area.test.ts`,另加 3 個 | 同上 | 通過,663 個 |
| 3 | 新增 `world/wander-points.ts`(新角色的落點、下一個點),亂數改成參數傳入;新增 `test/overlay/wander-points.test.ts` | 同上 | 通過,667 個 |
| 4 | 新增 `world/legs.ts`(停、走、招式段落,以及某一刻在哪);新增 `test/overlay/legs.test.ts` | 同上 | 通過,672 個 |
| 5 | 新增 `world/walker.ts`(單隻角色的狀態、招式、停留點、走回);新增 `test/overlay/walker.test.ts` | 同上 | 通過,679 個 |
| 6 | `wander.ts` 的 `update` 改成十個步驟的清單,每一步是同名函式;檔頭說明分到各新檔 | 同上,另跑逐段比對(見下) | 通過,679 個;`wander.ts` 1,317 → 649 行 |
| 7 | 新增 `world/members.ts`(可以上舞台的成員)、`world/hitbox.ts`(鏡像、滑鼠範圍、命中框與靠近框);`wander-stage.ts` 不再 import `renderer/`,自己定義 `Placing` 型別;加規則 `overlay-world-not-to-renderer` 與它的測試;新增 `test/overlay/hitbox.test.ts` | `npm run typecheck`、`npx vitest run test/overlay test/tooling/guard-rules.test.ts`、`npm run depcruise`、`grep -rn "from '\.\./renderer" src/overlay/world` | 通過:773 個(overlay 683 + 規則測試 90);depcruise 0 違反;grep 0 筆 |
| 8 | `SceneInput.place` 改必填、拿掉預設值;「排成一列」與三個 `STAGE_ROW_*` 常數搬到 `test/helpers/row-layout.ts`;刪 `world/layout.ts` 與 `constants.ts` 的三個常數;兩個測試檔改 import,`scene.test.ts` 的 `input()` 明確傳 `place: rowLayout` | `npm run typecheck`、`npx vitest run test/overlay`、`grep -rn "rowLayout\|STAGE_ROW_" src` | 通過;每個測試檔的測試數不變;grep 0 筆 |
| 8(一次性) | 暫時拿掉 `src/overlay/main.ts` 的 `...wandering.placing()`(T10) | `npx tsc --noEmit -p tsconfig.web.json` | 如預期失敗:`Property 'place' is missing … but required in type 'SceneInput'`;還原後通過,`main.ts` 沒有 diff |
| 9 | 架構文件 AD-17 那一句改成「由 `overlay/world`(`hitbox.ts`)計算,`overlay/renderer` 取用」;`npm run codemap` 重新產生;核對註解提及(見下) | `npm run codemap:check`、`npm run lint` | 通過 |

### 搬移有沒有改到內容(任務 1~6)

用腳本把改動前的 `wander.ts` 與拆開後的六個檔逐一比對(去掉註解與空白後比每個宣告的內容):

- 102 個宣告完全相同。
- 有差異的只有計畫列出的幾處:`reachOf`、`preferredCells`、`segmentLeg` 的參數型別改窄;`arrivalPoint`、`nextPoint` 多一個 `random` 參數;`centreOf` 改名 `centredIn`;`arrive` 改用 `newWalker`;`update` 改成清單。
- `update` 拆出的七個函式(`keepHeld`、`standUnfit`、`notePutDown`、`runStateMove`、`backInside`、`stayPut`、`wanderOn`),內容與原本對應的行逐字相同;原本 `update` 的 94 行每一行都對得到新的位置,沒有遺漏。
- 既有測試每個檔的測試數不變(`wander.test.ts` 83 → 81,少的 2 個搬到 `area.test.ts`)。

任務 7、8 搬的部分同樣比對過:

- `stageMembers`(原 `sceneMembers`)、`StageMember`、`StageMembers`:除了改名、`StageMember` 不再繼承 `RowMember`(欄位本來就都有),內容相同。
- `stageMirrors`、`placedHitbox`:內容相同。`hitAreaOf`:只有參數型別改成直接列出四個欄位(原本是從 `SceneActor` 挑出這四個)。
- `bodiesOf`:位置表與面向改成參數傳入,其餘相同;三個呼叫處都是先 `wanderer.positions(時間)` 再逐隻問面向,先後與時間跟原本一樣(RP-16)。
- `rowLayout`、`RowMember`:內容相同;三個常數的值不變(24、96、16)。
- `buildScene`:只少了 `= rowLayout`,`sceneMembers` 改名。

### 註解提及的核對(任務 9)

逐一讀過上下文:`canvas-input.ts:11`、`pack-host/host.ts:145,292`、`pack-host/stage-messages.ts:34,138`、`renderer/missing-log.ts:4`、`renderer/pixi-stage.ts:2,33`、`renderer/particles.ts:12`、`world/states.ts:11`、`world/grab.ts:10,17,18`、`src/overlay/main.ts:21-31` 的說法都還成立,沒改。改了兩處:

- `world/moves.ts:5`:「`wander.ts` 保管每隻角色的招式」改成「`walker.ts` 保管、`legs.ts` 來問位置」。
- `test/overlay/world.test.ts` 檔頭:「角色站的那一列」改成「測試用來排角色的那一列(`helpers/row-layout.ts`)」。

`_bmad-output/implementation-artifacts/spec-*.md` 裡提到 `world/layout.ts` 的是當時的紀錄,沒有動。

## 中途暫停過一次(2026-12-24)

做到任務 7 的程式部分時用量額度用完,停了一次;同一天接著做完任務 7~9。暫停時先做掉的一小步:`SceneInput.place` 的成員型別改成 `StageMember[]`(不改的話型別檢查不過),屬於任務 8 的範圍。

## 相關檢查(任務 1~9 做完後,2026-12-24)

| 指令 | 結果 |
|---|---|
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過 |
| `npm run depcruise` | `no dependency violations found (408 modules, 2300 dependencies cruised)` |
| `npm run codemap:check` | `CODEMAP.md is up to date (207 files)` |
| `npx vitest run test/overlay test/tooling` | 797 個全過(overlay 683 = 原 658 + 新 25;規則測試 90 = 原 87 + 新 3) |
| `wc -l`(T6) | `wander.ts` 649 行;新檔最大的是 `walker.ts` 397 行 |
| `grep -rn "from '\.\./renderer" src/overlay/world`(T7) | 0 筆 |
| `git status --short`(T18) | 沒有 `src/shared/pack-api/`、`docs/pack-api-v1.md`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/`、`test/e2e/` |

這一段是看成品之前的狀態。全套測試、審查之後的數字在下面「全套檢查」;e2e 見該段。

## 看成品(T5,2026-12-24,macOS,`npm start`)

使用者回覆「方向對」。回覆後查運行紀錄(`logs/2026-12-24-14.log`)與行程:

| 項目 | 紀錄看到的 | 結果 |
|---|---|---|
| 從這個分支啟動 | 14:47:01 的 `electron-forge start`,路徑是這個 worktree | 有 |
| 角色有上台 | 14:47:04 畫布就緒(webgl),兩個角色包的沙盒就緒,10 隻角色、3 種 | 有 |
| 走走停停 | 紀錄不記位置 | 無法從紀錄確認 |
| 捏起來、放下 | 紀錄不記 | 無法從紀錄確認 |
| 右鍵選單、空白處穿透 | 紀錄不記 | 無法從紀錄確認 |

使用者在桌寵啟動後大約 15 秒回覆。要看的東西(這個分支的角色)確實上台了,所以照流程往下;後三項的把關靠自動測試與 e2e(T4),不寫成「逐項看過」。

## 審查(2026-12-24,Phase 5)

### 規格與程式互相對照

規格 → 程式:

| 需求 | 實作 |
|---|---|
| R1 行為不變、既有測試斷言不改 | 搬移逐段比對(上面兩節);既有 7 個測試檔的 diff 只有 import、`sceneMembers` 改名、搬走的 `wanderAreaOf` 區塊、`input()` 多傳 `place: rowLayout`、一個型別標註、檔頭說明 |
| R2 `wander.ts` 拆開、先後一處看得到 | `src/overlay/world/wander.ts:433-485` 的 `update`;拆出的檔 `geometry.ts`、`area.ts`、`wander-points.ts`、`legs.ts`、`walker.ts` |
| R3 命中計算不在 renderer | `src/overlay/world/hitbox.ts:39`(`stageMirrors`)、`:54`(`placedHitbox`)、`:67`(`hitAreaOf`)、`:84`(`bodiesOf`);`src/overlay/world/members.ts:52`(`stageMembers`);`src/overlay/renderer/scene.ts:108-109` 改成 import;規則在 `.dependency-cruiser.cjs:130`,測試在 `test/tooling/guard-rules.test.ts:254,472` 與放行測試 |
| R4 位置必填 | `src/overlay/renderer/scene.ts:250`(沒有 `?`)、`:358`(沒有預設值);一次性確認見任務 8 |
| R5 搬動的邏輯有測試 | `test/overlay/{geometry,area,wander-points,legs,walker,hitbox}.test.ts`;`stageMembers` 在 `scene.test.ts` 的「遊走成員」 |
| R6 API、文件、角色包等不變 | `git status --short` 沒有 `src/shared/pack-api/`、`docs/pack-api-v1.md`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/`、`test/e2e/` |
| R7 規則、地圖、架構文件 | `.dependency-cruiser.cjs:130`;`CODEMAP.md`(重新產生);`ARCHITECTURE-SPINE.md:219` |

程式 → 規格:新的匯出都對得回計畫的任務(`geometry.ts` 6 個 → 任務 1;`area.ts` 7 個 → 任務 2;`wander-points.ts` 2 個 → 任務 3;`legs.ts` 6 個 → 任務 4;`walker.ts` 9 個 → 任務 5;`members.ts` 3 個、`hitbox.ts` 4 個、`wander-stage.ts` 的 `Placing` → 任務 7;`test/helpers/row-layout.ts` 5 個 → 任務 8)。沒有新的 IPC 通道、設定、角色包 API 名稱。比計畫少匯出一個(`stateMoveKeyOf`,見「計畫內的細節決定」)。

### 自己檢查

| 項目 | 結果 |
|---|---|
| `TODO`、除錯輸出、被註解掉的舊程式 | 沒有(搜尋所有改動與新檔) |
| IPC 失敗時的畫面、例外後旗標與計時器復原 | 沒碰:沒有改 IPC;`wander-stage.ts` 的 diff 沒有動到 `try`/`finally` |
| 舊設定檔與已匯入的角色包 | 沒碰:存檔格式、`src/main/`、`src/shared/pack-api/` 都沒改 |
| 角色包 API 文件 | 不用改:API 沒動 |
| 新套件 | 沒有,`package.json` 沒改 |
| 金鑰、個人路徑、真實名稱 | 用 repo 的掃描跑過 36 個改動與新檔,0 筆 |
| `review-patterns.md` 的舊錯 | RP-16(斷言空洞)→ 做了突變檢查,見下;RP-23(可點擊區域與實際繪製不一致)→ `buildScene` 本體沒改,相關測試照過;RP-25、RP-26(文件與實作不一致)→ AD-17、CODEMAP、註解已核對 |

### 突變檢查(RP-16)

在 worktree 以外的隔離副本裡,一次改壞一處、跑相關測試、再還原,共 53 處:`update` 的步驟順序 8 種、`walker.ts` 10、`legs.ts` 5、`wander-points.ts` 6、`area.ts` 4、`geometry.ts` 3、`hitbox.ts` 6、`members.ts` 2、`wander-stage.ts` 5(含三個「用錯時間取位置」)、新依賴規則 1。對照組(原本的順序)0 失敗。

- 49 處有測試失敗。
- 1 處是等價的改法:把「放不下」排到「捏著」前面。兩者同時成立時,兩種順序的結果相同(被捏著時不會有等著跑的招式,停留點放下後一定重設)。除了讀程式,也跑過比對:原版與對調版各吃同一組亂數操作(抓、拖、放、留在原地、轉向、招式、狀態與大小改變、換範圍含放不下),600 組 × 2,000 個操作、539,680 次 `step`(其中 201,928 次是捏著又放不下),位置與動作 0 不一致。同一套比對拿兩個真的不同的版本來試,600 組裡分別有 597、600 組不一致。
- 3 處原本就沒有測試釘住,補了測試(補完後三處都會失敗):
  - 招式途中開始留在原地時,要還原的是招式開始前的面向(`walker.test.ts`)。
  - 整步放不下時步長減半(`wander-points.test.ts`)。
  - 不相容的包不上舞台(`scene.test.ts`)。

### 兩個審查子代理

同時派出,各自只拿到規格、計畫的路徑與改動範圍,看不到對方和我的結論。A 看正確性,B 看接縫與安全。兩邊都沒有「嚴重」或「高」;A 有 1 個中、9 個低,B 有 4 個低。每一條我都回程式碼對過才決定:

| 來源 | 嚴重度 | 發現 | 我查到的 | 處理 |
|---|---|---|---|---|
| A-F1 | 中 | 既有測試擋不住亂數的次數或順序被改,計畫卻寫「固定種子比位置,順序一變就失敗」 | 屬實。照他列的 5 種改法各改一處,原本 81 個遊走測試全過 | 補一個測試(`test/overlay/wander.test.ts` 的「亂數的用法」):釘住上台、出發、抵達、放下各取幾個亂數、各拿來做什麼。5 種改法現在都會失敗。計畫的那句話是錯的,見下面「計畫裡寫錯的一句」 |
| A-F2 | 低 | 「停留點」測試標題說有測「夾回改變後的範圍」,實際走的是「剛放下」那個分支 | 屬實:`dropped` 設成 true 後沒有還原 | 修測試(`test/overlay/walker.test.ts`):先清掉 `dropped`、把角色移到別處,再換範圍。拿掉 `walker.ts` 的夾回分支,測試會失敗 |
| A-F3 | 低 | 「包的招式」測試標題說「在段落結束當下或之後的第一個 tick」,只測了剛好等於 | 屬實 | 修測試:改用晚 10 ms 的 tick。把下一段的起點改成上一段的結束時間,測試會失敗 |
| A-F4 | 低 | 挑點的測試沒測到個人空間與步長減半 | 屬實,原本就沒有測試 | 各補一個測試(`test/overlay/wander-points.test.ts`「旁邊有別人」「整步放不下」) |
| A-F5 | 低 | `legs.ts` 檔頭寫 Pure,但 `segmentLeg` 會改傳進來那隻角色的面向 | 屬實(`src/overlay/world/legs.ts:163`) | 改檔頭那一句 |
| A-F6 | 低(他自己標不確定) | `wander.ts` 檔頭的 Order 一句,跟 `update` 的步驟順序不完全一樣 | 那一句是原本就有的(改之前的 `:87-88`),講的是誰優先的摘要;檔頭同一句已寫明每一步看 `update` | 不改。它是既有內容,不在這張單要動的範圍 |
| A-F7、B-1 | 低 | `placing()` 的回傳型別不再取自 `SceneInput`,任一邊改名時型別檢查不會報錯,畫面會默默用預設值 | 屬實:把 world 那邊的 `projectiles` 改名,`src` 的型別檢查照過 | 加一個型別保護(`test/overlay/wander-stage.test.ts`「顯示幀交給畫面」)。試過三種:world 改名、world 改型別、renderer 改名,型別檢查都會失敗 |
| A-F8、B-4 | 低 | 跟計畫文字不同的四處 | 屬實,都不影響行為 | 記在「計畫內的細節決定」 |
| A-F9、B-2 | 低 | `wander-stage.ts` 同一個取面向的式子寫了四處 | 屬實;三處是原樣搬來的 | 不處理(這張單只搬不改寫) |
| A-F10 | 低 | 新的依賴規則只擋直接 import | 屬實;其他規則也是同一種寫法,現況沒有漏網 | 不處理 |
| B-3 | 低 | 開火與指向互動的既有測試只釘住用哪個時間取位置,沒釘住取幾次 | 屬實,是既有測試 | 不改既有斷言;列後續 |
| A 的後續項目 | 低 | 7 處邏輯跟改之前相同,但既有測試沒蓋到 | 屬實 | 其中 2 處已補(見「突變檢查」);其餘 5 處列後續 |

沒有駁回的發現。兩位審查都用「原版與新版吃同一組亂數操作」比對過,回報 0 不一致;他們的暫存工具已被系統清掉,我沒有重跑他們那一份,另外自己做了一次(見下)。

### 我自己重做的驗證

- **原版對新版**:改之前的 `wander.ts`(1,317 行,連同當時的 `moves.ts`)與現在的,各吃同一組亂數操作,800 組 × 2,500 個操作、899,862 次 `step`,比對 2,000,000 次位置與動作,0 不一致。
- **審查之後補的測試**:在隔離副本再改壞 11 處(上面 F1 的 5 種、F2、F3、個人空間、步長減半、招式途中的停留點面向、不相容的包),每一處都剛好只有新補或修過的那一個測試失敗。對照組 196 個全過。

### 計畫裡寫錯的一句

`plan-v1.md:88`、`:235`、`:261` 寫「wander 測試用固定種子比位置,亂數順序一變就會失敗」,`spec-v1.md:24`(R1 的驗收方式)也有同一句。這是錯的:固定種子只讓測試每次結果相同,斷言比的是停多久、走多快、在不在範圍內,不是確切位置。這次靠的是逐段比對原文、上面的新舊版比對,以及新補的「亂數的用法」測試。規格與計畫是使用者同意過的版本,沒有回頭改,更正記在這裡。

### 後續項目(已寫進延後清單)

2026-12-29 這個分支接上 main(見下面「接上 main 之後」)後,加在 `_bmad-output/implementation-artifacts/deferred-work.md` 檔尾,兩項:

- 遊走還有 5 處邏輯沒有測試釘住(都跟改之前相同):到停留點的容許距離(`src/overlay/world/walker.ts:162`)、清掉放下後的等待(`src/overlay/world/wander.ts:369`)、留在原地時範圍改變不重選點(`:387`)、留在原地的角色上台不排停頓(`:287`)、工作區在畫布下方時的遊走範圍(`src/overlay/world/area.ts:39`)。
- `test/overlay/wander-stage.test.ts` 的開火、指向互動兩個測試只釘住用哪個時間取位置,沒釘住取幾次。

### 全套檢查(審查的修正都做完後,2026-12-29,macOS)

| 指令 | 結果 |
|---|---|
| `npm run codemap` | `CODEMAP.md written (207 files)`,內容跟跑之前相同 |
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過(397 個檔格式正確) |
| `npx vitest run --reporter=dot` | 146 個檔,6,822 通過、2 略過、0 失敗(基準 6,788 + 新增 34;overlay 689 = 原 658 + 31,規則測試 90 = 原 87 + 3) |
| `npm run depcruise` | `no dependency violations found (408 modules, 2301 dependencies cruised)` |
| `npm run codemap:check` | `CODEMAP.md is up to date (207 files)` |
| repo 的敏感內容規則,掃 36 個改動與新增的檔(整檔) | 0 筆 |

第一次全套(審查修正之前,2026-12-24)是 6,816 通過、2 略過。

e2e(T4)還沒跑:這張單動到畫布與滑鼠命中,e2e 有涵蓋,要使用者跑(會開視窗)。

### 接上 main 之後(2026-12-29)

使用者執行 `git merge --ff-only main`:這個分支從 `1f7e397` 快轉到 `761c70e`(main 多的兩個 commit 只改文件:README、延後清單重整)。分支沒有自己的 commit,所以沒有合併 commit;我的改動原樣留在工作目錄。

之後只在兩個共用檔的檔尾加東西,沒有改既有的行:

- `_bmad-output/implementation-artifacts/deferred-work.md`:上面兩項後續。
- `_bmad-output/implementation-artifacts/review-patterns.md`:一行補充出處(RP-16 再現:把「固定種子」當成會比確切位置;測試標題說有測的分支其實沒走到)。

再跑一次全部檢查:

| 指令 | 結果 |
|---|---|
| `npm run codemap:check` | `CODEMAP.md is up to date (207 files)` |
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過(397 個檔) |
| `npm run depcruise` | `no dependency violations found (408 modules, 2301 dependencies cruised)` |
| `npx vitest run --reporter=dot` | 6,822 通過、2 略過、0 失敗(146 個檔) |

### 關卡 5

- 規格與程式雙向對照:沒有缺口。
- 嚴重、高:兩個審查都沒有。
- 全套檢查:通過,數字如上;e2e 等使用者跑。

## main 又往前(2026-12-30)

- main 多了 `b62060a`(B10 量測 NFR1:只加測試與紀錄檔,沒有動 `src/`)。它也改了 `CODEMAP.md`(多 2 行)與 `deferred-work.md`(檔尾多 2 項),跟這張單還沒 commit 的改動重疊,直接快轉會被擋。
- 做法:把這兩個檔暫時改回分支當時 commit 的內容;使用者執行 `git merge --ff-only main`(`761c70e..b62060a`,Fast-forward);之後 `npm run codemap` 重新產生(209 個檔),我的 2 項延後項目原文加回 `deferred-work.md` 檔尾。其他檔沒有動。
- 核對:重新產生的 `CODEMAP.md` 跟改回之前留的那份只差 main 的 2 行;`deferred-work.md` 相對 `b62060a` 只多檔尾 6 行。

### e2e(T4,2026-12-30,macOS)

使用者在這個 worktree 跑 `npm run e2e`,時間在接上 `b62060a` 之後,未提交的改動都在工作目錄裡。我讀終端機的輸出:62 個測試每個都有勾,最後一行 `62 passed (3.1m)`,沒有失敗,也沒有重試才過的。62 = 原本 57 + B10 的 5。

- e2e 進行中我只動了 `CODEMAP.md` 與 `deferred-work.md` 兩個文件(e2e 開頭就把 app 建好了,不讀這兩個檔);會吃 CPU 的檢查等 e2e 跑完才跑,免得影響 B10 的延遲量測。
- 主對話 12/30 轉達使用者的決定:各線先不跑本機 e2e、也不再看成品。這張單的 e2e 在轉達到之前已經開始跑,而且跑完了,所以照實記結果;看成品不再加做(見「簽收」)。

### 全套檢查(接上 `b62060a`,2026-12-30,e2e 跑完之後)

| 指令 | 結果 |
|---|---|
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過(401 個檔) |
| `npm run depcruise` | `no dependency violations found (412 modules, 2337 dependencies cruised)` |
| `npm run codemap:check` | `CODEMAP.md is up to date (209 files)` |
| `npx vitest run --reporter=dot` | 6,874 通過、2 略過、0 失敗(147 個檔;6,822 + B10 的 52) |
| `npx vitest run test/overlay` | 689 通過(30 個檔) |
| `npx vitest run test/tooling/guard-rules.test.ts` | 90 通過 |
| `npm run e2e`(使用者跑) | `62 passed (3.1m)` |
| 敏感內容掃描(要提交的 38 個檔,整檔;另 1 個是刪除) | 0 筆 |

這些檢查之後只改了這份報告與規格的「目前階段」一行,程式與測試沒有再動。

## 簽收(Phase 6,2026-12-30)

重新讀過 `spec-v1.md` 與這份報告後填的:

| 規格編號 | 需求 | 證據 | 結果 |
|---|---|---|---|
| R1 | 行為不變 | T1、T2:`npx vitest run test/overlay` 689 個全過,既有斷言沒有改。T3:全套 6,874 通過、2 略過。T4:e2e `62 passed (3.1m)`。原版對新版吃同一組亂數操作,899,862 次 `step`,0 不一致。T5:使用者 12/24 啟動這個分支的桌寵後回「方向對」(見下面「要告訴使用者的」) | 通過 |
| R2 | `wander.ts` 拆開,先後在一處看得到 | T6:`wander.ts` 649 行(原 1,317),`walker.ts` 397、`wander-points.ts` 193、`legs.ts` 171、`area.ts` 110、`geometry.ts` 54。順序在 `src/overlay/world/wander.ts:433-485` 的 `update` | 通過 |
| R3 | 命中計算不在 renderer;world 不 import renderer | T7:搜尋 0 筆。T8:規則測試 90 個全過。T9:`npm run depcruise` 0 違反。命中計算在 `src/overlay/world/hitbox.ts`(106 行)與 `members.ts`(98 行) | 通過 |
| R4 | 位置沒有預設值,漏傳時型別檢查報錯 | T10:拿掉 `main.ts` 的傳入,tsc 報「缺 `place`」,還原後通過(一次性,`main.ts` 沒有留下改動)。`npm run typecheck` 通過 | 通過 |
| R5 | 搬動的邏輯有測試 | T11~T17:六個新測試檔與 `scene.test.ts`,overlay 測試 658 → 689。改壞 64 處(53 + 11),除 1 處等價改法外都有測試失敗 | 通過 |
| R6 | 角色包 API、作者文件、角色包、動畫、存檔格式、IPC 都不變 | T18:改動清單裡沒有 `src/shared/pack-api/`、`docs/`、`resources/`、`src/main/`、`src/preload/`、`src/panels/`、`src/sandbox/`,也沒有 `package.json` | 通過 |
| R7 | 依賴規則、`CODEMAP.md`、AD-17 跟著更新;全部檢查通過 | 規則在 `.dependency-cruiser.cjs:130`,AD-17 在 `ARCHITECTURE-SPINE.md:219`;T19 與全套檢查見上一段的表,e2e `62 passed` | 通過 |

「這次不做」逐條確認:

- 沒修任何行為問題:新舊版比對 0 不一致。
- 沒加新的移動功能:沒有新的角色包 API 或招式種類。
- 沒動每秒 30 格的上限與 `pixi-stage.ts`:兩者都不在改動清單。
- 沒改 `wander-stage.ts` 每個 tick 的流程順序:既有的接線測試照過;審查 B 逐次比對過呼叫順序(他的回報)。
- 沒改 e2e 測試:`test/e2e/` 不在改動清單。

延後清單帶進來的項目:規格只點到一條(畫面更新限每秒 30 格),這次不納入;它還在清單裡(`deferred-work.md:130`)。

要告訴使用者的:

- 看成品(T5)只確認到「這個分支的桌寵有啟動、角色有上台」。計畫要看的三個動作(走走停停、捏起來放下、右鍵與空白處穿透)app 不記錄,使用者有沒有逐項試過查不到。12/30 使用者決定各線不再看成品,所以沒有補看。
- 這三個動作的自動把關:走路與滑鼠接住有 e2e(`face.spec.ts`、`state-move.spec.ts`、`bitmap.spec.ts`、`stage.spec.ts`);捏起來只有單元測試(`grab.test.ts`、`wander.test.ts`),e2e 沒有這一項。
- Windows 沒有在本機跑過,靠 push 之後 `main` 的 CI。

關卡 6:

- [x] 每條需求都有結果和證據
- [x] 沒有「不通過」,也沒有「無法驗證」
- [x] 沒逐項看過的三個動作已寫在交付訊息;使用者 12/30 已決定不再看成品(主對話轉達)

## 計畫內的細節決定

- 10 個任務沒有分給子代理:都在改同一批檔,要逐段比對原文,自己用腳本搬最準。
- `Placing.place` 保留 `(world, members)` 兩個參數(計畫的片段寫成沒有參數):既有測試 `wander-stage.test.ts:345` 會帶兩個參數呼叫,不保留就要改既有測試。
- `stateMoveKeyOf` 沒有匯出:只有 `walker.ts` 自己用。
- `bodiesOf` 的第三個參數取名 `facingOf`,函式內容才能跟原本逐行相同。
- `scene.test.ts:398` 的型別標註 `NonNullable<SceneInput['place']>` 改成 `SceneInput['place']`:`place` 已經必填,外面那層沒有作用。斷言沒動。
- `test/helpers/row-layout.ts` 的檔頭與常數說明改寫:原文說它是 `scene.ts` 的預設位置,現在不是了。函式本體原樣。
- `wander.ts` 649 行,比計畫估的 620 行多:十個步驟各有一行編號註解。
- `Leg`、`positionAt`、`destinationOf`、`Walker` 匯出後各補一行說明(原本是檔內私有,沒有說明)。
- `.dependency-cruiser.cjs` 新規則的說明多提了 AD-17(計畫只寫 AD-3、AD-10):命中框歸誰管就是 AD-17 講的。
- `walker.ts` 397 行,離計畫 T6 的上限 400 行只差 3 行。下次往這個檔加東西就會超過,到時要再拆。
- 測試比計畫多 7 個、另有 2 個改嚴(都是審查與突變檢查找出來的缺口,見「審查」)。沒有改任何既有測試的預期結果。

## 完成摘要(Phase 7,2026-12-30)

**做了什麼:** `src/overlay/world/wander.ts` 由 1,317 行拆成 649 行,加 5 個新檔(`walker.ts`、`wander-points.ts`、`legs.ts`、`area.ts`、`geometry.ts`);每個 tick 的先後集中在 `update` 一處。命中框、靠近框與滑鼠範圍的計算從 `renderer/scene.ts` 搬到 `world/hitbox.ts`、`world/members.ts`,加一條相依規則擋 world import renderer。`buildScene` 的位置改成必填;排成一列的版面與三個常數搬到 `test/helpers/row-layout.ts`,`src/overlay/world/layout.ts` 刪除(使用者 12/24 同意)。行為不變。

**改了哪些檔(39 個:修改 21、刪除 1、新增 17):**

- 程式:`src/overlay/world/` 的 `wander.ts`、`wander-stage.ts`、`moves.ts`、`projectiles.ts`、`proximity.ts`、`targets.ts`、`grab.ts`(修改);`area.ts`、`geometry.ts`、`hitbox.ts`、`legs.ts`、`members.ts`、`walker.ts`、`wander-points.ts`(新增);`layout.ts`(刪除)。`src/overlay/renderer/scene.ts`、`src/shared/constants.ts`(修改)。
- 測試:`test/overlay/` 的 `grab`、`proximity`、`scene`、`wander-stage`、`wander`、`world`(修改),`area`、`geometry`、`hitbox`、`legs`、`walker`、`wander-points`(新增);`test/helpers/row-layout.ts`(新增);`test/tooling/guard-rules.test.ts`(修改)。
- 設定與文件:`.dependency-cruiser.cjs`、`CODEMAP.md`、`ARCHITECTURE-SPINE.md`(AD-17 一句)、`deferred-work.md`(檔尾 2 項)、`review-patterns.md`(檔尾 1 行)、這個資料夾的三個紀錄檔。

**測試結果:** 見「全套檢查(接上 `b62060a`)」的表。vitest 6,874 通過、2 略過;e2e `62 passed (3.1m)`;型別、lint、相依規則、程式地圖都通過。

**沒看過或沒驗證的:**

- 看成品的三個動作沒有逐項確認(見「簽收」的「要告訴使用者的」)。
- Windows:本機沒有,等 `main` 的 CI。
- 兩個審查子代理回報的新舊版比對數字我沒有重跑;我自己另外跑了一次(899,862 次 `step`,0 不一致)。

**剩下的風險:**

- 遊走有 5 處分支沒有測試釘住、兩個既有測試沒釘住取位置的次數:都跟拆檔前相同,已寫進延後清單。
- `walker.ts` 397 行,再加東西就超過 400 行,到時要再拆。
- D7(拆面板)也改 `.dependency-cruiser.cjs`、`test/tooling/guard-rules.test.ts`、`CODEMAP.md`。後進 `main` 的那一張要把另一張合進來,`CODEMAP.md` 重新產生。

**狀態:完成(2026-12-30)。**

- 使用者 commit `9304de7`(39 個路徑;git 把 `layout.ts` 刪除與 `row-layout.ts` 新增算成一筆改名,所以顯示 38 個檔),快轉進 `main` 並 push。提交前的敏感內容掃描沒有擋。
- `main` 的 CI(run 52694704418,commit `9304de7`):`check (windows-latest)` 成功、`e2e (windows-latest)` 成功,整次 `success`。
- CI 全綠之後才改:`sprint-status.yaml` 的 `epic-4-retro-d8-split-wander` 標 done(只改那一行)、規格的「目前階段」改成完成、這一段。這三個檔另外一個只有文件的 commit。
- 後續(都已在延後清單,等使用者決定):遊走 5 處沒有測試釘住的分支;兩個既有測試沒釘住取位置的次數。
