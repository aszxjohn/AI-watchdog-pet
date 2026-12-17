---
title: 'Story 4.10 狀態廣播'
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

**Problem:** 角色包知道別的角色進場、離場、被捏、靠近，但不知道別的角色狀態變了(例如出錯、做完),所以角色不會對彼此的工作狀況有反應(FR15)。

**Approach:** pack-host 每個 tick 比對 StageView 各 actor 的狀態，跟上個 tick 不同就產生一則 `state-broadcast`(`actorId`＋狀態碼),放進下一則 `frame`,送給所有有角色在場、宣告 API 1.1 以上的包。

**已定案(使用者 2026-12-11、2026-12-16):** 進場(含換角色)當下的狀態不送;屬於 API 1.1,不升 minor;同包不過濾，自己角色的也收到;只帶 `actorId` 與狀態碼。

**決定(使用者 2026-12-16):** 送真正的狀態，不經 `fallback`:某隻角色出錯了、它的包沒畫「出錯」而改演別的，別人收到的仍是 `error`(跟 `init` 給別包狀態的方式一致)。「1.1 的包在真的沙盒裡收到事件」的 e2e 拆到 4.7(已記進 deferred-work)。

**不在這裡做(使用者 2026-12-16):** 「指向的」互動(角色主動對指定的一隻或多隻角色做互動)另開 story,已記進 deferred-work;這裡只做廣播。

## Boundaries & Constraints

**Always:**
- `state-broadcast` 只由 `overlay/pack-host` 產生，每個 tick 只算一次(不是每個沙盒各算一次),沒有沙盒就緒時也照算。
- 排在同一個 tick 的 world 事件(`enter`、`leave`、`grab`、`proximity`)之後;多隻同時變時照 StageView 的順序。
- 收件、保留、上限沿用現有規則(`composeTick`):被跳過的 tick 不漏，最多留 256 則，`init` 之前的不補。
- 事件欄位只有 `type`、`actorId`、`state`,schema 為 strict;`state` 是 StageView 的原狀態。
- 共用合約只新增。

**Never:** 不改 `init`、`spawn`、`frame.actors[].state` 的內容與 `fallback` 規則;不在 `enter` 帶狀態;不改 1.0 包收到的內容;不做 `hit`、發射、同包專屬反應(4.7);不改 e2e;不碰 `src/main/`。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 狀態改變 | 在場的 A 從 `working` 變 `error` | 每個 1.1 包的下一則 `frame` 有一則 `{ type:'state-broadcast', actorId: A, state:'error' }`,A 自己的包也有 | N/A |
| 不經 `fallback` | A 從 `working` 變 `done`,它的包把 `done` 對應成 `waiting` | 廣播是 `done`;A 自己的包在 `frame.actors[].state` 看到的照舊是 `waiting` | N/A |
| 沒變 | 狀態跟上個 tick 一樣 | 不送 | N/A |
| 進場 | 新 actor 出現時已是 `thinking` | 只有 `enter`;之後變 `done` 才送 | N/A |
| 換角色 | 同一個 session 換成新 `actorId` | 新舊都不送狀態 | N/A |
| 離場 | actor 離場 | 只有 `leave`;不再記它的狀態 | N/A |
| 暫停後恢復 | 暫停期間變了幾次 | 恢復後的第一個 tick 只送最後的狀態(跟暫停前相同就不送) | N/A |
| 1.0 包 | 1.0 包有角色在場 | 收不到，`enter`/`leave` 照收;它的角色變狀態時 1.1 包照樣收到 | N/A |
| 隱私 | 兩包同場 | 事件裡沒有別包的 `packId`、`characterId`、顯示名稱、`sessionKey` | N/A |

</frozen-after-approval>

## Code Map

