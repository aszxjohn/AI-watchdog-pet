# Copilot CLI 轉接器(Story 6.1)

狀態:已取消   大小:一般   版本:v1
目前階段:已取消。使用者 2026-12-24 決定整個 Story 6.1 不做,不接 Copilot CLI(原話:「取消這個 不接」「不做」「這是一個我不可能會去用的ai」)。停在 Phase 1,沒有取到樣本,沒有改任何程式。下面的內容是取消前的調查紀錄。

## 要解決什麼

桌寵現在看得到 Claude Code、Gemini CLI、Cursor 的 session(Codex 在 Story 2.5 進行中),看不到 Copilot CLI 的。來源代碼 `copilot`、顯示名稱「Copilot CLI」和一份暫定的能力表已經在 `src/shared/sources.ts`(`:32`、`:179-183`、`:197`),但沒有轉接器,也沒有接線(`src/main/main.ts:299-309` 只有三個轉接器)。

Epic 6 規定:必須用真實的 Copilot CLI session 驗證過才算完成;沒有真實 session 時,這個 story 維持未完成(`_bmad-output/planning-artifacts/epics.md:1128-1157`、`sprint-status.yaml` 的 `copilot-last`)。

## 做完會看到什麼

- 面板「管理 session」出現來源是「Copilot CLI」的列,狀態跟著 session 變;畫布上照既有規則分到角色。
- 面板的轉接器健康多一列「Copilot CLI」。沒有 Copilot 紀錄資料夾的電腦顯示「找不到」(同其他來源;健康列照 StageView 的 `adapters` 列出,`src/panels/session-rows.ts:301-310`)。
- 等批准時顯示「要你批准」:紀錄檔有寫批准事件就是確定的,沒寫就是推測的(要用樣本確認,見「公開文件答不了的事」)。
- 「等你回覆」之外的提問(「要你決定」)是推測的:Copilot 不把提問寫進檔案。

## 需求與驗收

來源:`epics.md:1132-1157`。R11 是沿用其他轉接器的既有行為,不是新需求。

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 讀 `<根>/session-state/<id>/events.jsonl`,session 出現在面板;根預設 `~/.copilot`,桌寵的環境變數有 `COPILOT_HOME` 時改用它 | 路徑、掃描、接線的測試;實機看到真實 session |
| R2 | `user.message`／`assistant.turn_start` 之後是 `thinking`;`tool.execution_start` 還沒配到同 `toolCallId` 的 `tool.execution_complete` 是 `working`;`permission.requested` 還沒配到同 `requestId` 的 `permission.completed` 是 `approval`;`session.error` 是 `error` | 翻譯測試;真實樣本的快照測試 |
| R3 | 能力表照實測宣告。`session.idle`、`user_input.requested` 不寫檔,`waiting` 與提問由推測產生 | `src/shared/sources.ts` 與測試;樣本裡確實沒有這兩種事件 |
| R4 | `abort` 當成一輪結束,不是錯誤 | 翻譯測試;中止的樣本 |
| R5 | `checkpoint: true` 的重複事件用 `id` 去重 | 測試;有壓縮(`/compact`)的樣本 |
| R6 | 帶 `agentId` 的 subagent 事件不另算一個 session | 測試;有子代理的樣本 |
| R7 | 顯示名稱取 `workspace.yaml` 的名稱,沒有就用 `cwd` 的資料夾名 | 測試;樣本 |
| R8 | 完全唯讀:轉接器跑過後,資料夾裡每個檔的雜湊不變;只開 `events.jsonl` 與 `workspace.yaml` 來讀;不執行 `copilot`、不連線(NFR2、AD-4) | fixture 複本的前後指紋比對(同 `test/main/detection-cursor-fixtures.test.ts`) |
| R9 | 用真實 session 走過 thinking、working、approval、一輪結束、error(或中止);去識別化紀錄放 `test/fixtures/copilot/`,快照測試通過 | fixture 與測試存在且通過 |
| R10 | 研究結果跟實測不符的地方,更新能力表與架構規約 AD-4 的來源表 | 文件 diff |
| R11 | 壞行跳過並計數,連續失敗時健康標「部分可用」;資料夾不存在時健康是「找不到」,每 30 秒再找一次;不丟例外 | 共用核心已提供(`src/main/detection/adapters/jsonl/log-adapter.ts:13-34`);接線後的測試 |
| R12 | 沒有真實 session 可測時,story 維持未完成,不標 done | `sprint-status.yaml` 的 6.1 那一行 |

## 固定問題(程式與 epic 已經回答的,請確認)

