---
title: 'Story 4.12 狀態自動循環與回停留點'
type: 'feature'
created: '2026-12-18'
status: 'done'
baseline_commit: 'f7a914b190465545c3b72428f8a1912545c5193f'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved # 使用者 2026-12-18 選直接過；運行紀錄顯示預覽包沒上台，畫面沒有實際看過
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 4.9 之後，包要讓角色在「工作中」一直重複動作，只能自己每圈呼叫 `stage.move`；停住的角色(使用者關掉遊走或包 `hold(true)`)跑完招式會留在新位置，越跑越遠，等於沒有停住(AD-27：停留中結束或中斷時回停留點)。

**Approach:** 角色宣告選填 `stateMoves`(狀態碼 → 招式 key)，角色在那個狀態期間 `overlay/world` 自動循環該招式；停住的角色跑完或被中斷時，舞台以回位速度帶它回停留點，期間 `motion.returning` 為 `true`。

**來源:** `epics.md` Story 4.12(從 4.9 拆出)、AD-27、FR18。使用者 2026-12-17 定案：停住的角色跑完轉身走回去，到了再轉回原來的方向；循環時每跑完一圈就回原位再跑下一圈；循環中被捏起來，放下後先停一下(4.4 的停頓)再從頭循環。

## Boundaries & Constraints

**名詞:** **停留中**＝4.8 的 `staysPut`。**停留點**＝角色開始停留那個 tick 的位置；停留中被放下，以放下處為新停留點；不再停留就沒有停留點。**包的招式**＝`stage.move` 觸發，跑一次。**狀態的招式**＝`stateMoves` 對到的招式，看送給包的狀態(經過 `fallback`，跟 `frame` 的 `state` 一致)，在該狀態期間循環。

**Always:**
- 優先順序：被捏著 > 包的招式 > 狀態的招式 > 回停留點 > 停留 > 遊走。招式不受「是否遊走」和 `hold` 限制。
- 停留中：跑完一圈(或包的招式跑完、被中斷)且不在停留點 → 以 `MOVE_RETURN_SPEED`(每秒 300×大小，shared 常數)直線走回，面向轉向停留點，到了恢復招式開始前的面向，再做下一件事；已在停留點就不回位。
- 遊走中：狀態的招式跑完直接從新位置再跑一圈，不遊走；狀態結束(沒有狀態的招式)才照 4.9 停一段時間再遊走。
- 包仍拿不到座標；`motion` 只多 `returning`(一直都在，預設 `false`)。

**Never:** 不做弧線、跳躍；不改 4.9 段落、翻轉、上限的規則；不改遊走挑點規則；不改沒有招式時 `hold`、`face` 的行為；不改示範角色包；不碰 `src/main/detection/`；程式、測試、文件不寫真實作品或角色名稱。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 狀態循環 | 進入有 `stateMoves` 的狀態(含進場) | 下一個 tick 開始，一直循環到狀態改變 | N/A |
| 狀態改變 | 招式(兩種都算)跑到一半，送給包的狀態變了 | 中斷；停留中先回位；新狀態有招式就接著跑 | N/A |
| 對應後同狀態 | 狀態變了，但 `fallback` 對到同一個送出狀態 | 不中斷 | N/A |
| 包觸發優先 | 狀態的招式循環中 `stage.move(id, 'dash')` | 馬上改跑 `dash` 一次(停留中跑完先回位)，之後狀態的招式從頭跑 | N/A |
| 停止 | `stage.move(id, null)` | 停的是包的：狀態的招式從頭跑；停的是狀態的：這個狀態期間不再跑 | 沒有招式時沒效果 |
| 停留回位 | 停留中跑完，離停留點有距離 | `returning: true`、`move: null`、`moving: true`；轉身走回，到了恢復原面向 | N/A |
| 已在停留點 | 招式有來有回，結束時就在停留點 | 不回位，直接下一件事 | N/A |
| 循環回位 | 停留中狀態的招式每跑完一圈 | 回停留點，再跑下一圈 | N/A |
| 招式中開始停留 | 招式中 `hold(true)` 或使用者關掉遊走 | 招式繼續；停留點＝那個 tick 的位置，跑完回那裡 | N/A |
| 招式中不再停留 | 停留中的招式期間 `hold(false)` 或打開遊走 | 招式繼續；跑完不回位 | N/A |
| 回位中不再停留 | 回位中不再停留 | 就地停下，先停一段時間再遊走(有狀態的招式就直接跑) | N/A |
| 回位中叫招式 | 回位中 `stage.move` | 從當下位置開始跑；停留點不變，跑完照樣回去 | N/A |
| 回位中狀態改變 | 回位中狀態改變 | 先走完回位，再從停留點開始新狀態的招式 | N/A |
| 回位中轉向 | 回位中 `stage.face` | 沒有效果，也不補轉 | 不報錯 |
| 捏著時狀態改變 | 捏著時狀態改變 | 記住新狀態，放開後才照它跑 | N/A |
| 放開(狀態的招式) | 有狀態的招式時放開 | 先停一段時間(活動量)，再從頭循環；停留中的以放下處為停留點 | N/A |
| 範圍改變 | 換螢幕、改大小、Dock 移動 | 停留點收回新範圍，回位改走向新的停留點 | N/A |
| 包出問題 | 包執行失敗到重建後第一次正常繪圖之間(畫佔位) | 不跑狀態的招式；正在跑的中斷(停留中回位)；恢復後重新開始 | N/A |
| `stateMoves` 寫錯 | 狀態不在 `states`，或招式不在 `moves` | 不能安裝 | 匯入頁說明是哪個欄位、為什麼 |
| 沒有這個欄位 | 沒有 `stateMoves` 的包 | 跟 4.9 一樣，但停留中的角色跑完會回位 | N/A |

