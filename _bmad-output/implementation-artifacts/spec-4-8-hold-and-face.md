---
title: 'Story 4.8 包請角色停下、恢復遊走與轉向'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: 'b1ab482c831ebf8b1c2c8c9bf71603931067ea83'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色包呼叫 `stage.hold`、`stage.face` 現在沒有任何效果：沙盒送得出去、pack-host 會檢查，但沒有接到世界。所以「坐下來工作」的角色會一邊坐一邊被遊走拖著走(FR18)。

**Approach:** 把通過檢查的 `hold`、`face` 接到 `overlay/world` 的遊走：`hold(true)` 讓角色停在原地，`hold(false)` 恢復遊走，`face` 讓角色轉向。使用者的設定(是否遊走)和使用者的手(捏起來)永遠優先於包。

**來源:** `epics.md` Story 4.8、架構 AD-18、AD-27。使用者不在，spec 依授權代為核准;代決的事列在「使用者不在時代決的事」。

## Boundaries & Constraints

**Always:**
- 優先順序：被捏起來 > 使用者的「是否遊走」關閉 > 包的 `hold` > 遊走。
- 包的 `hold` 是「這隻角色目前要不要停住」的記號，記在世界裡。使用者關閉遊走或正捏著角色時，記號照樣更新，但畫面上不起作用;等使用者重新打開遊走或放開角色，才照最後的記號走。
- `hold(false)`、捏起來放開、使用者重新打開遊走，三者的恢復方式一樣：先照平常停一段時間，再從當下位置走。
- 角色不倒退走：正在走的角色被 `face` 轉到另一邊時，就地停下，之後照平常再出發。
- 角色離場，記號跟著消失。包的沙盒沒了(執行失敗、換版、移除)時，它的角色的記號全部解除，因為新的沙盒不知道舊的說過什麼。
- 「停留中」＝使用者關閉遊走，或包的記號是停住。只在一個地方判斷，Story 4.9 要拿來用。
- `frame.motion` 跟畫面一致：停住時 `moving` 是 `false`;轉向後下一則 `frame` 的 `facing` 是新方向。

**Never:** 不給包座標，包也不能指定位置;不做 4.9 的招式、`stage.move`、`motion` 新欄位;不改 `hold`／`face` 的訊息格式與沙盒;不改遊走的挑點規則;不碰 `src/main/`;不做 4.6 的發射;程式、測試、文件不寫真實作品或角色名稱。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 走到一半停下 | 角色正在走，`hold(true)` | 下一個 tick 起停在當下位置不動，`moving: false` | N/A |
| 恢復 | 停住的角色，`hold(false)` | 先停一段時間，再從原地走 | N/A |
| 重複呼叫 | 每則 `frame` 都 `hold(true)`，或沒停住時 `hold(false)` | 跟呼叫一次一樣，不重算停留時間 | N/A |
| 轉向 | 站著(含被包停住)，`face('right')` | 馬上面向右、位置不變 | N/A |
| 走路中轉向 | 正往左走，`face('right')` | 就地停下、面向右，之後照平常再走 | N/A |
| 走路中同方向 | 正往左走，`face('left')` | 繼續走，沒有變化 | N/A |
| 使用者設不遊走 | 是否遊走關閉，`hold(false)`／`face` | 不動、不轉向 | 不報錯 |
| 重新打開遊走 | 關閉期間包呼叫過 `hold(true)` 或 `hold(false)` | 打開後照最後一次的走:停住／恢復遊走 | N/A |
| 被捏著 | 捏著時 `hold(false)`／`face` | 照樣跟著游標、不轉向 | 不報錯 |
| 停住的被捏走 | 包停住的角色被拖到別處放開 | 停在放下的地方 | N/A |
| 捏著時解除 | 停住的角色被捏著時 `hold(false)`，再放開 | 放開後先停一段時間，再從放下處走 | N/A |
| 沙盒沒了 | 包停住角色後執行失敗、重建或換版 | 角色恢復遊走 | N/A |
| 不是自己的角色 | 對別包的 `actorId` 呼叫 `hold`／`face` | 沒有效果 | 整則丟棄，記 `packId`(`not-own-actor`) |

