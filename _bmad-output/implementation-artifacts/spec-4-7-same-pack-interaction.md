---
title: 'Story 4.7 同包角色的特殊互動'
type: 'feature'
created: '2026-12-18'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
user_preview: approved # 使用者 2026-12-21 回「A 方向對，進審查」；運行紀錄顯示預覽包只有安裝、沒上台，畫面沒有實際看過
baseline_commit: '277536491580796df66dd830450780c110c1841d'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 舞台已經不過濾同包事件（4.5、4.6、4.10、4.11 的收件規則），但沒有任何包示範「同包角色對彼此做專屬反應」，真實 Electron 裡也沒有 e2e 走過 `proximity` 事件。

**Approach:** 在契約測試包本體加一段同包互動：收到 `near` 靠近開始、且兩隻都是自己包的 actor 時，兩隻各自演出一段反應（跳一下＋閃光）。舞台不改；新 e2e 用 1.1 版的契約包驗證兩隻都演出。

**使用者 2026-12-18 定案：**
1. 觸發只看靠近事件（`proximity`），不用 4.11 的 `stage.interact`：互動由包自己寫，舞台只負責送事件與畫。
2. 反應長什麼樣由角色包自己決定；契約包用「往上跳一下＋sparkle 粒子，約 1 秒」。
3. 寫進契約測試包本體（`test/packs/contract-pack/`），不是只在 e2e 包一層。

## Boundaries & Constraints

**Always:**
- 只在 `proximity` 事件 `phase: 'begin'`、`kind: 'near'`，且 `actorId`、`otherActorId` 都在包自己的 `actors` 裡時觸發；兩隻都開始（或重新開始）反應。
- 反應計時只用 `frame.t`；不用其他全域、不呼叫 `stage.*` 寫入類 API。
- 契約包 `manifest.json` 不動（仍宣告 1.0、沒有 `near`），所以其他測試與 e2e 的畫面不變。

**Never:**
- 不改 `src/`（舞台、pack-host、world、shared）。
- 不改預設小人包（`resources/default-pack/default-buddies/`）、示範角色包。
- 不對 `touch` 或別包的 actor 反應。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 同包靠近 | 己方 a1、a2；frame 帶 `{proximity, a1, a2, begin, near}` | 該 frame 起約 1 秒內 a1、a2 的 draw 都有 `pair-react` 粒子、sprite 往上偏 | N/A |
| 別包靠近 | `otherActorId` 是別包的 b1 | 沒有反應 | N/A |
| 反應結束 | 反應開始後 ≥ 1 秒的 frame | draw 回到平常樣子 | N/A |

</frozen-after-approval>

## Code Map

- `test/packs/contract-pack/contract-pack/entry.js` -- classic script，工廠回傳 handlers。`actors` Map（只放己方）；`frame` 逐 actor 呼叫 `drawProbeOne`／`drawProbeTwo` 回傳 commands。改：`frame` 先掃 `message.events`，符合條件就記 `reactUntil = t + 1000`（兩隻）；畫完後在反應期間把 sprite 的 `y` 減去跳躍高度（以進度做 `sin` 半週期，12 基準像素，審查後由 24 改小），並加 `{ type: 'particles', emitterId: 'pair-react', preset: 'sparkle', x: 0, y: <sprite 平常的頂端> }`（都要留在 `bounds` 裡，超出的會被舞台裁掉）。`despawn` 刪掉的 actor 不會再被畫。更新檔頭註解（說明 1.0 收不到 `proximity`，所以平常不觸發）。
- `test/sandbox/routing.test.ts:49,104-118,409` -- 已用 `vm` 跑契約包 entry（`contractHandlers`、`route`、`frame(seq, ids)`、`INIT`／`SPAWN`；`b1` 是別包）。在 `describe('I/O matrix')` 加三列（上表）。
- `test/e2e/fire.spec.ts` -- 新 e2e 照抄它的結構：`contractManifest()` 改 id、`apiVersion: '1.1'`、`contractPackFiles()`＋`itemsOf`＋`zipBuffer` 打包、`launchStage`、`waitForLine(... 'sandbox ready')`、`writeClaudeSession` 加第二個 session、`linesSince` 讀 `stage.log`。
- `test/e2e/helpers.ts`、`test/helpers/awpet.ts` -- 只用不改。
- 收件規則已有單元測試（`test/overlay/stage-messages.test.ts:993,1019,1036,1065`：只依 API 版本過濾、同包不過濾），不重寫。

**Shared files touched:** 無。

## Tasks & Acceptance