</frozen-after-approval>

## Code Map

以 lane C `f7a914b`(4.9)為準。4.9 的決定摘要：招式是 `wander.ts` 的第三種路線 `kind: 'move'`(`MoveLeg`：key、段落、第幾段、方向、起點、位移、曲線、`startT`/`endT`、`range`)，計算在 `moves.ts`(`forwardOf`、`planLine`、`linePoint`、`progressAt`、`segmentMs`、`clampInto`、`Range`、`MoveRequest`)。`Wanderer.move` 只記請求，下一個 `step` 在 `runMove` 生效；`update` 順序：捏著 > 放不下 > `runMove` > 停留 > 遊走；跑完變成「停住、`untilT: Infinity`」交給後面處理。`grab`、放不下會清掉請求。`motion` 沒有招式時不帶三個欄位，`stage-messages.ts` 的 `motionOf` 補預設。共用契約只做加法(另一條線的測試用三欄位的 `motion`)。

**契約(`src/shared/`)**
- `pack-api/manifest.ts` -- `characterSchema` 加 `stateMoves: withoutProtoKey(z.partialRecord(stateCodeSchema, idSchema)).exactOptional()`(寫法照 `fallback`)；`checkManifest` 加：鍵不在 `states`(`state-move-not-in-states`)、值不是 `moves` 的 key(`missing-state-move`，用 `moveOf`)。
- `pack-api/common.ts` -- 規則末尾加 `state-move-not-in-states`、`missing-state-move`；`src/panels/pack-import.ts` 的 `ISSUE_RULE_TEXTS` 加中文說明。
- `pack-api/messages.ts` -- `frameActorMotionSchema` 加必填 `returning: z.boolean()`；`ActorMotion` 讓它選填。`version.ts` 只改檔頭說明。
- `constants.ts` -- `MOVE_RETURN_SPEED_DIP_PER_SECOND = 300`(放在 `WANDER_SPEED_DIP_PER_SECOND` 附近)。

**世界(`src/overlay/world/`)**
- `wander.ts`
  - `WanderMember` 加選填 `state?: string`(送給包的狀態)與 `stateMove?: MoveRequest | null`(這個狀態的招式，沒有或包出問題時 `null`)。選填，`SceneMember`、`scene.ts` 與其他測試不用改。
  - `MoveLeg` 加 `source: 'pack' | 'state'`；`Leg` 加 `kind: 'return'`(起點、停留點、`startT`、`endT`，速度 `MOVE_RETURN_SPEED_DIP_PER_SECOND`×大小，位置照 `walk` 內插)。`Walker` 加：停留點與到了要恢復的面向、上次的 `state` 與 `stateMove` key、這個狀態期間是否被 `null` 停掉、放下後要先停的記號／到期時間。
  - `update` 在放不下分支之後：(1) 維護停留點(停留中且沒有 → 當下位置；不停留 → 清掉；範圍改變 → 收回)；(2) 偵測狀態改變(`state` 或 `stateMove` key 不同)：重設「被停掉」，中斷正在跑的招式(兩種來源)，回位中不中斷；(3) 包的請求與 `runMove`(4.9)：`null` 停包的招式，或停狀態的招式並記「被停掉」；(4) 回位路線前進，到了站在停留點、恢復面向；(5) 停留中且不在停留點(差距 0.5 以上) → 開始回位；(6) 有狀態的招式且沒被停掉：放下後先停 `pauseOf`，到了(或本來就閒著)從當下位置開始一圈 `source: 'state'`；(7) 其餘照現有停留／遊走。招式開始時若在停留點，記下當時面向供回位後恢復。
  - `motion` 補 `returning`(回位路線為 `true`、`moving: true`)；`face` 在回位中也 return；`grab` 清掉回位(路線變停住)；`drop` 標記放下(停留點下一個 tick 重設成放下處)。
  - 檔頭註解改寫招式那段(4.9 的「停留中跑完留在新位置」改成回位)。
