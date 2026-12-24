# Claude Code 狀態檔:報告 v1

## 實作(2026-12-24,Phase 4)

| 任務 | 做了什麼 | 驗證 | 結果 |
|---|---|---|---|
| 1 | `status-files.ts`,每秒一次的常數 | `npx vitest run test/main/detection-claude-code` | 通過 |
| 2 | `status-merge.ts` | 同上 | 通過 |
| 3 | `adapter.ts`、`sessions.ts`、`detection.ts` 改成每個 session 各自的能力 | `npx vitest run test/main test/shared` | 通過 |
| 4 | `claude-code.ts` 合併兩邊,`main.ts` 傳入資料夾 | 同上,加 `npm run typecheck`、`npm run lint` | 通過 |
| 5 | `test/e2e/status-file.spec.ts` 與 helpers | `npm run e2e` | 新增的 3 個都通過(見「全套檢查」) |
| 6 | 架構文件、延後清單、教訓、CODEMAP | `npm run codemap:check`、`npm run lint` | 通過 |

- 突變檢查:拿掉 `sessions.retime()`、離場後的擋下、`capabilityOf`,各有 1、2、1 個測試失敗;已還原。
- 用本機真實的狀態檔唯讀比對(只印狀態代碼):同一個正在跑指令的 session,只讀對話紀錄時是 `approval`(推測,誤判),加上狀態檔後是 `working`(確定)。檢查用的測試檔已刪除。

## 計畫內的細節決定

- 沒有給 `statusRoot` 時,轉接器維持只讀對話紀錄,既有測試不用改。正式程式一定會給。
- 5 個程式任務沒有分給子代理:彼此相依、程式不大。

## 看成品(T13,2026-12-24,macOS,`npm start`)

| 項目 | 使用者看到 | 結果 |
|---|---|---|
| AI 回完話 | 等你回覆 | 通過 |
| 選項視窗開著(`AskUserQuestion`) | 要你決定 | 通過 |
| 單獨跑 20 秒的指令(狀態檔全程 `busy`) | 工作中 | 通過 |
| 等批准 | 沒有看 | 沒驗證(使用者決定先跳過) |
| 封存對話後離場 | 沒有看 | 沒驗證(使用者決定先跳過) |

第一次試長指令時,指令和選項同時送出,使用者看到「要你決定」;那次不算,單獨重跑後通過。

## 審查(2026-12-24,Phase 5)

兩個互相看不到結果的審查子代理(A 正確性、B 接縫與安全)。沒有嚴重問題。

| 發現 | 嚴重度 | 處理 |
|---|---|---|
| 回答計畫確認後,約 1 秒內誤顯示「要你批准」(B H1) | 高 | 已修:提問改判成批准,要等下一次讀狀態檔 |
| 重開桌寵時,程式已結束的對話,其「釋放」「鎖定」設定被清掉(B M1) | 中 | 已修:照以前保留。補讀時送一筆結束事件,畫面不出現,但設定保留 |
| 檔案短暫不見、資料夾一次列不出來,就離場或全部退回推測(B M2、M4) | 中 | 已修:沿用上次結果一次 |
| 較舊的一輪結束晚讀到,關掉還在等的請求(A4a、B M3A) | 中 | 已修 |
| 很久沒動的對話恢復時,新的一輪被丟掉(A3、B M5) | 中 | 已修:改用桌寵啟動時間比較(計畫原文) |
| 狀態檔少了 `status`,偵測靜默失效(A1) | 中 | 已修:開始用工具後仍沒有 `status`,標 `degraded` 並退回推測 |
| 等超過 2 小時才回答,出現沒名字的對話(A5、B L1) | 中 | 已修 |
| 檔名規則改變時健康仍正常(A2);等批准中先寫一輪結束(A4b、B M3B);逾時後回來狀態不對(A5) | 中 | 記進延後清單 |

審查後改了兩個自動測試的預期,使用者看到的結果不變:
- 啟動時已結束的對話,多送一筆只給角色分配看的結束事件。
- 狀態檔不見但程式還在時,晚一次讀取(1 秒)才離場;程式已結束仍是一次讀取內。

### 複查(審查 B 重看修正)

- 上表「已修」的每一條都重跑重現腳本,確認解決。
- 新發現 1 條(低):對話在 1 秒內換了程式時,健康標示卡在「部分可用」。已修,有測試。
- 複查後自己再補兩個保護,各有測試:
  - 已經開著的請求,兩次讀狀態檔之間只會因為「提問工具的紀錄晚到」而從批准改成提問;其他改變等下一次讀檔。批准的工具結束時,不會閃一下「要你決定」。
  - 啟動時第一次讀狀態檔若丟例外,記一行、照常啟動,健康標「部分可用」,下一次照常讀。
- 取捨:狀態檔先被刪、程式還沒結束時,離場最多約 2 秒(原本約 1 秒);程式已結束時仍是一次讀取內。

### 突變檢查

