# Claude Code 狀態檔(Story 2.4 後半)

狀態:已確認   大小:一般   版本:v1
目前階段:完成(2026-12-24,commit `5461c1c`,main CI 全綠)

## 要解決什麼

現在 Claude Code 的「要你批准」「等你回答」是猜的:工具開始超過 `approvalInferMs`(預設 10 秒)還沒結束,就當成在等批准(`src/main/detection/inference.ts` 檔頭)。所以真的要批准時會晚約 10 秒,跑很久的指令則會被誤判。session 的程式結束時也沒有訊號,只能等逾時。

## 做完會看到什麼

- 跳出批准或提問時,角色和面板很快變成「要你批准」或「要你決定」,而且不標「推測」。
- 指令只是跑很久時,維持「工作中」。
- Claude Code 的程式一結束,角色馬上離場。

## 需求與驗收

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 等批准時顯示 `approval`,而且是確定的 | 狀態檔改變後 2 秒內面板改變(NFR1),沒有推測標記 |
| R2 | 等回答時顯示 `decision`(畫面上是「要你決定」),而且是確定的 | 同上 |
| R3 | 狀態檔可用時,不再用時間猜批准與提問 | 跑超過 10 秒的指令維持 `working` |
| R4 | 行程結束、`/clear` 換新 session 時,舊 session 馬上離場,不等逾時 | 測試與實機 |
| R5 | 狀態檔讀不到或格式變了,健康標 `degraded`,退回現在的推測 | 測試 |
| R6 | 只讀檔名符合 `^\d+\.json$` 的檔,只取 7 個欄位;不讀 `*.key`、不連 socket、不執行 `claude`、不寫任何檔 | 測試比對資料夾前後相同(NFR2、AD-4) |
| R7 | 狀態檔的 `sessionId` 對不到 transcript 時不發事件 | 測試(AD-21) |
| R8 | 桌寵啟動時,程式已經結束的舊對話不出現;之後有新的一輪才出現 | 測試與實機 |
| R9 | 程式結束後才補寫的標題等紀錄,不會讓角色又跑回來;真的有新的一輪才回來 | 測試 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有 | 「推測」標示依 `confidence`(`session-rows.ts:285`),健康有「部分可用」(`src/shared/sources.ts` `ADAPTER_HEALTH_DISPLAY_NAMES`),都沿用 |
| 畫面:桌面角色 | 沒有 | 只讀 StageView 的狀態 |
| preload 與通道合約 | 沒有新通道 | StageView 的欄位不變;事件的 `via: registry` 已在 `src/shared/detection-events.ts:13` |
| main 業務邏輯 | 有 | `src/main/detection/`,目前轉接器只有 transcript(`adapters/claude-code/claude-code.ts` 檔頭) |
| 存檔格式 | 沒有 | 不新增設定 |
| 角色包 API | 沒有 | 8 種狀態不變 |

## 已查到的事實(2026-12-23,Claude Code 2.1.355,只看欄位名與狀態代碼)

- 本機 4 個狀態檔都有 `pid`、`sessionId`、`status`、`name`、`cwd`、`statusUpdatedAt`;`status` 是 `idle` 或 `busy`,平常沒有 `waitingFor`。
- 都是桌面 app 開的(`entrypoint: claude-desktop`)。還沒有終端機的樣本。
- `waitingFor` 有哪些值,從安裝的程式裡查不到,要用實際樣本確認。
- 提問的樣本(桌面 app,`AskUserQuestion`):`status` 從 `busy` 變 `waiting`,多出 `waitingFor: "input needed"`;回答後回到 `busy`,`waitingFor` 消失。
- 新開的 session:一開始約 37 秒沒有 `status` 欄位(檔案只有 18 個欄位),第一次送出訊息後才有。所以缺 `status` 不能當成格式壞掉。
- `busy` 與 `idle` 可以在 1 秒內來回切換。
- session 結束的樣本(2026-12-23 17:24):狀態檔直接被刪掉。
- 批准與計畫確認的樣本:還沒有,記錄器開到 19:16 都沒出現。2026-12-23 取了兩次都沒有出現批准;使用者選擇先取樣本再往下做(選項 A)。

## 留給這次的延後項目(`deferred-work.md`)

- 狀態檔本體(170)。
- 補讀與即時事件的先後、同步期限(114、146)。
- 上一輪沒有 `turn.end` 就開始新的一輪(126);慢工具清單(135,已有 `noInferTools`)。
- 同步中的顯示(159)。
- 在桌面 app 刪掉 session 時立刻離場(317):程式若同時結束,R4 會順便解決,要用樣本確認。
- 是否納入,Phase 1 查完程式再逐條寫明。

## 還沒決定

