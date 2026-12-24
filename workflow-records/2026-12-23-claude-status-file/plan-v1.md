# Claude Code 狀態檔:實作計畫 v1

依據:`spec-v1.md`,方案 A。沒有新套件、沒有新 IPC 通道、不動存檔格式與角色包 API。

## 任務

### 任務 1:讀狀態檔(R5、R6)

新檔 `src/main/detection/adapters/claude-code/status-files.ts`,另在 `src/shared/constants.ts` 加 `STATUS_FILE_POLL_MS = 1_000`。

```ts
export interface StatusFile {
  readonly pid: number;
  readonly sessionId: string;
  readonly status: 'busy' | 'idle' | 'waiting' | null; // null:還沒寫
  readonly waitingFor: string | null;
  readonly since: number | null; // statusUpdatedAt
}
export interface StatusRead {
  readonly available: boolean;              // 資料夾讀得到
  readonly live: readonly StatusFile[];     // 看得懂,而且 pid 還在
  readonly unreadablePids: ReadonlySet<number>; // pid 還在,但檔案看不懂
}
```

- 只列出資料夾,只開檔名符合 `^\d+\.json$` 的一般檔案。大於 64 KiB 的不讀,算看不懂。
- 只取 `pid`、`sessionId`、`status`、`waitingFor`、`statusUpdatedAt`。允許的另外兩個(`name`、`cwd`)這次用不到,不取。
- `pid` 要等於檔名,`sessionId` 要是 UUID。缺 `status` 正常,算 `null`;沒看過的 `status` 算看不懂。
- 檔案在列出後消失:略過。解析失敗:可能剛好寫到一半,同一個檔連續兩次才算看不懂,第一次沿用上一次的結果。
- pid 用 `process.kill(pid, 0)` 檢查(只查存在,不送訊號);`EPERM` 算還在。檔案系統與 pid 檢查都由外部傳入,方便測試。
- 任何錯誤都不丟出。log 只寫代碼與次數,不寫路徑、內容、session id。

驗證:`npx vitest run test/main/detection-claude-code-status-files.test.ts` 全過。

### 任務 2:把狀態檔和對話紀錄合起來(R1、R2、R4、R7、R8、R9)

新檔 `src/main/detection/adapters/claude-code/status-merge.ts`,純邏輯,不碰檔案與計時器。

對話紀錄的事件經過它:

- 每個 session 記住:開著的工具(id 與名稱)、有沒有對到狀態檔、目前開著的請求、離場時間。
- 狀態檔可用時,補讀事件(`replay: true`)的 session 沒有對到還在的程式 → 不送出(R8)。
- 已離場或沒出現的 session:只有日期晚於離場(或啟動)時間的 `turn.start`、`tool.start` 才讓它回來,其他事件不送(R9)。

每次讀完狀態檔:

- `status: waiting` → 送 `via: 'registry'` 的請求,`requestId` 固定為 `status-file`。
  - 開著的工具裡有提問類(`AskUserQuestion`、`ExitPlanMode`)→ `question.request`。
  - 沒有提問類,但有其他工具 → `approval.request`。
  - 沒有開著的工具 → `waitingFor` 是 `input needed` 就是 `question.request`,否則 `approval.request`。
  - 之後工具紀錄才到、判斷變了 → 先送原本那種的 `resolved`,再送新的。
- 離開 `waiting` → 送對應的 `resolved`。
- 對話紀錄的 `turn.end`、`session.end` 也會關掉請求;同一個 `since` 不重開。
- 原本對得到,現在程式不在或 `sessionId` 換了(`/clear`)→ 送 `session.end`。同一個 session 有兩個程式時,都不在才送。
- 檔案看不懂,但 pid 還在 → 不離場,該 session 退回推測。
- 整個資料夾讀不到 → 不送 `session.end`,關掉狀態檔開的請求,全部退回推測。
- 對話紀錄還沒出現過的 session → 什麼都不送(R7)。
- 從推測變回可用時,把開著的工具上推測出來的請求關掉。

驗證:`npx vitest run test/main/detection-claude-code-status-merge.test.ts` 全過。

### 任務 3:每個 session 各自決定要不要猜(R3、R5)

- `src/main/detection/adapter.ts`:`DetectionAdapter` 加可省略的 `capabilityOf?(sessionKey): SourceCapability | null`。
- `src/main/detection/sessions.ts`:`capabilityOf(source)` 改成 `capabilityOf(source, sessionKey)`,預設仍是 `SOURCE_CAPABILITIES[source]`。
- `src/main/detection/detection.ts`:先問該來源的轉接器,回 `null` 才用預設表。每次轉接器 `emit` 之後呼叫 `sessions.retime()`,讓「變成要猜」立刻生效。
- `src/shared/sources.ts`:表不變,註解改成「沒有狀態檔時的值」。

驗證:`npx vitest run test/main/detection-sessions.test.ts test/main/detection.test.ts test/shared/sources.test.ts` 全過。

### 任務 4:接起來(全部)