- `wander-stage.ts` -- `moveOn` 把 `sceneMembers` 的成員轉成帶 `state`(`states.ts` 的 `sentState(member.character, member.actor.state)`)與 `stateMove`(`character.stateMoves?.[state]` → `moveOf`；`packHost.troubled(packId)` 時 `null`)再交給 `wanderer.step`；`WanderStageOptions.packHost` 的 `Pick` 加 `'troubled'`(`main.ts` 傳的是整個 pack host，不用改)。檔頭補一句。
- 不用改：`moves.ts`(除非要加回位用的小函式)、`grab.ts`、`proximity.ts`、`renderer/scene.ts`、`host.ts`。

**接線與文件**
- `pack-host/stage-messages.ts` -- `motionOf` 補 `returning`(預設 `false`)，`motion` 為 undefined 時也補。
- `docs/pack-api-v1.md` -- 3.4 加 `stateMoves` 與循環、回位；349 行「跑完」改成回停留點；5.1 停留與回位；7 的 `motion` 加 `returning`；8.2 `stage.move(null)` 停狀態的招式；8.4 包出問題時；9 的 763～764 行把 `stateMoves`、`returning`、回位移出「還沒實作」；第 278 行「較早版本的舞台」那句；11。
- `test/e2e/helpers.ts` -- `writeProbePack` 加選填的 manifest 修改參數(加法；4.11 也可能動這個檔)，讓探針包的 `probe-one` 帶 `stateMoves`；contract-pack 本身不加 `stateMoves`(會讓其他 e2e 的角色在 thinking 時一直跑招式)。
- 新 e2e `test/e2e/state-move.spec.ts` -- 1.1 探針包宣告 `stateMoves: { thinking: 'dash' }`，不呼叫 `stage.move`；`frame` 處理函式看到 `motion.move` 是 `dash`、回到 `null` 再看到 `dash`(第二圈)才寫 done。
- 現有測試工具：`test/overlay/wander.test.ts` 4.9 的 `I/O matrix` 區塊與 `expectTiming`、`expectStandsAt`；`wander-stage.test.ts` 的 `setup`；`test/shared/pack-api/manifest.test.ts`；`test/e2e/move.spec.ts`(範本)。

**Shared files touched:** `src/shared/pack-api/{manifest,common,messages,version}.ts`、`src/shared/constants.ts`、`src/panels/pack-import.ts`、`docs/pack-api-v1.md`、`test/e2e/helpers.ts`。

## Tasks & Acceptance

**Execution(兩個子代理依序):**
1. [x] 契約與世界 -- `src/shared/` 各檔、`src/panels/pack-import.ts`、`src/overlay/world/wander.ts`，與 `test/shared/pack-api/manifest.test.ts`、`messages.test.ts`、`test/overlay/wander.test.ts`(真的 wanderer、假時鐘；矩陣屬於世界的每列一個主路徑；回位測試要讓角色真的離開過停留點，RP-16)。
2. [x] 接線與收尾 -- `wander-stage.ts`、`stage-messages.ts` 與各自測試；`docs/pack-api-v1.md`；`test/e2e/helpers.ts` 與新 e2e；`npm run codemap`。

**Acceptance Criteria:**
- Given manifest 宣告 `stateMoves`，when 安裝，then 寫錯就拒絕並說明；沒有這個欄位的包照常安裝。
- Given 角色在有 `stateMoves` 的狀態，when world 推進，then 不用包呼叫就一直循環，`frame` 的 `motion` 與位置一致；e2e 看得到第二圈。
- Given 停留中的角色，when 招式結束或被中斷，then 走回停留點、期間 `returning` 為 `true`，到了恢復原面向。

## Implementation Notes

