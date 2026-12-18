---
title: 'Story 4.11 指定對象的互動'
type: 'feature'
created: '2026-12-17'
status: 'in-progress'
route: 'dispatch'
baseline_commit: '609e9f40d55f58d67b56268f7c50b87b9aebedd2'
review_loop_iteration: 0
user_preview: pending
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 角色之間只有大家都收到的廣播，包沒辦法讓自己的角色主動對某幾隻角色做一個動作（例如打招呼）。

**Approach:** 新增 `stage.interact(me, { kind, targets })`，舞台檢查後每個對象廣播一則 `{ type: 'interact', actorId, targetId, kind, side }`（API 1.1）。作者文件拆到 deferred-work，不在這次。

使用者 2026-12-17 定案：
1. 可以指向別包的角色。
2. `kind` 只能是固定清單 `greet`、`high-five`、`cheer`、`tease`、`gift`，包不能自訂（AD-18）。
3. 對象由包用已知的 `actorId` 自己挑；一次 1～8 個。
4. `greet`、`cheer` 不限距離；`high-five`、`tease`、`gift` 要「靠近」才送，太遠不送也不記錄。
5. 每隻角色每 2 秒最多發起一次，超過的整則丟棄並記錄 `interact-rate-limited`。
6. 有 actor 在場、宣告 1.1 以上的包都收到；1.0 包收不到。
7. `side`：從發起者看，對象在畫面左（`left`）或右（`right`）；不帶距離、座標。

## Boundaries & Constraints

**Always:** 事件只帶 `actorId`（發起者）、`targetId`、`kind`、`side`。在下一則 `frame` 送達。判定用發起當下的位置。上限與清單在 shared 只定義一份；舊合約只加不改。

**Never:** 不讓包自訂 `kind`、不由舞台挑對象、不動角色的移動或畫面、不回報「沒成功」。不改 `docs/pack-api-v1.md`。

## I/O & Edge-Case Matrix

| 情境 | 輸入／狀態 | 結果 | 錯誤處理 |
|---|---|---|---|
| 正常 | 己方 A `greet` [B, C]，都在場 | 下一則 `frame` 依順序兩則 | — |
| 對象跳過 | 不在場、舞台放不下、自己、重複 | 跳過那個（重複只送一次），其他照送 | 不記錄 |
| 太遠 | `high-five` B，B 不靠近 A | 不送 B | 不記錄 |
| 別包角色發起 | `actorId` 不是這包的 | 整則丟棄 | `not-own-actor`（既有） |
| 太頻繁 | A 2 秒內第二次（上次成不成功都算） | 整則丟棄 | `interact-rate-limited` |
| 格式錯 | `kind` 不在清單、targets 空或超過 8、缺欄位 | 整則丟棄 | `invalid`（既有） |
| 發起者沒位置 | A 在場但舞台還放不下 | 不送 | 不記錄 |
| 1.0 包 | 宣告 1.0 | 可發起，收不到 `interact` | — |

</frozen-after-approval>

## Code Map

**Shared files touched**（只加不改）
- `src/shared/pack-api/stage.ts` -- `INTERACT_KINDS`、`INTERACT_CLOSE_KINDS`（`high-five`、`tease`、`gift`）、`INTERACT_TARGETS_MAX = 8`、strict `stageInteractCallSchema`（`type`、`actorId`、`kind`、`targets: array(actorIdSchema).min(1).max(8)`），進 `STAGE_CALL_TYPES`、`stageCallSchema`。pack-api 不能 import `constants.ts`。
- `src/shared/pack-api/messages.ts:185-220` -- `INTERACT_SIDES`、strict `interactEventSchema`，進 `frameEventSchema`（沒進 union 沙盒會丟整則 `frame`）。
- `src/shared/pack-api/version.ts:105-118` -- 比照 `HIT_API_VERSION` 加 `INTERACT_API_VERSION`（1.1）。
- `src/shared/sandbox.ts:286-313` -- `PACK_MESSAGE_DROP_REASONS` 在 `fire-rate-limited` 後加 `interact-rate-limited`，改註解。
- `src/shared/constants.ts` -- `INTERACT_LIMIT = 1`、`INTERACT_WINDOW_MS = 2000`。
- `src/sandbox/worker-bootstrap.ts:752-774` -- `interact(actorId, action)` 比照 `fire`：`kind`、`targets` 各讀一次、`undefined` 不放、`missingAsNull` 為 true。