- `claude-code.ts`:`ClaudeCodeAdapterOptions` 加 `statusRoot`、可替換的 `statusFs`、`isAlive`。啟動時先讀一次狀態檔,再啟動對話紀錄;之後每次讀完隔 `STATUS_FILE_POLL_MS` 再讀。`stop()` 取消計時器,之後不再送。
- 有變化才 `emit`。一次讀取丟例外時記一行代碼,下一次照常讀。
- 健康:對話紀錄是 `missing` 就是 `missing`;否則資料夾讀不到或有看不懂的檔 → `degraded`;其餘照對話紀錄的健康。恢復後變回來。
- 有對到、看得懂的 session,能力是 approval、question 都 `exact`;其他回 `null`。
- `src/main/main.ts`:傳入 `path.join(os.homedir(), '.claude', 'sessions')`。
- 檔頭註解一起更新(`claude-code.ts`、`sessions.ts`、`detection.ts`、`log-adapter.ts` 提到「還沒有」的地方)。

驗證:`npx vitest run test/main/detection-claude-code.test.ts test/main/windows-main.test.ts` 與 `npm run typecheck`。

### 任務 5:端到端測試(R1、R4)

`test/e2e/helpers.ts` 加寫假狀態檔的函式;新檔 `test/e2e/status-file.spec.ts`:用測試自己開的一個空程式的 pid,寫 `waiting` → 狀態變成確定的 `decision`;結束那個程式 → session 離開清單。

驗證:`npm run e2e`(Phase 5 由使用者執行)。

### 任務 6:文件(交付前)

`ARCHITECTURE-SPINE.md` AD-4、AD-22 拿掉「後半完成前」的說法;`deferred-work.md` 相關項目標記;`sprint-status.yaml` 的 2.4 與 B6;`npm run codemap`。

驗證:`npm run codemap:check`、`npm run lint`。

## 對照表

| 規格編號 | 對應任務 |
|---|---|
| R1、R2 | 2、4、5 |
| R3 | 3、4 |
| R4 | 1(pid)、2、5 |
| R5 | 1、2、3、4 |
| R6 | 1 |
| R7、R8、R9 | 2 |

| 同時發生的情況 | 處理 |
|---|---|
| 狀態檔比對話紀錄早到 | 任務 2:還沒出現過就不送,紀錄到了再依目前狀態補送 |
| 同時開著多個工具 | 任務 2:固定的 `requestId`,離開 `waiting` 才關 |
| 睡眠、當掉留下舊檔 | 任務 1:每次都檢查 pid |
| 沒看過的 `status` | 任務 1、3:那個 session 退回推測 |

## 已知限制

- 批准畫面的實際寫法沒有樣本。判斷規則不靠它的文字,只在完全沒有工具紀錄時才看 `waitingFor`。
- 系統把舊 pid 分給別的程式時,當掉留下的舊檔會被當成還在,直到逾時。
- 桌寵啟動時,找不到狀態檔的對話不出現;若它其實還在跑(例如不寫狀態檔的用法),下一輪開始才出現。

## 測試計畫

| 編號 | 規格編號 | 種類 | 情況 | 步驟或指令 | 預期結果 |
|---|---|---|---|---|---|
| T1 | R6 | 自動 | 資料夾裡有 `.key`、非數字檔名、子資料夾 | status-files 測試 | 只開數字檔名的 `.json`;前後檔案清單、大小、修改時間相同 |
| T2 | R5 | 自動 | 壞 JSON 一次與兩次、缺欄位、過大、未知 `status`、資料夾不在 | 同上 | 一次沿用舊結果,兩次算看不懂;不丟例外 |
| T3 | R4 | 自動 | pid 不在、`EPERM` | 同上 | 不在 → 不算;`EPERM` → 算還在 |
| T4 | R1、R2 | 自動 | 提問、計畫確認、批准、沒有工具紀錄、工具紀錄晚到 | status-merge 測試 | 各自得到 `decision` 或 `approval`,`confidence: exact` |
| T5 | R4 | 自動 | 程式結束、`/clear`、同 session 兩個程式 | 同上 | 送一次 `session.end`;兩個都不在才送 |
| T6 | R7 | 自動 | 有狀態檔但沒有對話紀錄 | 同上 | 0 個事件 |
| T7 | R8、R9 | 自動 | 啟動時程式已結束;離場後補寫標題;離場後新的一輪;日期較舊的工具紀錄晚到 | 同上 | 不出現;不回來;回來;不回來 |
| T8 | R3 | 自動 | 工具跑 60 秒,狀態檔是 `busy` | claude-code 測試 | 一直是 `working` |
| T9 | R5 | 自動 | 狀態檔中途看不懂,再恢復 | 同上 | 健康 `degraded`,10 秒後推測 `approval`;恢復後 `ok`,推測的請求關掉 |
| T10 | R1 | 自動 | 狀態檔改成 `waiting` | 同上,假時鐘 | 1 秒內送出 |
| T11 | R5 | 自動 | `stop()` 之後;讀取丟例外 | 同上 | 不再讀、不再送;下一次照常 |
| T12 | R1、R4 | 自動 | 真的 app | `npm run e2e` | `decision`(確定)→ session 離開 |
| T13 | R1~R4 | 看成品 | 真的 Claude Code | 1. 關掉平常的桌寵,用 `npm start` 開這一版 2. 在一個對話讓 Claude 問你問題,再讓它執行一個要批准的指令 3. 封存那個對話 | 約 2 秒內變「要你決定」「要你批准」,名牌沒有推測標記;封存後角色約 2 秒內離場 |