把下列修正逐一弄壞,相關測試都會失敗(各 1~3 個),之後還原:提問不改判成批准、一輪結束比日期、啟動時間、補讀時的結束事件、逾時後的 resolved、換程式重設、請求種類的保護、啟動時的保護。

## 規格與程式對照(Phase 5)

路徑省略 `src/main/detection/`;`cc/` 是 `adapters/claude-code/`。

| 規格 | 實作位置 |
|---|---|
| R1、R2 | `cc/status-merge.ts:186`(`waitKind`)、`:203`(`settle`);每秒讀一次:`cc/claude-code.ts:233`(`poll`)、`src/shared/constants.ts:192` |
| R3 | `cc/claude-code.ts:280`(`capabilityOf`)、`detection.ts:165`、`sessions.ts:349`;每次送出後重新評估:`detection.ts:362` |
| R4 | `cc/status-files.ts:95`(`processIsAlive`)、`cc/status-merge.ts:388`(`session.end`) |
| R5 | `cc/status-files.ts:110`、`:171`;`cc/claude-code.ts:203`(健康)、`:218`;`cc/status-merge.ts:144`(`isExact`) |
| R6 | `cc/status-files.ts:35`(檔名)、`:110`(只取 5 個欄位,`name`、`cwd` 用不到)、`:159`(大小上限) |
| R7 | `cc/status-merge.ts:203`(沒出現過不送)、`:388` |
| R8 | `cc/status-merge.ts:243`(`passes`)、`:255`;`:317`(只給角色分配看的結束事件) |
| R9 | `cc/status-merge.ts:392`(記下離場時間)、`:243` |

程式 → 規格:新增的對外名稱都對得回計畫。
- `DetectionAdapter.capabilityOf`、`SessionsOptions.capabilityOf` 多一個參數:任務 3。
- `ClaudeCodeAdapterOptions` 的 `statusRoot`、`statusFs`、`isAlive`:任務 4。
- `STATUS_FILE_POLL_MS`、`STATUS_FILE_MAX_BYTES`、`paths.ts` 的 `isSessionId`:任務 1。
- 計畫外、來自審查:`sessions.ts` 忽略「不存在的 session」收到的狀態檔 resolved 事件。
- 沒有新設定、新 IPC、新套件。

自己檢查:沒有 TODO、除錯輸出、個人路徑;沒動角色包 API、設定檔格式;`review-patterns.md` 的 RP-02、03、06、07、12、13、16、22、25 逐條對過。

## 全套檢查(2026-12-24,最後一次改動之後)

| 指令 | 結果 |
|---|---|
| `npm run codemap`、`npm run codemap:check` | 通過(200 個檔) |
| `npm run typecheck` | 通過 |
| `npm run lint` | 通過 |
| `npx vitest run --reporter=dot` | 139 個檔通過、1 個略過;6788 個測試通過、2 個略過 |
| `npm run depcruise` | 通過(沒有違規) |
| `npm run e2e`(使用者執行,第 1 次) | 57 個中 54 通過、2 失敗、1 沒跑;新增的 3 個狀態檔測試都通過 |

### e2e 第 1 次的兩個失敗

| 測試 | 錯誤 | 運行紀錄顯示 |
|---|---|---|
| `bitmap.spec.ts:787` 釋放 | `page.evaluate: Target page, context or browser has been closed` | 面板在 11:43:02.040 被關掉,比測試結束 app(11:43:02.862 起)早 0.8 秒。其他通過的測試,面板都是在 app 結束時才關(相差約 20 毫秒) |
| `sandbox.spec.ts:439` 閒置銷毀 | `no matching run log line within 60000 ms` | 釋放後第 29 秒(11:44:19.819)整個 app 走正常流程結束,比測試自己結束 app 早約 30 秒,所以等不到第 30 秒的「sandbox destroyed」 |

判斷:兩次都是測試以外的動作把面板關掉、把 app 結束。程式裡會關面板或結束 app 的入口只有視窗關閉鈕、選單的「關閉面板」「結束」與系統匣的「結束」,沒有自動觸發的路徑;這次改動沒有碰視窗與結束流程;`stage.spec.ts` 的釋放測試在同一次執行中通過。

重跑(使用者執行,同一份程式,沒有重新建置):`npx playwright test test/e2e/bitmap.spec.ts test/e2e/sandbox.spec.ts`,23 個全部通過(37.9 秒),包含第 1 次失敗的 2 個與沒跑的 1 個。57 個 e2e 測試都在這份程式上通過過一次,但不是同一次執行。

## 簽收(Phase 6,2026-12-24)