**pack-host**
- `src/overlay/pack-host/host.ts:363,810-816,859` -- `Sandbox.interacts = createActorWindow(now, INTERACT_LIMIT, INTERACT_WINDOW_MS)`，`stage.interact` 在 `ready` 後比照 `fires` 計數。更新檔頭、`onCall` 註解。
- `src/overlay/pack-host/stage-messages.ts:194-203` -- `EVENT_API_VERSIONS` 補 `interact`。

**世界**
- `src/overlay/world/proximity.ts` -- 只把 `overlaps`、`isNear` 匯出共用。
- `src/overlay/world/targets.ts` -- 加純函式 `interactTargets(bodies, from, facing, targets, kind)` → `{ targetId, side }[]`：去重、跳過自己與不在 bodies 的；`side` 比兩個 hitbox 中心 x，相等用發起者 `facing`。
- 「靠近」代決：對象 hitbox 碰到發起者 hitbox，或碰到發起者任一 `near` 框（`proximity` 同一套）；發起者沒 `near` 就只有碰到才算。
- `src/overlay/world/wander-stage.ts:212-268` -- `onCall` 加 `stage.interact`：發起者比照 fire 用 `sceneMembers` 找（`look.packId === packId`），沒位置就結束；用 `bodiesOf(members, time())` 算出事件放進待送清單；`onTick` 接在 `proximity`、`hit` 之後送出（moveOn 丟例外也照送）。更新檔頭。

**規劃** -- `_bmad-output/planning-artifacts/epics.md` Story 4.11：「寫 spec 時要問使用者」整段換成上面 7 條定案。

**不改：** `main.ts`（`onCall` 已接好）、`proximity` 事件行為、`projectiles.ts`。

## Tasks & Acceptance

**Execution:**
- [x] 共用合約六個檔 -- 照 Code Map -- 其他層依賴它
- [x] `host.ts`、`stage-messages.ts` -- 次數上限、事件版本
- [x] `proximity.ts`、`targets.ts`、`wander-stage.ts` -- 對象、距離、`side`、下一個 tick 送出
- [x] 測試：`test/shared/pack-api/stage.test.ts`、`messages.test.ts`（多帶 `packId` 被拒）、`test/sandbox/sandbox.test.ts`、`test/overlay/pack-host.test.ts`、`test/overlay/wander-stage.test.ts` -- 只寫矩陣主路徑
- [x] `epics.md` -- 換成定案

**Acceptance Criteria:**
- Given 兩包各有 actor 且宣告 1.1，when A 對 B `greet`，then 下一則 `frame` 兩包都收到 `{ type: 'interact', actorId: A, targetId: B, kind: 'greet', side }`，`side` 與 B 在 A 的左右一致；宣告 1.0 的包收不到。
- Given B 不在 A 的 `near` 框內也沒碰到，when A 對 B `high-five`，then 沒有事件；B 進到框內後再發起，then 有事件。
- Given A 剛發起過，when 2 秒內再發起，then 丟棄並記錄 `interact-rate-limited`；滿 2 秒後可再發起。

## Implementation Notes

- 分兩層實作（合約＋pack-host → 世界＋epics）。
- `INTERACT_KINDS`（與型別 `InteractKind`）放在 `messages.ts`，`stage.ts` 從那裡匯入：放 `stage.ts` 會讓兩檔互相匯入（depcruise `no-circular`）。清單仍只一份。
- 待送的 `interact` 事件加了 `FRAME_EVENTS_MAX` 上限（超過丟最舊的），比照 `world.ts`、`stage-messages.ts`，暫停時不會一直堆。
- 多加 `test/overlay/stage-messages.test.ts` 一則（1.0 收不到、1.1 照順序收到），鎖住 `EVENT_API_VERSIONS` 新的一行；`test/shared/sandbox.test.ts` 的丟棄原因清單補一行。
- `epic-4-context.md` 的「4.11 範圍還沒定」改成已定案（RP-26）。
- 預覽包在 repo 外：`~/tools/gundam-pet-notes/4-11-preview/interact-preview-1.0.0.awpet`（原始檔在同資料夾 `src/`）。

## Spec Change Log

## Review Triage Log

## Design Notes

- 次數在 pack-host 計（通過檢查才算），所以對象全被跳過也算一次。
- 不新增 e2e：`onCall` 接線已由 4.6 `fire.spec.ts` 走過。

## Verification

**Commands:**
- `npx vitest run test/overlay test/shared test/sandbox --reporter=dot` -- 全過
- `npm run typecheck` -- 無錯誤