| # | 問題 | 答案與依據 |
|---|---|---|
| Q1 | 畫面上會看到什麼不一樣 | 見「做完會看到什麼」。不新增畫面元件 |
| Q2 | 什麼情況會出現、不會出現 | 最後修改時間在 `discoveryWindowMs`(預設 2 小時,`src/shared/settings.ts:242`)內的 session 才出現;更舊的要有新動靜才出現(共用核心的規則) |
| Q3 | 跟正在發生的事撞在一起 | 沒有新的互動。跟其他來源走同一個判斷器、推測與池子 |
| Q4 | 已存的設定與角色包 | 不新增設定,不改存檔格式 |
| Q5 | 不能改到的東西 | 共用核心 `src/main/detection/adapters/jsonl/`、判斷器、推測、其他三個轉接器的行為都不改 |
| Q6 | 這次不做 | 見「這次不做」 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有 | 來源名稱與健康列用既有的對照表(`src/panels/session-rows.ts:281`、`:306`;`src/shared/sources.ts:197`) |
| 畫面:桌面角色 | 沒有 | 只讀 StageView |
| preload 與通道合約 | 沒有新通道、新事件 | 只可能改 `src/shared/sources.ts` 的 `copilot` 能力與註解 |
| main 業務邏輯 | 有 | 新資料夾 `src/main/detection/adapters/copilot/`;`src/main/main.ts` 接線 |
| 存檔格式 | 沒有 | |
| 角色包 API | 沒有 | 8 種狀態不變 |

## 已查到的事實

### 這台電腦(2026-12-24,只讀、只看檔名與結構)

- `~/.copilot/` 存在,裡面只有 `config.json`(只有一個 `firstLaunchAt` 鍵)和 `logs/`(8 份 214 位元組的行程紀錄,12/14~12/22,內容只有執行環境啟動的兩行)。是哪個程式寫的還沒查到。
- 沒有 `session-state/`,整個家目錄 4 層內也沒有 `events.jsonl`、`workspace.yaml`。
- 沒有 `copilot` 指令(PATH、全域 npm、Homebrew 都沒有)。`COPILOT_HOME` 沒設。
- 可以安裝:Node v24.18.0(文件要求 22 以上)、npm 全域安裝路徑在 PATH 上、`ignore-scripts` 是 false。

### 官方文件