**Execution:**
- [x] `test/packs/contract-pack/contract-pack/entry.js` -- 加同包靠近反應（見 Code Map） -- 契約包示範同包互動
- [x] `test/sandbox/routing.test.ts` -- I/O 矩陣三列 -- 鎖住觸發條件與時長
- [x] `test/e2e/pair.spec.ts`（新） -- 包 id `pair-probe`，1.1、兩個角色都 `wander.enabled: false`、`areas: [7]`，`near` 一個左右對稱的大框（例 `{ x: -2000, y: -1000, width: 4000, height: 2000 }`），所以兩隻一定互相靠近；entry 包一層：呼叫契約包的 `frame`，某 actor 的 draw 第一次出現 `emitterId: 'pair-react'` 的粒子時 `stage.log('awp-pair react {"actorId":…}')`。測試：只有一個 session 時沒有 react；寫入第二個 session 後兩隻都 react，且就是 StageView 的那兩個 actor；run log 沒有 `dropped`、`sandbox failed` -- 驗收第二段
- [x] `test/e2e/stage.spec.ts` -- 測試包改宣告 1.1，把每則 `state-broadcast` 寫回；`過場` 斷言順序、狀態碼沒經過 `fallback`、欄位只有三個 -- 使用者 2026-12-16 指定從 4.10 留給 4.7（deferred-work），spec 原本漏列，審查 VG5 補上
- [x] `docs/pack-api-v1.md` -- `proximity` 段指到範例包的同包反應 -- 讓包作者找得到

**Acceptance Criteria:**
- Given 同包兩隻 actor 在畫布上且包宣告 1.1、角色有 `near`，when 一隻進到另一隻的 `near` 範圍，then 兩隻各自演出反應，e2e 從 `stage.log` 看到兩隻的 react。
- Given 契約包仍宣告 1.0，when 其他 e2e 照常跑，then 畫面與結果不變（收不到 `proximity`）。

## Implementation Notes

- 2026-12-21 使用者核准 spec（原話「核准，叫它繼續」，由上層 session 轉達）。

- 2026-12-22 使用者要求把工作從子對話接回主對話；審查、修正與完整檢查由主對話做。同時依使用者決定改 `_bmad/custom/bmad-build.toml` 的 session 規則（不屬於本 story，分開 commit）。
- 2026-12-22 完整檢查（macOS）：codemap、typecheck、lint 通過；vitest 6672 個通過、2 個略過；e2e 54 個全過。lint 第一次因 `routing.test.ts` 的一個警告沒過，改掉後重跑 lint、typecheck 與該檔測試通過。

## Spec Change Log

## Review Triage Log

BH＝Blind Hunter、ECH＝Edge Case Hunter、VG＝Verification Gap。

| # | 發現 | 判定 | 處理與依據 |
|---|---|---|---|
| BH1、ECH1、VG4 | 跳躍與閃光超出 `bounds`，被舞台裁掉 | medium | patch：跳 24 時 probe-one 頂端到 -134（`bounds` -130）、probe-two 到 -120（-110），閃光更高。改成跳 12，閃光固定在 sprite 平常的頂端 |
| BH2 | 沒有測試抓得到裁切 | medium | patch：單元測試比對 manifest 的 `bounds` |
| BH3、VG1 | 再次靠近重新開始沒測 | medium | patch：新增「再次靠近」一則 |
| BH4 | 反應中重新開始會瞬間落下 | low | 不改：定案寫明「（或重新開始）反應」，跳躍改小後落差最多 12 像素 |
| BH5、VG2 | `end` 不觸發沒測 | medium | patch：加進「別包靠近」的事件 |
| BH6、ECH2 | 17 隻以上同時反應會超過 16 個粒子上限 | low | 不改：日常用不到這麼多隻同時靠近，修法要加計數 |
| BH7 | `glow` 與反應同時出現沒測 | low | 不改：兩個畫法的第一個指令都固定是 sprite |
| BH8 | e2e 沒分別驗兩個方向的事件 | low | 不改：事件方向由 `proximity` 的單元測試鎖住，e2e 驗的是包有反應 |
| BH9 | 「單獨時沒有反應」只看一次 | low | 不改：反應需要第二隻己方 actor，單獨時不可能發生 |
| BH10 | e2e 沒檢查 `not drawn` | low | patch：補上 |
| BH11 | `near` 框的註解說比任何螢幕寬，不正確 | low | patch：改成對的說法 |
| BH12 | 文件沒指到這個範例 | low | patch：`proximity` 段加一條；範例包仍宣告 1.0，版本說明不變 |
| VG3 | 跳躍只驗一個時間點 | medium | patch：驗 0、250、500 ms |
| VG5 | 使用者指定留給 4.7 的 `state-broadcast` e2e 沒做 | medium | patch：照 deferred-work 記的做法補進 `stage.spec.ts` |

## Design Notes

- e2e 用大 `near` 框而不是讓角色遊走碰面：位置在 CI 螢幕上不固定，遊走碰面時間不可預測。
- 驗證看「包畫出的 draw」而不是螢幕像素：沿用 4.6 不截圖的做法。

## Verification

**Commands:**
- `npx vitest run test/sandbox/routing.test.ts --reporter=dot` -- 全過
- `npm run typecheck` -- 無錯誤
- `npm run e2e -- test/e2e/pair.spec.ts` -- 通過（完整檢查時才跑）
