---
title: 'Story 4.2 游標在角色上才接收滑鼠'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: '1ba2d15825467340e3b5f875c8c97906fcab7a19'
route: 'dispatch'
user_preview: approved
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-4-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 4.2 要求畫布平常讓滑鼠穿透，游標在角色 hitbox(manifest `hitbox`×大小)上才接住滑鼠；穿透狀態由 overlay 擁有、帶遞增 `seq`,main 冪等並丟過時請求;繪圖超出 hitbox 處仍穿透;Windows 管理員視窗在前景時點不到角色、Linux 整窗穿透是已知限制。調查發現這三條在 Story 1.6(main 端 `setHover`、平台分流)、3.6(`scene.areas` 只取 hitbox)已做完，使用者在 Epic 3 驗收 D3 也確認過;4.1 讓角色會走之後，現有機制每個畫面格跟著新位置更新。

**Approach:** 不改穿透機制。用使用者預覽確認「角色在走」時行為仍正確。

**決定(使用者 2026-12-02):** 選 A——只補文件：在 `README.md` 加「已知限制」一段(Windows 管理員權限視窗在前景時點不到角色;Linux 整窗穿透、操作改走系統匣),程式不改;使用者預覽確認後標 done。不做「角色走到不動的游標底下時立刻接住滑鼠」。

## Boundaries & Constraints

**Always:** 只有畫出來的角色接住滑鼠(畫出前、素材沒到的不擋點擊)。角色自己走到「沒動的游標」底下時，不關穿透，等游標動了才判斷——游標位置可能是舊的，而且使用者原本要點的是底下的視窗。

**Never:** 不把 hit area 計算搬進 `overlay/world`(4.4、4.5 需要 world 端 hitbox 時再做);不改 `pointer.ts`、`canvas-input.ts`、`canvas-window.ts` 的行為;不做右鍵選單(4.3)、拖曳(4.4)、系統匣的暫停項目(4.3)。

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| 移上角色 | 游標從空白處移進走動中角色的 hitbox | 送 `{seq:n+1, over:true}`,main 關穿透 | N/A |
| 角色走開 | 游標不動、角色走出游標位置 | 下一畫面格送 `over:false`,恢復穿透 | N/A |
| 角色走進游標 | 游標不動、角色走到游標底下 | 不送請求，點擊仍落到下面視窗;游標一動就判斷 | N/A |
| 繪圖超出 hitbox | 游標在 sprite 有畫、hitbox 外的地方 | 穿透 | N/A |
| Linux | 任何 | 整窗穿透,`setHover` 不理會 | N/A |

</frozen-after-approval>

## Code Map

- `src/overlay/pointer.ts` -- 純函式：`pointerMoved`／`pointerLeft`／`areasChanged`,只在 over 改變時產生 `{seq, over}`;「出現在不動游標下等下次移動」的規則在檔頭註解。
- `src/overlay/canvas-input.ts` -- `setAreas`(每畫面格，相同則略過、移動則跟上)、`onMouseMove`、`onMouseLeave`,請求走 `canvas:set-hover`。
- `src/overlay/main.ts:263,317-322` -- `drawFrame` 把 `scene.areas` 交給 `input.setAreas`;`mousemove`／`mouseleave` 接到 input。
- `src/overlay/renderer/scene.ts:303,527-535` -- `hitAreaOf`(hitbox×scale 加位置，1.0 包鏡像時 hitbox 先鏡像);`areas` 只收已畫出的 actor。位置來自 `wanderer.positions(world.time())`(4.1)。
- `src/main/windows/canvas-window.ts:174-186,736-756` -- `setClickThrough`(macOS／Windows `forward: true`,Linux 整窗);`setHover` 丟 `seq` 不大於上次的、Linux 不理會、頁面重載歸零。
- 測試已有:`test/overlay/pointer.test.ts`、`test/overlay/canvas-input.test.ts`(含「移動的 area 會跟上」「出現在不動游標下等下次移動」)、`test/main/windows-canvas.test.ts:632-720`(seq、冪等、別的頁面)。
- **Shared files touched(只新增):** `README.md`(新增一段)。