- 設定資料夾預設 `~/.copilot`;設 `COPILOT_HOME` 可以換位置,`--config-dir` 已淘汰改用它([設定資料夾參考](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference)、[指令參考](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference))。
- `session-state/` 是「session 歷史與工作區資料」,每個 session 一個資料夾;Copilot CLI 和 GitHub Copilot app 都寫在這裡。`session-store.db` 是從這些檔案整理出來的 SQLite 子集([session 資料](https://docs.github.com/en/copilot/concepts/security-governance-and-network-settings/session-data))。同一頁寫:本機的 session 預設會同步到 GitHub 帳號。
- 文件沒有描述 `events.jsonl`、`workspace.yaml` 的欄位。
- 事件的說明在 [SDK 的事件文件](https://docs.github.com/en/copilot/how-tos/copilot-sdk/features/streaming-events):每筆有 `id`、`timestamp`(ISO 8601)、`parentId`、`type`、`data`,子代理的事件多一個 `agentId`;標成 ephemeral 的事件「不寫進磁碟上的 session 紀錄,resume 時也不重播」。一輪的順序是 `assistant.turn_start` →(要用工具時)`permission.requested` → `permission.completed` → `tool.execution_start` → `tool.execution_complete` → … → `assistant.turn_end` → `session.idle`。
- 安裝:`npm install -g @github/copilot`(Node 22 以上)、Homebrew、安裝腳本;最新版 1.0.129(2026-12-18)。需要有效的 Copilot 訂閱,每送一個提示用掉一個 premium request([安裝](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli)、[更新紀錄](https://raw.githubusercontent.com/github/copilot-cli/main/changelog.md))。方案頁的搜尋摘要寫所有方案(含免費版)都包含 Copilot CLI,公司帳號要管理員開啟([方案](https://docs.github.com/en/copilot/get-started/plans);這一句只看到摘要,沒逐字核對)。
- 指令與按鍵([指令參考](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference),2026-12-24 再查;標「摘要」的是讀取工具回的摘要,不是逐字):
  - Esc(逐字):「Cancel the current operation. Press twice to interrupt the running turn, or to stop background agents when the main agent is idle.」同頁另一句(逐字)說:模型還沒開始回答時按兩次 Esc,會把剛送出的提示放回輸入框。
  - Ctrl+C(逐字):「Cancel operation / clear input. Press twice to exit.」Ctrl+D(逐字):「Shutdown.」離開的指令是 `/exit`、`/quit`(摘要)。
  - `/compact [FOCUS-INSTRUCTIONS]`(逐字)。`/rename [NAME]` 是 `/session rename` 的別名(摘要)。`/fleet [PROMPT]` 讓子代理平行執行(摘要)。
  - `--continue` 接續「目前 repository 與分支」最近的 session(摘要);`--resume` 從清單選一個接續(摘要)。練習資料夾不是 git repository,所以取樣用 `--resume`。
  - 工具名稱(摘要):shell 是 `bash`／`powershell`(另有 `read_bash`、`write_bash`、`stop_bash`、`list_bash` 與對應的 `…_powershell`),檔案是 `create`、`edit`、`view`、`apply_patch`,子代理是 `task`,提問是 `ask_user`,另有 `glob`、`grep`、`web_fetch`、`skill`。哪個平台用哪個 shell 名稱,頁面沒寫。
  - 批准畫面與「信任這個資料夾」畫面的選項文字,頁面沒有寫。
- 更新紀錄(這次只逐字讀到 1.0.118 之後的版本):1.0.123 有一條提到「when resuming a session whose event log rotated」,表示事件檔會輪替;輪替的條件與檔名沒有寫。同版還有「Press Esc once to cancel tool approval prompts」和「Prompts you take back with Esc Esc before the model answers no longer appear in local session search or summaries」。

### SDK 的事件型別定義(整份讀過)

來源:[`session-events.ts`](https://raw.githubusercontent.com/github/copilot-sdk/main/nodejs/src/generated/session-events.ts),由 `session-events.schema.json` 產生。

- 每筆事件另有 `occurredAt?`、`agentId?`、`checkpoint?`。`checkpoint` 的說明是「這筆實體紀錄屬於重播用的 checkpoint,不是原本的 session 歷史」。
- 宣告成 `ephemeral: true`(一定不寫檔):`session.idle`、`user_input.requested`／`completed`、`elicitation.*`、`exit_plan_mode.*`、`assistant.intent`、`assistant.usage`、`tool.execution_progress`、`session.title_changed` 等。
- 宣告成 `ephemeral?: boolean`(可能寫檔,型別沒有保證):`session.start`／`resume`／`error`／`shutdown`、`user.message`、`assistant.turn_start`／`turn_end`／`message`、`abort`、`tool.execution_start`／`complete`、`permission.requested`／`completed`、`subagent.*`。
- `tool.execution_complete` 只有 `toolCallId`、`success`、`error?`,沒有 `toolName`。
- `abort.reason`:`user_initiated`、`remote_command`、`user_abort`、`autopilot_credit_limit`。
- `permission.completed` 的 `result.kind` 有 10 種(`approved`、`approved-for-session`、`approved-for-location`、`approved-read-only-for-session`、`cancelled`、5 種 `denied-…`)。
- `session.shutdown` 有 `shutdownType`(`routine`、`error`);`session.resume` 有 `eventCount`、`continuePendingWork`(resume 後還沒完成的工具與批准維持等待)。

### 第三方讀取程式(公開原始碼,間接證據)

- 都把 `session-state/<id>/` 當一個 session,`<id>` 是資料夾名(GUID);有一個提到 1.0 之前是平放的 `<id>.jsonl`(devboy-core 0.27.0)。
- `workspace.yaml` 被讀的鍵:`cwd`、`name`(較新,可能是 YAML 區塊字串)、`summary`(舊)、`branch`、`repository`、`created_at`、`updated_at`(Shmuelie.Copilot 0.3.1 的 `Sessions.ps1`、zag-agent 0.18.0)。
- zag-agent 用事件的 `id` 去重。沒有任何一個讀取程式處理批准、中止、錯誤或子代理事件,也都沒有附真實的事件樣本。

### 跟 epic 的敘述對照

| epic 的說法 | 公開資料 |
|---|---|
| `session.idle`、`user_input.requested` 不寫檔 | 相符(型別宣告 `ephemeral: true`) |
| `permission.requested` 沒配對就是 `approval` | 型別是「可能寫檔」,文件沒把它標成 ephemeral。實際有沒有寫進 `events.jsonl`:還沒查,要看樣本 |
| `checkpoint: true` 重複事件用 `id` 去重 | `checkpoint` 欄位存在。重複的紀錄是不是同一個 `id`:還沒查 |
| 帶 `agentId` 的事件不另算 session | `agentId` 存在,文件說子代理事件跟父 session 在同一條事件流 |
| 顯示名稱取 `workspace.yaml` 的名稱或 `cwd` | 只有第三方程式提到這些鍵 |
| (epic 沒提) | 有 `session.shutdown`、`session.resume`;GitHub Copilot app 的 session 也寫在同一個資料夾,會一起出現 |

## 公開文件答不了的事(要真實樣本)

| # | 問題 | 會影響什麼 |
|---|---|---|
| U1 | `permission.requested`／`completed` 有沒有寫進檔、是在跳出批准時就寫還是事後才寫 | 能力表的 approval 是 `exact` 還是 `none`(R2、R3) |
| U2 | `assistant.turn_end` 是每個提示一次,還是模型每跑一圈一次;一輪真的結束後,檔案最後一筆是什麼(`session.idle` 不寫檔) | 「一輪結束」怎麼對應、能力表的 turnEnd;對應錯會讓角色在一輪中間反覆演「做完了」 |
| U3 | 中止之後檔案長什麼樣:`abort` 之後還有沒有 `assistant.turn_end`,沒跑完的工具有沒有補 `tool.execution_complete` | R4 |
| U4 | checkpoint 紀錄什麼時候寫、是不是跟原本的事件同一個 `id` | R5 |
| U5 | 子代理的事件與它的批准長什麼樣 | R6 |
| U6 | `workspace.yaml` 現在版本實際的鍵,名稱什麼時候出現 | R7 |
| U7 | 提問工具與本來就跑很久的工具叫什麼名字 | 能力表的 `questionTools`、`noInferTools`(R3) |
| U8 | 正常結束有沒有 `session.shutdown`;直接關掉終端機時有沒有任何紀錄;resume 是不是接著寫同一個檔 | session 何時離場 |
| U9 | 事件是不是發生當下就寫進檔(還是有緩衝) | 2 秒目標(NFR1)適不適用 |
| U10 | 設了 `COPILOT_HOME` 時是不是 `$COPILOT_HOME/session-state/` | R1 |
| U11 | 事件檔會不會輪替或整檔換掉(更新紀錄提到 event log rotated),換掉後舊紀錄去哪 | 讀檔位置怎麼接續、要不要整檔重讀。小樣本不一定遇得到 |
| U12 | 送出後模型還沒開始回答就按兩次 Esc(收回提示),檔案留下什麼 | 會不會卡在「思考中」(R2、R4) |

## 需要的樣本

每個樣本都在一個空的練習資料夾(`~/copilot-sample`)裡做,內容無關緊要。U1、U9 要看「什麼時候寫進檔」,所以取樣時由這條線開一個唯讀記錄器(見下面「記錄器」)。

| 樣本 | 做什麼 | 回答 |
|---|---|---|
| S0 | 只登入、不送提示就 `/exit` | 空的 session 會留下什麼 |
| S1 | 問一句不用工具的話 | U2、U9 |
| S2 | 請它建一個檔;跳出批准後等 15 秒才同意 | U1、U9 |
| S3 | 請它跑一個 20 秒的指令,同意 | U2、U7、U9 |
| S4 | 請它跑一個指令,拒絕 | U1 |
| S5 | 請它用提問工具問一題;等 15 秒才回答 | U7 |
| S6a | 指令執行中按兩次 Esc | U3 |
| S6b | 回覆到一半按兩次 Esc | U3 |
| S6c | 送出後立刻按兩次 Esc(收回提示) | U12 |
| S7 | 請它用子代理跑一個指令 | U5、U7 |
| S8 | `/compact`,之後再問一句 | U4、U11 |
| S9 | `/rename`、`/exit`;另一個 session 直接關終端機,再用 `copilot --resume` 接續,最後按兩次 Ctrl+C 離開 | U4、U6、U8 |
| S10(可選) | 設 `COPILOT_HOME` 到另一個資料夾開一次,不登入就離開 | U10 |
| S11(可選) | 一次真的錯誤 | `session.error` 的樣子。D2 還沒回答,先不取 |

### 取樣步驟(2026-12-24 交給使用者)

Copilot CLI 由使用者自己安裝、登入、操作;這條線不執行 `copilot`。批准一律選「只同意這一次」。

| session | 步驟(依序) | 樣本 |
|---|---|---|
| 0 | 啟動 → 同意信任資料夾 → `/login` → `/exit` | S0 |
| 1 | P1「用一句話說明什麼是質數。」 | S1 |
| 1 | P2「在這個資料夾建立一個檔案 hello.txt,內容只有一行 hello。」批准畫面出現後等 15 秒才同意 | S2 |
| 1 | P3「執行 shell 指令 sleep 20,跑完再告訴我。」立刻同意 | S3 |
| 1 | P4「用 shell 指令 rm hello.txt 刪除 hello.txt。」拒絕 | S4 |
| 1 | P5「請用 ask_user 工具問我一個問題:這個資料夾要取什麼名字?給我三個選項,等我選了再回覆。」選項出現後等 15 秒才選 | S5 |
| 1 | `/exit` | S9 |
| 2 | P6「執行 shell 指令 sleep 60。」同意後數 5 秒,按兩次 Esc | S6a |
| 2 | P7「寫一篇大約 800 字的短文介紹太陽系。」開始出字後按兩次 Esc | S6b |
| 2 | P8「介紹月球」送出後 1 秒內按兩次 Esc,再把回到輸入框的字刪掉 | S6c |
| 2 | P9「1+1 等於多少?」 | 中止後的下一輪 |
| 2 | P10「請用 task 工具啟動一個子代理,請它執行 shell 指令 sleep 5 && date,再把輸出告訴我。」 | S7 |
| 2 | `/compact` → P11「2+2 等於多少?」 | S8 |
| 2 | `/rename 取樣: 二號` → `/exit` | S9 |
| 3 | P12「3+3 等於多少?」→ 直接關掉終端機 | S9 |
| 3(接續) | `copilot --resume` 選第一筆 → P13「4+4 等於多少?」→ 按兩次 Ctrl+C | S9 |
| (可選) | `COPILOT_HOME="$HOME/copilot-home-sample" copilot`,不登入,按兩次 Ctrl+C | S10 |

4 次啟動(含登入那一次)、13 個提示,約 20~30 分鐘。

D4=A2 之後的做法(2026-12-24):

- 使用者只跑安裝與 `copilot login`。登入不經過互動畫面,所以 S0 改成由這條線開一次、不送提示就 `/exit`。
- 其餘步驟由這條線在背景的虛擬終端機操作(用系統內建的 `screen`,不開視窗):送字、按 Enter/Esc/Ctrl+C、讀畫面文字。用無害的程式測過:按鍵、連按兩次 Esc、Ctrl+C、中文與符號送進去的位元組都正確;畫面擷取遇到中文會亂碼,所以提示改用英文寫,內容等同上表,只有改名那一步保留中文。
- 批准畫面出現時先讀畫面,確認是這張表裡的練習指令才按同意或拒絕;不是的話一律拒絕並記下來。
- 「直接關掉終端機」改成結束那個虛擬終端機(程式收到的訊號跟關視窗一樣是 SIGHUP)。

### 取樣紀錄

| 時間 | 事情 | 依據 |
|---|---|---|
| 2026-12-24 14:04 | 取樣步驟交給使用者 | |
| 2026-12-24 14:10 | 使用者回「取樣完成」。檢查結果:樣本沒有取到 | `copilot` 指令不存在(PATH、全域 npm、Homebrew、`~/.local/bin` 都沒有);`~/.copilot/` 仍只有 `config.json`(131 位元組,沒變)與 `logs/`,沒有 `session-state/`;`~/copilot-sample` 不存在;家目錄 6 層內 90 分鐘內沒有新的 `events.jsonl`、`workspace.yaml`;記錄器 14:01 起沒有記到任何 session |
| 2026-12-24 14:37 | 使用者選 A2。查現況:Copilot CLI 還沒安裝 | `copilot` 指令不存在;`~/.copilot/config.json` 沒變 |
| 2026-12-24 14:41 | 背景操作工具與時間軸整理工具準備好,用假資料與無害程式測過。Copilot CLI 仍未安裝,等使用者跑安裝與登入 | 14:40 再查一次 `copilot` 指令不存在 |
| 2026-12-24 14:45 前後 | Copilot CLI 被裝上(使用者跑的安裝指令);沒有任何 session 產生,登入看起來沒有完成 | `~/.npm-global/bin/copilot` 存在;`~/.copilot/config.json` 仍是 131 位元組;沒有 `session-state/` |
| 2026-12-24 14:47 | 使用者回「取消這個 不接」 | |
| 2026-12-24 14:48 | 這條線停掉記錄器。這條線從頭到尾沒有執行過 `copilot`,沒有寫過 `~/.copilot/` | 記錄器紀錄最後一行是 `stop`;沒有殘留的背景程序 |
| 2026-12-24 14:55 前後 | 使用者先前按的「安裝並登入」那條指令的輸出進到對話:安裝成功,登入停在等瀏覽器授權,之後以結束碼 1 結束,登入沒有完成。「取消這個 不接」是在登入等授權的時候說的,所以也可能只是指不授權、不登入,不一定是整個 Story 6.1 不做;已請使用者確認範圍,確認前不改其他文件 | 對話裡的指令輸出與 app 的通知;沒有另外讀終端機 |
| 2026-12-24 15:00 前後 | 使用者確認範圍:整個不做(「不做」「這是一個我不可能會去用的ai」),並要求把剛裝的 Copilot CLI 解除安裝 | |
| 2026-12-24 15:00 | 收尾:照使用者要求解除安裝 Copilot CLI(這條線執行 `npm uninstall -g @github/copilot`);`~/.copilot/` 沒動 | 移除 3 個套件;`copilot` 指令已不存在 |
| 2026-12-24 15:05 | 取消記進文件(只加不刪):`sprint-status.yaml` 的 6.1 那一行加註記、`epics.md` 的 Epic 6 兩處加狀態、`ARCHITECTURE-SPINE.md` AD-4 的 `copilot` 列加註記 | `git diff --stat`:3 個檔,+5/−2 |
| 2026-12-24 15:05 | 沒做、交給主對話:進度檔的 `epic-6` 與 `copilot-last` 規則;把「移除程式裡的 `copilot` 佔位」列進延後清單(`main` 的延後清單已改格式,這條分支是舊的) | 共用筆記 |

補查到的事(2026-12-24,[指令參考](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference)):

- 有 `copilot login` 子指令(逐字:「Authenticate with Copilot via OAuth.」),在本機終端機預設走瀏覽器流程;權杖存進系統的憑證儲存區。登入不必進互動畫面。
- 有 `-i PROMPT`／`--interactive=PROMPT`(逐字:「Start an interactive session and automatically execute this prompt.」)。
- 這台電腦沒有 `tmux`,有 `screen`、`expect`、`script` 與 python3 的 `pty`:互動畫面可以在背景操作,不用開視窗。實際可不可行要裝好 Copilot CLI 才能試。

### 記錄器(唯讀)

- 2026-12-24 14:01 起在背景跑,最多 10 小時;每 0.1 秒看一次 `~/.copilot` 與 `~/copilot-home-sample`。
- 記下:什麼時候看到新的一行、檔案大小、事件型別、欄位名、值的種類與長度、id 的雜湊前 8 碼、資料夾裡的檔名(數字換掉)、`workspace.yaml` 的鍵與值的寫法種類。
- 另外照原樣記一張固定清單上的代碼欄位(只在值是單一個代碼字時):工具名稱、批准種類與結果、中止原因、結束種類、版本號、模型名稱、`turnId` 等。
- 不記:提示、回覆、指令、檔案內容、路徑。
- 用假資料測過(12 項檢查都過):紀錄裡找不到任何內容文字與路徑;被監看的資料夾在只有記錄器在跑的期間沒有任何變動;寫到一半的行、檔案變短、整檔換掉、重複的 `id`、壞掉的行都認得出來。
- 記錄器與它的紀錄放在這個對話的暫存資料夾,不進 repo;結論整理後寫回這份規格。

## 調查結果

### 參考模式

最像的是 Cursor 轉接器:一個 session 一個資料夾、一個紀錄檔,靠共用的 JSON Lines 核心讀檔與監看(`src/main/detection/adapters/cursor/cursor.ts:124-175`)。新來源不用改共用核心:`src/main/detection/adapters/jsonl/source.ts:75-149` 的選項已經涵蓋(`locate`、`follow`、`scan`、`translate`、`nameEvent`、`startState`)。

流程:監看器報變動 → 共用核心呼叫 `locate` 確認是不是紀錄檔 → 從上次讀到的位置讀新的行 → 每行交給 `translate` 轉成共用事件 → 一次讀取的事件一起交給 `main/detection` → 判斷器與推測決定狀態 → StageView → 面板與畫布。啟動時只補讀每個檔最後 2 MiB(`src/shared/constants.ts:167`),所以翻譯要能從檔案中間開始讀。

### 影響檔案清單

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `src/main/detection/adapters/copilot/copilot.ts`(新) | main | 新增:用共用核心組出轉接器 | `find src/main/detection -type f` | 目前只有 `claude-code`、`cursor`、`gemini`、`demo`、`jsonl` |
| `src/main/detection/adapters/copilot/paths.ts`(新) | main | 新增:哪些檔是紀錄檔(`<根>/<id>/events.jsonl`),監看到第幾層 | 讀 `cursor/paths.ts` | 範本用 `partsBelow`、`shouldFollow`(`jsonl/watcher.ts:172-221`) |
| `src/main/detection/adapters/copilot/translate.ts`(新) | main | 新增:一筆紀錄轉成共用事件 | 讀 `cursor/translate.ts` | 範本是純函式,狀態由共用核心保管 |
| `src/main/detection/adapters/copilot/` 讀名稱的模組(新,檔名在計畫定) | main | 新增:從 `workspace.yaml` 取名稱 | `ls -d node_modules/yaml node_modules/js-yaml` | 兩個都不存在:沒有現成的 YAML 套件 |
| `scripts/deidentify-copilot.mjs`(新) | 工具 | 新增:真實紀錄轉成 fixture,允許清單 | 讀 `scripts/deidentify-cursor.mjs:1-120` | 範本只印數量,不印路徑與內容 |
| `test/fixtures/copilot/`(新) | 測試 | 新增 | `find test/fixtures -maxdepth 3` | 目前只有三個來源 |
| `test/main/detection-copilot*.test.ts`(新,約 4~5 個) | 測試 | 新增 | `ls test/main \| grep cursor` | Cursor 有 5 個:本體、paths、translate、project-name、fixtures |
| `src/main/main.ts:99-101`、`:299-309`、檔頭 `:11-14`、`:292-295` | main | 改:import、陣列加一個轉接器、根目錄從 `COPILOT_HOME` 或家目錄、註解 | `grep -n "Adapter\|homedir" src/main/main.ts` | 三個轉接器都用 `os.homedir()`;`grep -rn "process\.env" src` 沒有命中,這會是 `src/` 第一次讀環境變數 |
| `test/main/windows-main.test.ts:689-696`、`:1031-1034` | 測試 | 改:加 mock、啟動順序的期待值 | `grep -n "Adapter" test/main/windows-main.test.ts` | 每個轉接器一個 mock,順序寫死在期待值 |
| `src/shared/sources.ts:21`、`:134-135`、`:179-183` | 通道合約 | 改:原生 id 的註解、能力與工具清單(照樣本) | 讀檔 | 目前 `approval: 'exact'`、`question: 'none'`、`turnEnd: 'exact'`,沒有工具清單 |
| `test/shared/sources.test.ts:94-99`、`test/main/detection-inference.test.ts:302-308` | 測試 | 能力有變才改 | 讀檔 | 兩處寫死目前的能力 |
| `src/main/detection/detection.ts:21` | main | 改註解:列出的轉接器補上 Copilot | `grep -n -i cursor src/main/detection/detection.ts` | 只有註解一處 |
| `test/e2e/helpers.ts:538-545` | 測試 | 改:啟動測試用的 app 時拿掉 `COPILOT_HOME`,e2e 才不會讀到真實資料夾 | `sed -n '525,560p' test/e2e/helpers.ts` | 現在只換掉 `HOME`、`USERPROFILE`,其他環境變數照傳 |
| `ARCHITECTURE-SPINE.md:106`(AD-4 的 `copilot` 列) | 文件 | 改:照實測 | 讀檔 | 現在寫「本機沒有樣本」 |
| `_bmad-output/planning-artifacts/epics.md:1140-1157` | 文件 | 實測跟驗收條件的敘述不符時才改 | 讀檔 | |
| `CODEMAP.md` | 文件 | 重新產生(`npm run codemap`) | | |
| `_bmad-output/implementation-artifacts/sprint-status.yaml:94` | 文件 | 只改 6.1 那一行;done 等 CI 全綠,由主對話安排 | 讀檔 | 現在是 `backlog` |
| `src/main/detection/adapters/jsonl/` 15 個檔(`events`、`health`、`line-hashes`、`log-adapter`、`read-plan`、`read-segments`、`read`、`reader`、`records`、`scan`、`source-calls`、`source`、`subagents`、`trailing-reads`、`watcher`) | main | 不改:新來源只要把自己的規則交進去 | 讀 `source.ts`、`reader.ts:86-340` | `locate` 每次讀取都會被呼叫;`nameEvent` 在有事件的讀取結尾送名稱 |
| `src/main/detection/reducer.ts`、`inference.ts`、`sessions.ts`、`clock.ts`、`adapter.ts` | main | 不改:判斷與推測跟來源無關 | 讀 `adapter.ts`、AD-21、AD-22 | |
| `src/panels/session-rows.ts`、`src/panels/App.tsx` | 畫面 | 不改 | `grep -rn SOURCE_DISPLAY_NAMES src/panels` | 2 處,都查對照表 |
| `src/shared/ipc.ts`、`stage-view.ts`、`detection-events.ts`、`src/preload/` | 通道合約 | 不改:沒有新通道、新事件 | 讀 `detection-events.ts` | 事件型別已足夠 |
| `.dependency-cruiser.cjs:67-87` | 工具 | 不改:兩條規則用資料夾前綴,新資料夾自動適用 | `grep -n adapters .dependency-cruiser.cjs` | `adapters-no-processes-or-electron`、`jsonl-core-not-to-source-adapters` |
| `package.json`、`package-lock.json` | 工具 | 不改:不加套件、不加 script | `npm ls --depth=0` | 相依套件齊全 |
| 用 `'cursor'`／`'copilot'` 當假來源的測試 8 個(`pool-store`、`pool-assign`、`detection-synced`、`detection-sessions`、`session-rows`、`pool`、`detection-events`、`panels`) | 測試 | 不改:跟轉接器無關 | `grep -rIc -i cursor …` | |

IPC 回應包裝:這次不新增也不修改 IPC 通道,不適用。

基準:`npm ls --depth=0` 通過。全套 vitest 這一輪還沒跑(主對話給的基準是 6788 通過、2 略過),Phase 4 開工前跑。

### 同時發生的情況

- 啟動補讀:只讀最後 2 MiB,事件標 `replay`;補讀時還開著的工具與批准照 AD-22 處理。
- 推測:能力是 `none` 的項目由 `main/detection/inference` 猜;轉接器自己不猜(AD-5)。
- session 離場:有 `session.shutdown` 就結束;沒有的話等 `sessionExpireMs`(同 Gemini、Cursor 的已知限制,AD-22)。
- resume:同一個 `<id>` 接著寫,session 用同一個 key 回來。
- 資料夾不存在:健康「找不到」,每 30 秒再找(`RECORDS_FOLDER_RECHECK_MS`)。
- 監看的資料夾數:每個 session 一個資料夾都會被監看(同 Cursor),session 很多時的負擔在 Phase 2 評估。

### 方案

實作的骨架只有一種合理做法:照 Cursor、Gemini,用共用核心。要選的是先後順序(D1)。

| 方案 | 做法 | 取捨 |
|---|---|---|
| A(建議) | 先取樣本,再定計畫、實作 | 一次做對;使用者要裝 Copilot CLI、登入、花 20~30 分鐘 |
| B | 先照公開文件做到審查,樣本以後補;留在分支不合併 | 現在就有進度;U1~U4 任何一項跟文件不同,翻譯規則、能力表、快照測試要重做;分支放久了要跟著 main 重整 |
| C | 暫緩:只留這份調查與樣本清單 | 不花時間;Copilot 的 session 繼續看不到 |

## 還沒決定

| 編號 | 問題 | 必答? |
|---|---|---|
| D2 | 樣本要不要包含一次真的錯誤(驗收接受用中止代替):a 只取中止,`session.error` 照型別定義做並註明沒有真實樣本 / b 另外想辦法弄一次真的錯誤 | 可先用建議值 a(使用者還沒回答,先照 a 取樣) |
| D3 | 規格 v1 的需求、兩個預設值與已知限制是否同意(關卡 0) | 必答;樣本看完後跟 v2 一起問 |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-24 | D1 怎麼取得真實 session | A:先取樣本再定計畫、實作。使用者安裝 Copilot CLI、登入,照步驟跑;這條線開唯讀記錄器(只記時間、檔案大小、事件型別與欄位名) | 使用者 |
| 2026-12-24 | 整張單 | 取消,不接 Copilot CLI(原話:「取消這個 不接」)。蓋掉上面的 D1、D4 | 使用者 |
| 2026-12-24 | D4 樣本沒取到,接下來怎麼做 | A2:使用者只跑安裝與 `copilot login`;這條線在背景操作 Copilot CLI 跑完「取樣步驟」。使用者同意三件事:這條線執行 `copilot`(原本的任務說明不准,這次取樣由使用者放行)、用掉約 13 個 premium request、代按練習指令的批准與拒絕 | 使用者 |
| 2026-12-24 | 讀 `workspace.yaml` 要不要加 YAML 套件 | 不加。自己寫一個只認最上層幾個鍵的讀取器,細節在計畫定。使用者可以推翻 | 這條線(預設值) |
| 2026-12-24 | `COPILOT_HOME` 從哪裡讀 | 桌寵啟動時讀自己的環境變數一次。限制見「已知限制」 | 這條線(預設值) |

## 已知限制(做完也會有)

- macOS 從 Finder 或開機自動啟動的 app 拿不到只寫在 shell 設定檔裡的環境變數,所以只在終端機設 `COPILOT_HOME` 時,桌寵看不到。Windows 的使用者環境變數沒有這個問題。
- 用已淘汰的 `--config-dir` 啟動的 Copilot CLI 偵測不到。
- GitHub Copilot app 等寫進同一個資料夾的 session 也會出現,來源一樣顯示「Copilot CLI」。
- 名稱改了(`/rename`)要等那個 session 下一次有新事件才更新。

## 這次不做

- VS Code 版 Copilot(架構已延後,`ARCHITECTURE-SPINE.md:485`)。
- 在面板上自訂 Copilot 的資料夾。
- 讀 `session-store.db`、用鎖檔判斷行程還在不在。
- 1.0 之前的舊格式(平放的 `<id>.jsonl`)。
- 量測 Copilot 的延遲(B10 那張單之後再加一列)。

## 留給這次的延後項目(`deferred-work.md`)

- `:124-126`:上一輪沒有 `turn.end` 就開始新的一輪時,舊工具會被推測。要用樣本確認 Copilot 會不會這樣寫(跟 U2、U3 一起看)。
- 其他命中的條目都是 Epic 2 各 story 自己的,跟這張單無關。

## 跟其他線的關係

- Story 2.5(Codex)也會改 `src/main/main.ts` 的轉接器陣列與註解、`test/main/windows-main.test.ts` 的 mock 與啟動順序、AD-4 的表。會衝突的是三處單行,兩邊都留即可。原訂 2.5 先合;它的筆記寫:樣本要等的話,6.1 先合也可以。
- B10(量測 NFR1)不改 `test/e2e/helpers.ts` 的既有函式;這張單只在 `launchStage` 的環境變數加一行。

## 使用者給的素材

無。