</frozen-after-approval>

## 使用者不在時代決的事

授權：使用者 2026-12-16 說「今天晚上八點前 你都可以自主推進進度 無需問我」「都已建議去做」。以下都可以改。

| # | 題目 | 選了什麼 | 為什麼 | 要改的話 |
|---|------|----------|--------|----------|
| 1 | spec 核准、要不要拆 | 代為核准、不拆 | 停下、恢復、轉向是同一件事 | -- |
| 2 | 使用者關掉遊走時包說了 `hold(false)`，之後又打開遊走 | 記得最後一次說的，打開後照走 | 如果整個忽略，包以為已經解除、舞台卻還記得停住，角色會永遠站著 | `world/wander.ts` 的 `hold` |
| 3 | `hold(false)` 後馬上走還是先停一下 | 先停一段時間(活動量「中」是 5～10 秒) | 跟放開捏起來的角色一樣，4.4 已定 | `world/wander.ts` 的 `update` |
| 4 | 走到一半被要求轉到另一邊 | 就地停下、轉過去，停一段時間再走 | 不停的話會倒退走 | `world/wander.ts` 的 `face` |
| 5 | 使用者關掉遊走時 `face` 也沒效果 | 照需求做，事後也不補轉 | AC 明寫「不生效」 | 同上 |
| 6 | 「是否遊走」是包自己預設關的，算不算 | 算，看最後生效的值，不看是誰設的 | 編輯頁上看到的就是關。想停著又能轉向的包，改用預設遊走加 `hold(true)` | 同上 |
| 7 | 包當掉時，停住的角色怎麼辦 | 解除停住，恢復遊走 | 重開的包不記得自己叫過停，沒人會解除 | `pack-host/host.ts` 的 `onSandboxGone` |
| 8 | 使用者預覽 | 先做審查與測試，預覽留到明天 | 使用者不在 | -- |

## Code Map

- `src/overlay/world/wander.ts` -- 遊走純邏輯。
  - `Walker`(約 204 行)加 `wanders: boolean`:上一次 `step` 時生效的 `wander.enabled`,給 `face` 判斷;`arrive`、`update` 都要設，`update` 要在 `held` 提早 return **之前**設。
  - `createWanderer` 內加 `onHold: Set<string>`(actorId),不放在 `Walker`:包可能在 canvas 還沒放好、還沒有 walker 時就呼叫。`step` 開頭刪 walker 的地方，一起刪掉不在 `onStage` 的。
  - 加 `staysPut(member)`:`!member.wander.enabled || onHold.has(member.key)`,取代 `arrive`、`update` 裡對 `member.wander.enabled` 的判斷。這就是「停留中」的唯一判斷處。
  - `Wanderer` 加 `hold(actorId, on)`:只改 `onHold`,下一次 `step` 生效(現有 `!enabled` 分支會就地停、現有「wandering again」分支會先停一段時間)。加 `face(actorId, facing, t)`:沒有 walker、`held`、`!wanders`、或面向沒變 → 不做事;否則改 `facing`,正在走就改成停在 `positionAt(leg, t)`、`untilT: Infinity`(下一次 `step` 會改成先停一段時間)。
  - 檔頭註解加一段，`motion` 的「as of the last step, or since then picked up or put down」補上轉向。