## Tasks & Acceptance

**Execution:**
- [x] `README.md` -- 在「現況」之後新增「已知限制」小節，兩點:Windows 前景為管理員權限視窗時角色點不到;Linux 畫布整窗穿透、角色接不到滑鼠，操作改走系統匣。-- AC 第三條要求這兩項是「已知限制」,使用者需要知道。

**Acceptance Criteria:**
- Given 角色在畫面上遊走，when 游標移到角色 hitbox 上點下去，then 底下的視窗收不到這次點擊;游標移開後再點，底下視窗收得到。
- Given 角色的繪圖比 hitbox 大，when 在 hitbox 外、仍有畫面的地方點擊，then 點擊落到底下視窗。
- Given 游標停在角色上不動，when 角色走開，then 不用動滑鼠就能點到原本被擋的視窗。

## Implementation Notes

只改 `README.md`:「現況」與「開發方式」之間新增「## 已知限制」(一句機制說明 + Windows、Linux 兩點)。用詞不寫未實測的事(換回一般視窗會恢復、右鍵／拖曳也沒反應),避開 RP-25。程式碼未動。
- 矩陣覆蓋(都已跑過、全過):移上角色→`canvas-input.test.ts`「moving onto an actor…」;角色走開→`canvas-input.test.ts`「the actor under a still cursor leaves」「a moved area is followed」;角色走進游標→`pointer.test.ts`「出現 under a still cursor waits…」;繪圖超出 hitbox→`scene.test.ts`「each drawn actor takes the mouse over its hitbox × 大小」;Linux→`windows-canvas.test.ts`「linux never toggles」。
- README 既有問題(不在範圍、未動):「現況」表 `main` 列寫「還沒有程式碼」已過時;`Demo` 列有作品與角色名。

## Spec Change Log

## Review Triage Log

| # | 來源 | 判定 | 證據 | 去向 |
|---|---|---|---|---|
| B1 | blind | low | README 把 Windows、Linux 行為寫成確定事實，但兩者都沒實機測過(RP-21、deferred-work 第 56 行) | patch |
| B2 | blind | false | 系統匣→面板頁已能開角色編輯頁與 session 面板;4.3 AC 寫明「顯示」在選單列也有;Linux 沒有拖曳是 NFR6 接受的降級 | 駁回 |
| B3 | blind | low | GNOME 未裝 AppIndicator 不顯示系統匣圖示時退路不存在(`tray.ts:96-103` 失敗只記 log);架構 memlog 記 Wayland 無置頂 | patch(與 E1 同因) |
| B4 | blind | low | 開頭把 Linux 也歸因「系統轉送游標」,實際是 Electron 的 `forward` 只支援 macOS／Windows(`canvas-window.ts:174-186`) | patch |
| B5 | blind | low | 「管理員權限視窗」使用者看不出指哪些;本產品最常見的是以系統管理員身分開的終端機 | patch |
| B6 | blind | low | 「角色身上」會被讀成畫出的像素，實際只看 hitbox;角色走到不動游標底下要等滑鼠動才接住，兩者都可能被當 bug | patch |
| B7 | blind | low | README「現況」表 `main` 列寫「還沒有程式碼」,與新段落矛盾;既有問題(B17a) | defer |
| B8 | blind | false | step-05 會把 sprint-status 同步成 `review`(step-05-present.md:17);送審時仍在流程中 | 駁回 |
| E1 | edge | low | 同 B3:無系統匣宿主時 Linux 沒有入口 | patch(併 B3) |
| E2 | edge | false | 同 B8 | 駁回 |
| E3 | edge | low | 進入 hitbox 到 main 關穿透之間隔一次 IPC 來回，期間的點擊仍穿透;1.6 既有設計、幾毫秒內點擊不常見、修法要加閘門邏輯 | 駁回 |

## Verification

**Commands:**
- `npx vitest run test/overlay/pointer.test.ts test/overlay/canvas-input.test.ts test/main/windows-canvas.test.ts` -- 全過
- `npm run typecheck` -- 無錯誤

**Manual checks (if no CLI):**
- 使用者預覽(`npm start`)照 AC 三條操作。