- **契約與世界(第一層):** 回位到了恢復的面向，是「第一個離開停留點的招式」開始前的面向；回位途中又開始第二個招式(包叫的或下一圈)，仍恢復那一個，不是第二個開始時的。幾乎垂直地走回時面向不變(跟遊走一樣用 `VERTICAL_WALK_SHARE`)。`goBack` 判斷「已在停留點」的距離是 0.5 DIP(`AT_PLACE_DISTANCE`)。
- **接線(第二層):** `wander-stage.ts` 的 `withState` 每個 tick 把 `sceneMembers` 的成員加上 `state`(`sentState`)與 `stateMove`(`stateMoveOf`:`stateMoves[state]` → `moveOf`;`packHost.troubled(packId)` 時 `null`)再交給 `step`;`proximity`、`stage.fire` 仍用原本的成員。`WanderStageOptions.packHost` 的 `Pick` 加 `'troubled'`,`main.ts` 不用改。
- **e2e 與 spec 字面的差異:** 遊走中的角色一圈跑完，下一圈在同一個 tick 開始,`motion.move` 不會變回 `null`(只有 `step` 從 2 回到 0)。所以 `state-move.spec.ts` 讓探針包的 `probe-one` 同時帶 `defaults.wander.enabled: false`(停住),兩圈之間才有 `move: null`,並順便要求期間看到 `returning: true`(AC3)。contract-pack 本身不改。`writeProbePack` 加選填第 5 個參數 `edit`(改 manifest)。`frame` 處理函式在 Node 用假 `stage` 跑過正常、沒回位、沒招式、只一圈四種序列;Playwright 未執行。
- **文件:** `docs/` 不在 lint 的 oxfmt 範圍,oxfmt 會重排整份 md 的表格，所以 md 沒有格式化。作者文件第 7 節照實作寫明：遊走中一圈接一圈 `move` 不變回 `null`,停住的角色每圈之間 `move: null`、`returning: true`。

- **審查修正(第一層子代理):** P1 補「狀態改變中斷包叫的招式」兩個測試;P2 `Wanderer` 加舞台內部用的 `stop(actorId)`(像「跑完」結束招式，不記「被停掉」),`onSandboxGone` 改用它，換版本後狀態的招式會從頭跑;P3 `noteState` 只在送出的 `state` 改變時中斷包叫的招式(只有 `stateMove` 的 key 變時只中斷狀態的招式);P4 `goBack` 在角色當下位置出了範圍時也重算回位路線;P5 文件補三句(兩圈之間 `move(null)` 沒效果、回位中叫的招式以回位方向為前、不認得的狀態碼只指到 `stateMoves`)。
- **主流程補的兩處:** `test/packs/default-pack.test.ts`、`test/overlay/pack-host-draw.test.ts` 的完整 `motion` 期望值補 `returning: false`(新必填欄位；完整 vitest 才抓到)。

**完整檢查(主流程，2026-12-18，審查修正之後):** `npm run codemap`、typecheck、`npm run lint` 都是 exit 0;vitest 6606 個通過、2 個略過(135 個檔，略過 1 個);`npm run e2e` 53 個全過，含新的 `test/e2e/state-move.spec.ts` 與 4.9 的 `move.spec.ts`。

## Spec Change Log

## Review Triage Log

第 1 輪,2026-12-18。三層:Blind Hunter(BH)、Edge Case Hunter(ECH)、Verification Gap(VG)。