- `src/overlay/world/wander-stage.ts` -- `WanderStage` 加 `onCall(packId, call: StageCall)`(跟 4.6 同名同簽名)與 `onSandboxGone(packId)`。`onCall`:`stage.hold` → `wanderer.hold`;`stage.face` → `wanderer.face(…, time())`;其他型別不處理。`onSandboxGone`:用 `pack-host/rules.ts` 的 `actorsByPack(view().actors)` 找該包的角色，各 `wanderer.hold(id, false)`。
- `src/overlay/pack-host/host.ts` -- 檢查(`receive`,745-789 行)已完成，不改。`PackHostOptions` 加 `onSandboxGone?: (packId) => void`(預設空函式),在 `removeFrame`(423 行)確定有 iframe 被移除之後呼叫:`fail` 與 `destroy` 都經過它，而且都在新沙盒 `start` 之前。更新檔頭 40-42 行與 `onCall` 註解。
- `src/overlay/main.ts` -- `createPackHost` 加 `onCall`、`onSandboxGone`,轉給 `wandering`;檔頭註解補一段。
- `src/shared/pack-api/stage.ts:12-13`、`messages.ts:200-207` -- 只改註解(`hold`、`face` 已有行為;`facing` 也會因為 `stage.face` 改變)。
- `docs/pack-api-v1.md` -- 5.1 加「包請角色停下」一條，「面向」補 `stage.face`;第 7 節 `motion.facing` 補一句;8.2 表格兩列、「行為在 Epic 4 才加入」那句只剩 `fire`、新增「`stage.hold` 與 `stage.face`(定案)」一段(優先順序、恢復方式、走路中轉向、只在狀態改變時呼叫而不要每格呼叫 `face`、要固定面向就先 `hold(true)`、沙盒重建後要重新 `hold`、1.0 也能用);8.4 失敗處理補「停住會解除」。
- 現有測試：`test/overlay/wander.test.ts`(`run`、`runUntil`、`member`、`position`、seededRandom)、`grab.test.ts`、`wander-stage.test.ts`(`setup` 的假 wanderer 要補新方法)、`pack-host.test.ts:910`(不屬於該包，`hold` 已測;補 `face`)、`showReady`。
- **Shared files touched:** `src/shared/pack-api/stage.ts`、`messages.ts`(只改註解)、`docs/pack-api-v1.md`。

## 跟還沒合併的 story 的重疊(合併順序 4.10 → B7 → 4.6 → 這個)

| 檔案 | 跟誰 | 怎麼合 |
|------|------|--------|
| `src/overlay/world/wander-stage.ts` | 4.6 | 兩邊都加了 `onCall`:合成一個，先放這裡的 `hold`／`face` 兩個分支，再接 4.6 的 `stage.fire`。4.6 註解「Only `stage.fire` does anything」要改。`onSandboxGone` 直接留 |
| `src/overlay/main.ts` | 4.6 | `createPackHost` 的 `onCall` 兩邊內容一樣，留一份;`onSandboxGone` 留著 |
| `src/overlay/pack-host/host.ts` | 4.6、4.10 | 檔頭與 `onCall` 註解兩邊都改：用 4.6 的文字，把「Story 4.8 才做」改成已完成。`removeFrame` 只有這裡改 |
| `src/shared/pack-api/stage.ts` | 4.6 | 檔頭「`hold` and `face` act … only from Story 4.8」那句拿掉 |
| `docs/pack-api-v1.md` | 4.6、4.10 | 8.2 的「行為在 Epic 4 才加入」那句整句刪掉(三個都做完了);其餘兩邊都留 |
| `test/overlay/wander-stage.test.ts` | 4.6 | `setup` 兩邊加的東西都留 |
| `CODEMAP.md` | 全部 | 合完跑 `npm run codemap` |

## Tasks & Acceptance

**Execution:**
- [x] `src/overlay/world/wander.ts` -- 加 `hold`、`face`、`staysPut` -- 停下、恢復、轉向的行為。
- [x] `src/overlay/world/wander-stage.ts`、`src/overlay/pack-host/host.ts`、`src/overlay/main.ts` -- 接線與沙盒沒了時解除 -- 包的呼叫才到得了世界。
- [x] `src/shared/pack-api/stage.ts`、`messages.ts`、`docs/pack-api-v1.md` -- 註解與作者文件 -- 包作者知道怎麼用。
- [x] 測試 -- 矩陣每列各一個主路徑;`wander.test.ts` 用真的 wanderer、`wander-stage.test.ts` 測 `onCall`／`onSandboxGone`、`pack-host.test.ts` 測失敗與換版時通知、`face` 對別包角色丟棄。
- [x] `test/e2e/` -- 加一個最小的端到端：1.1 包呼叫 `face('right')` 後，`frame` 的 `motion.facing` 變成 `right` -- `main.ts` 的接線沒有單元測試跑得到(RP-14)。