| 規格 | 需求 | 證據 | 結果 |
|---|---|---|---|
| R1 | 等批准時顯示確定的 `approval` | 自動:status-merge 測試(`Bash`、`Agent` 開著時 `waiting` → 批准)、claude-code 測試(一次讀取內變 `approval`,沒有推測標記)。實機:沒有看;批准時狀態檔的實際寫法沒有樣本 | 沒有實際看過 |
| R2 | 等回答時顯示確定的 `decision` | 自動同上(`AskUserQuestion`、`ExitPlanMode`);e2e `status-file.spec.ts` 第 2 個;使用者看到「要你決定」 | 通過 |
| R3 | 狀態檔可用時不用時間猜 | 自動(60 秒維持 `working`);使用者看單獨跑 20 秒的指令維持「工作中」 | 通過 |
| R4 | 行程結束、`/clear` 時馬上離場 | 自動(程式結束、`/clear`、同 session 兩個程式);e2e 第 3 個(結束程式後離開清單)。實機:沒有看 | 沒有實際看過 |
| R5 | 讀不到或格式變了,標 `degraded` 並退回推測 | 自動(壞 JSON、缺欄位、未知 `status`、過大、資料夾不在、開始用工具後仍沒有 `status`、讀取丟例外) | 通過 |
| R6 | 只讀允許的檔與欄位,不寫任何檔 | 自動(只開 `<數字>.json`;資料夾前後的清單、大小、修改時間相同) | 通過 |
| R7 | 對不到 transcript 時不發事件 | 自動 | 通過 |
| R8 | 啟動時程式已結束的對話不出現 | 自動;e2e 第 1 個(兩個對話只出現程式還在的那個)。實機:啟動當時沒有這種對話,沒看到 | 沒有實際看過 |
| R9 | 離場後才補寫的紀錄不會叫回角色 | 自動(晚到的標題、日期較舊的工具紀錄不回來;新的一輪才回來) | 通過 |

- R2、R3 使用者看的是審查修正前的版本;修正後這兩項由自動測試與 e2e 涵蓋。
- 「這次不做」核對:沒有裝 hook、沒有改 Claude Code 的設定(轉接器只讀,問程式在不在只用不送訊號的檢查);`jsonl/`、`gemini/`、`cursor/`、`demo/` 只有 `jsonl/log-adapter.ts` 改了一句註解;`sessions.ts` 新增的規則只對狀態檔來的事件生效,只有 Claude Code 會送。

### 規格列出的延後項目

| 項目 | 交代 |
|---|---|
| 狀態檔本體(170) | 做完。剩下「批准沒有樣本、沒有實機看過」,改寫成新的一條 |
| 補讀與即時事件的先後、同步期限(114、146) | 沒有納入,原項目保留。轉接器自己的處理:先讀狀態檔再補讀;狀態檔的事件只送給已經出現的 session;比等待還早的一輪結束不會關掉請求 |
| 上一輪沒有結束就開始新的一輪(126) | 沒有納入,保留 |
| 慢工具清單(135) | 能力表已經有 `noInferTools`(`src/shared/sources.ts:146`),這次沒動 |
| 同步中的顯示(159) | 沒有納入,保留 |
| 在桌面 app 刪掉 session 時立刻離場 | 程式結束或狀態檔被刪時會離場(R4);還沒實機看過,已在該項目補上現況 |

## 還沒驗證

- 批准時狀態檔的實際內容,以及畫面上的「要你批准」(R1)。
- 真的 Claude Code 結束、封存對話後,畫面上角色離場(R4);啟動時不出現已結束的對話(R8)。
- Windows:只有 CI 的自動測試。

## 完成摘要(Phase 7)

- 做了什麼:Claude Code 轉接器每秒讀一次狀態檔。等回答、等批准改成確定的狀態;程式結束或換 session 馬上離場;啟動時程式已結束的對話不出現;讀不到時標「部分可用」,受影響的 session 退回推測。
- 新檔:`src/main/detection/adapters/claude-code/status-files.ts`、`status-merge.ts`;`test/main/detection-claude-code-status-files.test.ts`、`detection-claude-code-status-merge.test.ts`;`test/e2e/status-file.spec.ts`。
- 改動:同資料夾的 `claude-code.ts`、`paths.ts`;`src/main/detection/` 的 `adapter.ts`、`detection.ts`、`sessions.ts`、`adapters/jsonl/log-adapter.ts`(註解);`src/main/main.ts`;`src/shared/constants.ts`、`sources.ts`(註解);`test/main/detection-claude-code.test.ts`、`windows-main.test.ts`、`test/e2e/helpers.ts`;架構文件 AD-4、AD-22、決策紀錄、延後清單、教訓、`CODEMAP.md`。
- 測試:見「全套檢查」。單元測試 6788 個通過、2 個略過;e2e 57 個都通過過(分兩次執行)。
- 剩下的風險:狀態檔格式沒有公開,隨時可能改;大部分改變會顯示「部分可用」並退回推測,檔名規則改變時不會(已記進延後清單)。批准的判斷沒有真實樣本。
- 狀態:完成。commit `5461c1c` 已在 main;main 的 CI(run 51504579060,只跑 Windows)全綠:check 與 e2e 都通過。Story 2.4 與回顧待辦 B6 標成 done。