- `src/shared/pack-api/messages.ts:206-216` -- 新增 `stateBroadcastEventSchema`(strict;`state` 用檔內已有的 `stateCodeSchema`),加進 `frameEventSchema`;沙盒 bootstrap 用 `stageMessageSchema` 檢查收到的訊息，沒進 union 整則 `frame` 會被丟。更新 union 註解。
- `src/shared/pack-api/version.ts:19-30,85-95` -- 比照 `PROXIMITY_API_VERSION` 新增 `STATE_BROADCAST_API_VERSION`(1.1);`PACK_API_VERSION` 註解把「another actor's state changing」從未做移到已做。
- `src/overlay/pack-host/broadcast.ts`(新) -- 純邏輯，形狀比照 `world/proximity.ts` 的 `createProximity().update()`:`createStateBroadcasts()` → `update(actors: readonly Pick<StageActor,'actorId'|'state'>[]): FrameEvent[]`,記每個 `actorId` 上次的狀態：沒記過 → 只記;不同 → 送並更新;不在清單 → 忘掉。
- `src/overlay/pack-host/host.ts:964-1010` -- `tick()` 開頭、沙盒迴圈外呼叫 `update(latest.actors)`,結果接在 `events` 後面，迴圈裡 `composeTick` 的 `events` 改用合併後的。`latest` 由 `onView` 更新，跟 world 同一份 view,所以記下進場狀態的 tick 就是送 `enter` 的 tick。更新檔頭註解。
- `src/overlay/pack-host/stage-messages.ts:38-49,195-204` -- `EVENT_API_VERSIONS` 補一列(漏了會編譯失敗);檔頭註解補一種事件。`composeTick` 不改：它已會累積、截斷、`init` 時清空。別包狀態在 `init` 已是原狀態(`state: actor.state`),己方的經 `sentState`。
- `docs/pack-api-v1.md` -- 第 7 節：`events[]`(417 行)之下、`proximity` 之後加 `state-broadcast`;417 行「可能收不到」的列舉補上它;431 行「`init` 裡別包狀態之後不會更新」改寫：1.0 維持，1.1 靠 `state-broadcast` 更新。要寫明：己方角色要畫什麼以 `frame.actors[].state` 為準(經 `fallback`,可能跟廣播不同);別包新角色進場時的狀態無從得知，要等它第一次改變;同一個 tick 內或暫停中變來變去只送最後的;包沒有己方 actor 的期間收不到，回來時沒有新的 `init`,之前記的可能過時。第 9 節 650 行「還沒實作」拿掉「別的角色狀態改變」。
- 測試：新增 `test/overlay/broadcast.test.ts`;改 `test/overlay/pack-host-draw.test.ts`(`setup`/`showReady`/`lookOf(…, '1.1')` 現成)、`test/overlay/stage-messages.test.ts`(961、985 行的 1.0 與隱私測試，`EVENT_KEYS`)、`test/shared/pack-api/messages.test.ts`(比照 438 行)。
- **Shared files touched(只新增):** `src/shared/pack-api/messages.ts`、`version.ts`、`docs/pack-api-v1.md`。B 線在 `src/main/`,不重疊。

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/pack-api/messages.ts`、`version.ts`、`src/overlay/pack-host/stage-messages.ts` -- 事件 schema、版本常數、1.0 濾掉 -- 兩端合約。
- [x] `src/overlay/pack-host/broadcast.ts`(新)、`host.ts` -- 每 tick 比對並接進 events -- AD-18 指定由 pack-host 發出。
- [x] `docs/pack-api-v1.md` -- 寫進給角色包作者的合約。
- [x] vitest 測試 -- 矩陣每一列至少一個測試;`host.ts` 的接線用兩包(1.1 與 1.0)驗。

**Acceptance Criteria:**
- Given 兩包的角色同場，一包宣告 1.1、一包宣告 1.0,when 其中任何一隻的狀態改變，then 只有 1.1 的包在下一則 `frame` 收到一則 `state-broadcast`,1.0 的包只照舊收到它的 `frame`。
- Given 現有的角色包(都沒處理這個事件),when 任何角色的狀態改變，then 角色照常演出，不報錯，畫面跟 4.5 一樣。

## Implementation Notes

- **做了什麼:** `messages.ts`(`stateBroadcastEventSchema`,進 `frameEventSchema`)、`version.ts`(`STATE_BROADCAST_API_VERSION` = 1.1)、`stage-messages.ts`(`EVENT_API_VERSIONS` 補一列)、`pack-host/broadcast.ts`(新，`createStateBroadcasts().update()`)、`host.ts`(`tick()` 開頭算一次，接在 world 事件後)、`docs/pack-api-v1.md` 第 7、9 節。`composeTick` 沒改。
- **spec 沒列、多動的:** 文件第 7 節「共同的欄位」原本寫 `state` 一律經 `fallback`,補上例外(`init` 的別包 actor 與 `state-broadcast` 是原狀態);`src/overlay/main.ts` 只改檔頭註解;`CODEMAP.md` 重新產生。
- **核對(本 session):** 讀過整份 diff。矩陣每列都有測試且有跑：狀態改變、沒變、進場、換角色、離場(`broadcast.test.ts`);狀態改變、不經 `fallback`、進場、暫停後恢復、1.0 包(`pack-host-draw.test.ts`,1.1 與 1.0 兩包同場);1.0 包、隱私(`stage-messages.test.ts`)。4 檔 249 項全過、`npm run typecheck` 無錯誤。
- **沒驗證:** 1.1 包在真的沙盒收到事件(拆到 4.7);完整 `npm test`、lint、e2e 在審查後才跑;沒有實際跑 app 看畫面。

### 審查修正

- 三層審查 16 條(見 Review Triage Log):沒有需求或規格層級的問題，執行邏輯沒改;修 14 條、拒絕 2 條。
- 測試：補「兩包都宣告 1.1,同一個 tick 都收到同樣兩則、`done` 沒被對應」(`pack-host-draw.test.ts`);補「bootstrap 把帶 `state-broadcast` 的 `frame` 交給契約包，它沒處理也照常回 `draw`」(`routing.test.ts`)。
- `docs/pack-api-v1.md`:2.1 的 `apiVersion`(1.0、1.1 都接受);3.2 補 `fallback` 的例外;第 7 節補：`spawn` 的狀態已經過 `fallback`、舞台沒有 tick 的四種情況、改變後馬上離場只有 `leave`、沒有己方角色後要忘掉別包的記錄、查不到 `actorId` 怎麼辦、被上限丟掉的不補送。
- 全套檢查(2026-12-16):codemap、typecheck、lint、depcruise 通過;完整 vitest 6285 項通過、2 項略過(不是這次新增)。`npm run e2e` 46 項全過(1.0 包的真沙盒流程沒壞)。

### 使用者不在時代決的事

使用者 2026-12-16 下班，由主 session 轉達：20:00 前不要問，照建議做。

- **契約包入口的測試要不要加**(審查 BH 第 4 條):選「加」。「沒處理該事件的包不報錯」是 epics 的驗收條件，原本只因契約包是 1.0、收不到才成立;多一個單元測試就能真的驗到，不動 e2e。
- **`apiVersion` 表格「目前是 `1.0`」是 4.1 留下的舊句子，要這次修還是延後**:選「這次修」。改一句就好，不修的話，照表寫 1.0 的作者收不到這個事件。
- **`epic-4-context.md` 要不要一起改**:選「改」。主 session 只要求把 Story 4.11 加進 `epics.md` 與 `sprint-status.yaml`;不改的話，下一個 story 載入的摘要會少了 4.11。只加兩行，沒有重新產生整份。
- **沒有代決的:** Story 4.11 還沒定的 5 題(能不能指向別包等),留在 `epics.md` 問使用者。

## Spec Change Log

## Review Triage Log

| 來源 | 發現 | 判定 | 依據 | 處理 |
|------|------|------|------|------|
| VG | 沒有測試讓兩包都宣告 1.1:把 `broadcasts.update()` 搬進沙盒迴圈，第二包起就收不到，測試仍全過 | gap | 預先驗證：五個新的 host 測試都只有 ALPHA 是 1.1,而且它的沙盒排第一;「每個 1.1 包都收到」是驗收主路徑 | patch:補一個兩包都是 1.1 的測試 |
| ECH | 包沒有己方角色的期間漏掉別包的 `enter`,之後會收到沒記過的 `actorId` 的廣播 | medium | `composeTick` 在沒有己方 actor 時不留事件;作者照寫 `map.get(id).state = …` 會丟例外，那一格沒有 `draw`;文件只說「可能過時」 | patch:文件補寫 |
| ECH | 文件說己方新角色的狀態在 `spawn` 裡，但那是經過 `fallback` 的 | low | `spawn` 用 `ownActor.state`,已經過 `sentState`;直接改一句話 | patch:文件改寫 |
| ECH | 改變後在下一個 tick 前就離場的，只有 `leave`,文件卻說會送最後的狀態 | low | `update` 只看還在場的 actor,屬實;直接補一句 | patch:文件補寫 |
| BH | 沒有測試讓兩包都宣告 1.1 | gap | 同 VG 第 1 條 | patch(併入 VG 第 1 條) |
| BH | `fallback` 測試沒驗別包看到的是什麼 | gap | 屬實：只斷言 ALPHA 自己的 `frame`;矩陣「不經 `fallback`」的重點就是別包收到真正的狀態 | patch(併入 VG 第 1 條：用 `done` 驗兩包) |
| BH | 廣播跨過被跳過的 tick 沒有測試 | low | `composeTick` 的累積不分事件型別，`在途` 測試已用 `enter`/`leave` 釘住;不是驗收主路徑 | 拒絕：照測試政策只補主路徑 |
| BH | 沒有測試驗 bootstrap 把這個事件交給包;「沒處理的包不報錯」只因契約包是 1.0 才成立 | gap | 屬實:`frame` 裡有一則事件不合 schema,整則就變 `invalid-frame`;「沒處理該事件的包不反應、不報錯」是 epics 的驗收條件，`routing.test.ts` 已會跑契約包的入口，多一個案例就能驗 | patch:補一個案例 |
| BH | 文件 3.2 沒寫例外，跟第 7 節矛盾 | medium | 屬實:3.2 說 `done`、`idle` 時包收到的是 `waiting`,1.1 包現在會從廣播收到 `done` | patch:3.2 補例外 |
| BH | 文件沒說收到不認得的 `actorId` 怎麼辦(另一條路：己方角色在被跳過的 tick 改變後離場，`despawn` 先到、廣播後到) | medium | `composeTick` 先推 `despawn`,再送帶累積事件的 `frame`,屬實 | patch(併入 ECH 第 1 條) |
| BH | 文件說記下的狀態可能過時，但沒說怎麼辦;被 256 則上限丟掉的也不會補 | medium | 屬實。最後一隻離場後那則 `actors` 為空的 `frame` 之後才開始漏事件(`owesFrame`),所以「收到它就清掉別包角色的記錄」是準確的規則 | patch:文件補寫 |
| BH | 「只送最後的」只提到暫停，睡眠、鎖定、WebGL context 遺失也會停 tick | low | `isPaused` 與 `worldView(…, true)` 屬實;直接改用 8.4 已有的說法 | patch:文件改寫 |
| BH | manifest 表格寫 `apiVersion`「目前是 `1.0`」 | medium | 屬實，4.1 起就沒改;照表寫 1.0 的作者永遠收不到這個事件，本 story 讓影響變大，改一句就好 | patch:文件改寫 |
| BH | 過時的廣播佔用 256 則的名額，會擠掉 `leave`、`grab` 的 `end` | low | 屬實，但要 `frame` 很久沒回;凍結規格已定沿用現有上限，文件也寫明可能收不到 | 拒絕：要加合併邏輯，不值得 |
| BH | `otherActorSchema` 的註解還把廣播寫成以後的事 | low | 屬實，直接改 | patch:改註解 |
| BH | 有四處寫「another actor's state changing」,但自己的角色也算 | low | 屬實(`version.ts` 與三個測試檔的註解),直接改 | patch:改註解 |

## Verification

**Commands:**
- `npx vitest run test/overlay test/shared/pack-api` -- 全過
- `npm run typecheck` -- 無錯誤
- `npm run e2e` -- 全過，確認 1.0 包的真沙盒流程沒壞(審查後的全套檢查才跑，跑前通知主 session)