**Acceptance Criteria:**
- Given 包在角色進入某狀態時呼叫 `hold(true)`、離開時呼叫 `hold(false)`，when 角色正在遊走，then 進入後停在原地，離開後停一下再從原地走。
- Given 沒有呼叫 `hold`／`face` 的包，when 角色遊走、被捏起來、使用者開關遊走，then 跟現在完全一樣。
- Given 任何呼叫，when 包收到 `frame`，then 訊息裡沒有座標。

## Implementation Notes

**做了什麼（2026-12-16）**

- `world/wander.ts`：加 `onHold`(包叫停的 actorId)、`staysPut`(「停留中」唯一判斷處，`arrive` 與 `update` 都改用它)、`hold`、`face`;`Walker` 加 `wanders`。離場時 `step` 一起刪掉 `onHold` 裡的記號。
- `world/wander-stage.ts`：加 `onCall`(`stage.hold`、`stage.face`,其他型別不處理)與 `onSandboxGone`(用 `actorsByPack` 找該包在場的角色，各解除一次)。
- `pack-host/host.ts`：加 `onSandboxGone`,在 `removeFrame` 確定有 iframe 並移除之後通知(`remove()` 丟例外也照樣通知)。訊息檢查沒有改。
- `main.ts`：`createPackHost` 接上 `onCall`、`onSandboxGone`。
- `shared/pack-api/stage.ts`、`messages.ts` 只改註解;`docs/pack-api-v1.md` 照 Code Map 改 5.1、7、8.2、8.4,另外在第 11 節的「已定案」清單補一句。`fire` 仍寫「Epic 4 才加入」,等 4.6 合併時處理。
- 測試：矩陣 13 列都有。遊走的 11 列在 `wander.test.ts`(真的 wanderer);「沙盒沒了」在 `pack-host.test.ts`(執行失敗、換版)與 `wander-stage.test.ts`;「不是自己的角色」在 `pack-host.test.ts`。另加一個「還沒放上台就先 `hold`、離場後記號消失」。
- e2e：新檔 `test/e2e/face.spec.ts`(只寫，沒有跑)。`helpers.ts` 的 `probeEntryWithFrame` 讓處理函式用得到 `stage`,`writeProbePack` 加選填的 `apiVersion`。

**過程中決定的**

- e2e 的包先 `hold(true)` 再 `face`,而且角色只要走動過就回報 `moved` 讓測試失敗。只看 `facing` 變成 `right` 不夠：接線拿掉時，角色過幾秒自己往右走也會是 `right`(RP-16)。
- `wander.test.ts` 的 `walking` 從 4.4 的 describe 搬到檔案最上層，兩個 describe 共用，內容沒改。
- `CODEMAP.md` 不用更新(`codemap:check` 通過)。

**驗證**

- `vitest run` 四個檔(`wander`、`wander-stage`、`grab`、`pack-host`)：117 個全過。
- `npm run typecheck`：無錯誤。改過的檔案已用專案的 oxfmt 排版。
- e2e 的 `frame` 處理函式用假的 `stage` 在 Node 跑過：有接線時回報 `right`,沒接線時回報 `moved`。這只驗證了函式本身，真的 Electron 還沒跑。
- 沒跑：完整 `npm test`、lint、depcruise、e2e、實際畫面。

**還沒蓋到的**

- `main.ts` 的 `onSandboxGone` 那一行沒有測試跑得到(RP-14)：拿掉它，所有測試仍會通過。兩端(`host.ts` 的通知、`wander-stage.ts` 的解除)各有單元測試。

**核對(主流程，同日)**