| ID | 發現 | 判定 | 去向 | 依據 |
|----|------|------|------|------|
| VG1 | 包叫的招式被狀態改變中斷，沒有測試 | medium | patch P1 | VG 已驗證；4.12 區塊的狀態改變都發生在狀態的招式或回位中，`member()` 不帶 `state`,把 `noteState` 改成只中斷 `source: 'state'` 不會有測試失敗 |
| VG2 / BH1 / ECH3 | 換版本或移除時 `onSandboxGone` 的 `move(id, null)` 把狀態的招式記成「被停掉」,新版本上台後這個狀態期間不再循環 | medium | patch P2 | `host.ts` 141–144:新版本開機中不算 troubled,所以 `stateMove` 的 key 不變、`noteState` 不重設;`runMove` 看到 `request === null` 且 `source === 'state'` 就設 `stateMoveStopped`。修法是 `Wanderer` 加一個舞台內部用的停止(不記「被停掉」),不是包看得到的介面 |
| ECH4 | 只有 `stateMove` 的 key 變了(包恢復正常、第一次有效繪圖)也會中斷包的招式，重建的沙盒在 `init` 叫的招式會在第一次繪圖時被切掉 | low | patch P3 | `noteState` 對 key 改變也中斷所有招式；矩陣「狀態改變」只說送出的狀態變了。修法是直接改條件:包的招式只在 `state` 變時中斷 |
| BH2 / ECH1 | 回位中範圍縮小、停留點仍在範圍內時，角色從範圍外照原路線內插，畫在範圍外 | low | patch P4 | `goBack` 只在 `leg.to` 跟停留點不同時重算;`update` 後面的 `inside` 檢查因為先 return 跑不到。修法是在既有條件加 `!inside(range, here)`,直接修正 |
| BH3 | 停住的角色在兩圈之間(回位、放下後的停頓)`move(null)` 沒有效果，包停不掉循環 | low | patch P5(文件) | 行為照凍結矩陣「停止：沒有招式時沒效果」;文件 3.4/8.2 沒提這段空窗，補一句說明包要在 `move` 不是 `null` 時再停 |
| BH5 | 回位中 `face` 沒效果，跟 3.4「招式開始前 `face` 照常轉向」互相衝突 | low | patch P5(文件) | 行為照凍結矩陣「回位中轉向」;文件 3.4、8.2 補例外：回位中叫的招式，前方是回位時的面向 |
| BH6 | 文件說匯入頁會指出 `stateMoves` 的哪一個鍵，但不認得的狀態碼(例如 `sleeping`)只指到 `stateMoves` | low | patch P5(文件) | `unrecognized_keys` 的路徑只到 `stateMoves`(`manifest.test.ts` 1042–1045 就這樣預期);改寫文件那句 |
| ECH2 | 重算回位時起點剛好等於停留點，距離 0 會把面向設成 left、多一個 tick 的 `returning` | low | 駁回 | 要範圍縮小且角色和停留點被收到同一點才會發生，下一個 tick 就恢復原面向；修法要加新的判斷 |
| BH4 | 放下後的停頓期間狀態改變:換成沒招式的狀態會再停一整段，換成有招式的狀態沿用舊的到期時間 | low | 駁回 | 使用者看到的只是多停一會兒或等原本的停頓結束，仍符合「放下後先停一下」;要在 `noteState` 加分支 |
| BH7 / ECH5 | 範圍放不下時清掉停留點，之後以範圍中央為新停留點；放不下中斷的招式不回位 | false | 駁回 | 放不下時 4.8 的規則已把角色放到範圍中央，角色真的在那裡，以那裡為停留點跟「停留點＝開始停留時的位置」一致;`placeFacing` 在 `keepPlace` 重設，`stateMoveAfter` 在後面的分支重設 |
| BH8 | wander-stage 沒測跨 tick 的「對應後同狀態」與 troubled 恢復 | false | 駁回 | 只缺測試、沒有錯誤行為;`sentState` 對應已有 wander-stage 測試，同狀態不中斷與 troubled 恢復在 `wander.test.ts` 的「狀態循環」「包出問題」已測 |
| BH9 | sprint-status 與 spec 的狀態不同步、Tasks 沒勾 | false | 駁回 | step 5 才同步成 review;勾 Tasks 屬於改這份 spec |
| BH10 | 審查 diff 沒有 CODEMAP 和 spec;e2e 沒在 Electron 跑過 | false | 駁回 | spec 依規則只給 ECH;CODEMAP 是產生的;e2e 在審查後的完整檢查跑 |

## Design Notes

- **狀態的招式放在 member 上，** 不另開呼叫：狀態每個 tick 都在 StageView 裡，`wander-stage` 算好交給 `step`，跟遊走參數一樣；世界只比對上一個 tick 有沒有變。
- **停留點只在 `update` 維護：** 停留與否本來就在 `step` 才生效(4.8)，所以 `hold` 和 `move` 同一次處理裡的先後不影響停留點。
- **包出問題時不給狀態的招式：** 畫佔位時看到一個方塊衝來衝去，會以為壞了；`onSandboxGone` 已經 `move(id, null)` 停包的招式。
- **回位不經過 4.9 的段落：** 回位是舞台自己的移動，用一條直線路線(像 `walk`)，不翻轉、不夾邊(停留點本來就在範圍內)。

## Verification

**Commands:**
- `npx vitest run test/overlay/wander.test.ts test/overlay/wander-stage.test.ts test/overlay/stage-messages.test.ts test/overlay/moves.test.ts test/shared/pack-api test/panels/pack-import.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤
- 預覽通過後才跑完整 vitest、lint、e2e(一次)

**Manual checks:**
- 使用者預覽：repo 外的預覽包改版，三隻：工作中自動一直衝刺(遊走)、停住的角色衝出去再走回來並轉回原方向、停住的角色在工作中循環(每圈回原位)。