| 編號 | 問題 | 必答? |
|---|---|---|
| 無 | 必答的都回答了 | |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-23 | 下一個做什麼 | 補完 Claude Code(2.4 後半) | 使用者 |
| 2026-12-23 | Q1 程式結束(關掉、結束 app、桌面 app 收掉閒置對話)時角色怎麼處理 | 一律馬上離場。已說明代價:還在「等你回覆」的也會一起消失 | 使用者 |
| 2026-12-23 | Q2 在哪裡用 Claude Code | 只用桌面 app,只取這種樣本 | 使用者 |
| 2026-12-23 | 批准畫面的樣本 | 先不取,往下做:`waiting` 時正在提問就算 `decision`,其他算 `approval`。批准的實際寫法標「沒驗證」,看成品時要實際看一次 | 使用者 |
| 2026-12-24 | Q3 啟動時,程式已結束的對話要不要出現 | 不出現 | 使用者 |
| 2026-12-24 | 方案 | A:獨立模組,每秒讀一次 | 使用者 |
| 2026-12-24 | 規格 | 確認 | 使用者 |

## 這次不做

- 不裝 hook、不改 Claude Code 的設定(AD-4)。
- 不改其他 AI 工具的偵測。

## 調查結果(Phase 1,2026-12-23)

### 現在的流程

transcript 改變 → 共用 JSONL 轉接器讀新行 → `claude-code/translate.ts` 翻成事件 → `detection.ts` 的 `emit` → `sessions.ts` 套用並推測 → `reducer.ts` 判斷狀態 → StageView。

- 判斷器已支援確定的批准、提問與 `session.end`,不用改規則(`reducer.ts` 的 `approval.request`、`question.request`、`session.end`)。
- 推測依「來源」的能力表開關(`sessions.ts` 的 `capabilityOf(source)`)。要做到 R3、R5,得改成依「每個 session」。
- 共用 JSONL 轉接器規定自己不送 `session.end`(`log-adapter.ts:37`),Gemini、Cursor 也用它。
- session 結束後,同一個 key 再來任何事件就會開新的 session(`sessions.ts` 檔頭)。所以要有 R9。
- session 離開清單時,角色會放回池子;再出現時會拿到新的角色(`src/main/pool/assign.ts` 檔頭)。

### 影響檔案

| 檔案 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|
| `src/main/detection/adapters/claude-code/`(新檔) | 改:讀狀態檔、檢查 pid、對應 session | `ls` | 目前只有 3 個檔,都只處理 transcript |
| `src/main/detection/adapters/claude-code/claude-code.ts` | 改:把狀態檔與 transcript 合起來 | 讀檔 | 直接回傳 `createJsonlLogAdapter` |
| `src/main/detection/adapter.ts` | 改:轉接器可回報某個 session 的能力 | 讀檔 | 目前只有 `source`、`start`、`stop` |
| `src/main/detection/detection.ts` | 改:把上面那項接給 `sessions` | 讀檔 | `createSessions` 沒傳 `capabilityOf` |
| `src/main/detection/sessions.ts` | 改:`capabilityOf` 多收 `sessionKey` | `git grep SOURCE_CAPABILITIES` | 預設值在 `sessions.ts:228` |
| `src/shared/sources.ts` | 只改註解;表仍是「沒有狀態檔時」的值 | 同上 | `claude-code` 兩項都是 `none` |
| `src/shared/constants.ts` | 改:重讀間隔 | `grep _MS` | 還沒有這個常數 |
| `src/main/main.ts` | 改:傳入狀態檔資料夾 | `git grep createClaudeCodeAdapter` | `main.ts:299` 附近 |
| `inference.ts`、`reducer.ts`、`detection-events.ts` | 不改:已支援 | 讀檔 | 見上 |
| `jsonl/`、`gemini/`、`cursor/`、`demo/` | 不改:狀態檔只有 Claude Code 有 | 讀檔 | 見上 |
| `src/panels/`、`src/overlay/` | 不改:只看狀態與 `confidence` | `git grep confidence` | 沒有依來源分支 |
| 測試:`detection-claude-code*.test.ts`、`detection-sessions.test.ts`、`detection.test.ts`、`windows-main.test.ts`、`test/e2e/helpers.ts` | 改或補 | `git grep` | e2e 的暫存 HOME 只有 `.claude/projects`,沒有狀態檔資料夾 |
| `ARCHITECTURE-SPINE.md` AD-4、AD-22、`deferred-work.md` | 交付時更新 | `grep 狀態檔` | 寫著「Story 2.4 後半完成前」 |

### 同時發生的情況

- 狀態檔比 transcript 早到:等 transcript 認得這個 session 才送(R7)。
- 同時開著多個工具:狀態檔沒寫是哪一個,所以用自己的 request id,離開 `waiting` 時關閉。
- 電腦睡眠、程式當掉留下舊檔:要同時檢查 pid 還在不在,不能只看檔案。
- 換版本後出現沒看過的 `status`:那個 session 退回推測。

### 方案

| 方案 | 做法 | 風險與範圍 |
|---|---|---|
| A(建議) | 狀態檔自成一個模組,每秒讀一次,由 Claude Code 轉接器合併 | 共用核心不動,不影響 Gemini、Cursor;每秒只讀幾個小檔 |
| B | 同 A,但用檔案監看代替每秒讀 | 反應較快,但程式當掉時檔案不會變,還是要定時檢查 pid,等於兩套 |
| C | 做進共用 JSONL 核心 | 會動到 Gemini、Cursor,它們用不到 |