- 逐行看過 diff,矩陣 13 列都有測試而且有跑過。使用者不在，照代決第 8 項先進審查，`user_preview` 保持 `pending`,明天看完再改。
- 上面「還沒蓋到的」補上了:`face.spec.ts` 加第二個測試，session 那一輪結束時讓停住角色的沙盒故意失敗，重建後的沙盒什麼都不呼叫，要看到角色又走起來。`main.ts` 少了 `onSandboxGone` 那行就會逾時失敗。

**審查後的修正（2026-12-16）**

- 行為沒改，`src/` 只動註解(`wander.ts`、`stage.ts`)。
- `docs/pack-api-v1.md`：第 7 節寫明 `stage.face` 通常在下一則 `frame` 生效與兩個例外;8.2 寫明任何走法被轉向都會停、`face` 沒效果的三種情況與補救、想站著又能轉向要用 `hold`、`hold(false)` 只影響被停住的角色。
- `wander.test.ts` 加 3 個測試：在台上時關掉、打開遊走後的 `face`,以及站著一直轉向不會重算停留時間。
- 驗證：`vitest run` 的 `wander.test.ts`、`stage.test.ts` 共 52 個全過;型別檢查在下面的完整檢查一起跑。

**完整檢查(主流程，2026-12-16 18:00，審查修正之後)**

- `npm run codemap`：`CODEMAP.md` 沒有變動。`npm run typecheck`：無錯誤。`npm run lint`(含排版檢查)：通過。
- `vitest run` 全部：6276 個通過、2 個略過(124 個檔通過、1 個略過)。
- e2e 只跑了 `test/e2e/face.spec.ts` 單檔，真的 Electron,2 個全過(17:54)。那次在審查修正之前;之後 `src/` 只動註解。
- 整套 e2e(18:03～18:05，審查修正之後，先重跑過 vitest)：48 個全過，含 `face.spec.ts` 的 2 個。

**2026-12-17 收尾：** 已與 4.10、B7、4.6 合併（兩份 `onCall` 合成一個），檢查與 e2e 49 個全過。使用者決定直接通過預覽（`user_preview: approved`），代決照現狀保留；預覽時停走預覽包沒有上台，畫面沒有實際看過，之後不喜歡再改。`epics.md` 4.8 已照代決第 2 項改寫。下面是當時的接手清單，留作紀錄。

**還沒做、接手從這裡開始（已完成）**

1. 使用者還沒看過畫面(`user_preview: pending`)。清單和預覽用的包在共用筆記資料夾的 `4-8-preview/`。
2. 使用者看完同意：`user_preview` 改 `approved`、本檔 `status` 改 `done`;`epics.md` 4.8 的「不生效」照代決第 2 項改寫。要改行為的話，改的地方見「使用者不在時代決的事」，改完只重審動到的部分。
3. commit 由使用者執行，訊息在共用筆記資料夾的 `4-8-commit-msg.txt`。合併順序與衝突處理見「跟還沒合併的 story 的重疊」。

## Spec Change Log

## Review Triage Log

BH＝Blind Hunter,ECH＝Edge Case Hunter,VG＝Verification Gap。第 1 輪(2026-12-16)。

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| BH1 | 幾乎垂直走的角色被 `face` 也會停，文件只寫「往另一邊走的」會停 | low | `face` 只比 `walker.facing`,垂直走時面向是舊的，確實會停;行為照凍結規格「轉到另一邊時就地停下」 | patch:改文件與註解，不改行為 |
| BH2 | 角色還沒放上台時 `hold` 記得、`face` 不記得，文件沒說 | low | canvas 未放時沒有 walker,`face` 直接返回;只在啟動很短的時間 | patch:文件補上 |
| BH3 | 先 `hold` 再 `face` 時角色正被捏著，放開後面向是舊的，文件沒說怎麼補救 | low | 屬實;凍結規格定「事後不補轉」 | patch:文件寫補救方法 |
| BH4 | 包自己把遊走預設關掉時 `face` 永遠沒用，文件沒給替代做法 | medium | 代決第 6 項有寫替代做法，但沒進作者文件，包作者會卡住 | patch:文件補一句 |
| BH5 | `hold(false)` 的說明沒講「只對被停住的角色」 | low | 沒停住的角色呼叫後照原樣走，文件讀起來像會先停 | patch:改文件 |
| BH6 | `onSandboxGone` 沒包 try/catch,丟例外會中斷失敗處理 | low | 現在的回呼只查表和刪 Set,丟不出例外;同檔的 `onCall` 也沒包 | 拒絕:替沒證明會發生的狀況加防護 |
| BH7 | 「移除」「不相容」「還在要入口就銷毀」沒測 | low | 全走同一個 `destroy` → `removeFrame`,已測執行失敗與換版兩條 | 拒絕:照測試政策只測主路徑 |
| BH8 | `epics.md` 與 epic-4-context 寫「不生效／無效」，跟「記得最後一次」不一致 | medium | 屬實;4.9 會讀 epic-4-context | patch:epic-4-context 補一句;`epics.md` 等使用者確認代決第 2 項後再改 |
| BH9 | 停住時換螢幕或改大小沒測，文件沒說會被收回範圍 | low | 走的是「不遊走」同一條分支，已有測試;5.1「範圍」已寫停著的會收回 | 拒絕 |
| BH10 | 呼叫超過頻率被丟時，漏掉的 `hold(false)` 會讓角色一直站著 | low | 上限每秒 120 則，只在狀態改變時呼叫碰不到;8.4 已寫超過會丟 | 拒絕 |
| BH11 | `untilT`、`drop`、放開那段註解只提「不遊走」 | low | 屬實(RP-25) | patch |
| BH12 | e2e 沒走 `hold(false)`、沒證明走到一半停下、沒測 1.0 包的鏡像 | low | 前兩項在 `wander.test.ts` 用真的 wanderer 測;鏡像只看 `facing`,`scene.test.ts` 已測 | 拒絕 |
| ECH1 | 在 `init`、`spawn` 裡呼叫時，同一個 tick 的 `frame` 已送出，下一則還是舊的 | low | `host.ts` 的 `tick` 把 `init`／`spawn` 和 `frame` 一起送，屬實 | patch:文件寫明 |
| ECH2 | 垂直走被 `face` 取消，文件漏寫 | low | 同 BH1 | patch(併入 BH1) |
| ECH3 | 使用者剛關掉遊走、下一個 tick 還沒到時 `face` 仍會生效 | low | 屬實，但最多差 33 毫秒，等同包早一格呼叫 | 拒絕:要多傳一份設定進來 |
| ECH4 | 「使用者永遠優先」的說法對 `face` 差一個 tick | low | 同 ECH3 | 拒絕 |
| VG1 | `face` 只測過一出場就不遊走的角色，沒測在台上被切換的 | gap | 預先驗證：刪掉 `update` 裡更新 `wanders` 那行，測試仍全過;屬 AC 第三條主路徑 | patch:補兩個斷言 |
| VG2 | 沒測「站著轉向不會重算停留時間」 | gap | 預先驗證屬實;壞掉的話常轉頭的角色永遠不會再走，屬「恢復遊走」主路徑 | patch:補一個比較 |
| VG3 | 站著的角色剛好要走時，下一則 `frame` 可能是走的方向 | low | `step` 在組 `frame` 之前，屬實 | patch(併入 ECH1) |
| VG4 | 垂直走也會停，文件漏寫 | low | 同 BH1 | patch(併入 BH1) |

## Design Notes

- `hold` 用記號(下一個 tick 生效)而不是立刻改路線：遊走的每一次換路線都在 `step`,停留中的判斷就只剩一處;差距最多一個 tick(約 33 毫秒)。`face` 要立刻停在當下位置，所以帶 `t`(跟 `grab` 一樣)。
- `held`(使用者捏著)與 `onHold`(包叫它停住)是兩件事，命名分開。

## Verification

**Commands:**
- `npx vitest run test/overlay/wander.test.ts test/overlay/wander-stage.test.ts test/overlay/grab.test.ts test/overlay/pack-host.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤

**Manual checks (if no CLI):**
- 使用者預覽：見共用筆記資料夾的 `4-8-preview/`。
