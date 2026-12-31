# Codex CLI 轉接器(Story 2.5)

狀態:草稿   大小:一般   版本:v1
目前階段:完成(已交付)。2026-12-31 使用者 commit 並 push(`32ed607`),`main` 的 CI 全綠(Windows 的 check 與 e2e)。驗收條件第 3 條未達成(沒有真實紀錄),Story 2.5 停在 `review`,要等用真實紀錄核對過才能標 done。

## 要解決什麼

偵測現在讀 Claude Code、Gemini CLI、Cursor 三種(`src/main/main.ts:296-310`)。使用者同時開 Codex CLI 時,它的 session 不會出現在面板,也不會有角色。`codex` 這個來源代碼與能力表早就有了(`src/shared/sources.ts:156`),但沒有轉接器。

## 做完會看到什麼

- 「管理 session」頁多出 Codex CLI 的 session,狀態跟著它的紀錄變:思考中、工作中、做完了、等你回覆、休息中。
- 名稱:在 Codex 裡改過名(`/rename`)就顯示那個名稱,否則顯示工作資料夾的名稱。
- 跳批准或提問時,約 10 秒後顯示「要你批准」或「要你決定」,並標「推測」(Codex 不把批准、提問寫進紀錄)。
- 轉接器健康多一列「Codex CLI」。沒裝 Codex 的電腦顯示「找不到」,其他功能不受影響。

## 需求與驗收

驗收條件原文在 `_bmad-output/planning-artifacts/epics.md:394`。

| 編號 | 需求 | 怎麼看出做到了 |
|---|---|---|
| R1 | 讀 `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`,session 出現在面板;思考中、工作中、等你回覆、做完了、休息中由紀錄判斷 | 樣本的快照測試;實機開一個 Codex session 看面板 |
| R2 | 顯示名稱優先取 `~/.codex/session_index.jsonl` 裡該對話最新一筆 `thread_name`;沒有或是空的,就用工作資料夾名稱;索引變了名稱跟著變 | 測試;實機 `/rename` 後看面板 |
| R3 | 能力表 approval、question 是 `none`:批准、提問由推測產生並標「推測」。提問工具 `request_user_input` 推測成「要你決定」;`wait_agent`、`sleep` 不推測 | `test/shared/sources.test.ts`、推測測試 |
| R4 | 「出錯了」只在紀錄有寫時顯示:`task_complete` 帶 `error` | 測試 |
| R5 | 完全唯讀:只開 `sessions/` 底下的 `rollout-*.jsonl` 與 `session_index.jsonl` 來讀;不寫檔、不執行 `codex`;不開 `auth.json`、`config.toml`、`history.jsonl`、`*.sqlite`、`*.lock`、`*.jsonl.zst`、`archived_sessions/` | 測試比對 fixture 資料夾前後雜湊,並記錄實際開過哪些檔(NFR2) |
| R6 | `test/fixtures/codex/` 是去識別化的真實紀錄,快照測試通過 | 測試;fixture 由白名單腳本產生 |
| R7 | 壞行跳過並計數;連續 20 行讀不懂,健康標 `degraded`;資料夾不存在標 `missing`,之後出現會自動接上 | 測試(沿用共用核心的行為) |
| R8 | subagent 的紀錄不另外出現一個 session,算在它的根 session 上 | 測試 |
| R9 | 既有三個來源的行為不變 | 既有測試不改斷言、全部通過 |

## 影響層面

| 層 | 有 / 沒有 | 說明與依據 |
|---|---|---|
| 畫面:設定面板 | 沒有改程式 | session 列與健康列都照 StageView 的內容畫(`src/panels/session-rows.ts:281`、`:302-307`),來源名稱「Codex CLI」已有(`src/shared/sources.ts:194`) |
| 畫面:桌面角色 | 沒有 | 只看 StageView 的狀態 |
| preload 與通道合約 | 沒有新通道 | 只動 `src/shared/sources.ts` 的 codex 能力(提問工具、不推測的工具)與註解 |
| main 業務邏輯 | 有 | 新增 `src/main/detection/adapters/codex/`,`src/main/main.ts` 多接一個轉接器 |
| 存檔格式 | 沒有 | 不新增設定 |
| 角色包 API | 沒有 | 8 種狀態不變 |

## 固定問題(程式與驗收條件已經回答的)

| # | 問題 | 答案與依據 |
|---|---|---|
| 1 | 畫面上會看到什麼 | 見「做完會看到什麼」 |
| 2 | 什麼情況會出現、什麼情況不會 | 2 小時內修改過的紀錄才出現(`discoveryWindowMs` 預設 7,200,000,`src/shared/settings.ts:242`);更舊的不出現,之後又被寫入(resume)才出現。剛開、還沒送出第一句話的 Codex 不會出現,因為那時還沒有紀錄檔(見「已查到的事實」) |
| 3 | 跟其他事撞在一起 | 各來源各自一個轉接器,互不影響;細節見「同時發生的情況」 |
| 4 | 已存的設定與角色包 | 都不動,沒有新設定 |
| 5 | 不能被改到的 | 其他三個來源的行為、判斷器的條件表與優先序、共用事件的格式 |
| 6 | 這次不做 | 見「這次不做」 |

## 還沒決定

| 編號 | 問題 | 必答? |
|---|---|---|
| (沒有) | Q2、Q3 用建議值,內容移到下面備查 | |

## 已決定

| 日期 | 問題 | 決定 | 誰決定 |
|---|---|---|---|
| 2026-12-24 | 大小 | 一般(新增轉接器,八個階段都走) | 開發 |
| 2026-12-24 | Q1 樣本怎麼取得(A 安裝 Codex 照清單跑;B 不裝,照原始碼做、fixture 用合成紀錄、不標 done;C 暫緩) | A。依據是行動,不是文字回答:使用者執行了標明「選 A 才跑」的兩條指令(安裝、`codex --version` 回 `codex-cli 0.180.0`) | 使用者 |

| 2026-12-24 | 樣本還沒產生(Codex 停在登入畫面)時怎麼辦(登入繼續跑;或改成照原始碼先做、用合成紀錄、2.5 停在 `review`) | 登入繼續跑 | 使用者 |
| 2026-12-24 | Q5 兩次回「跑完了」都沒有樣本,接下來怎麼處理:(a) 登入後做精簡版 4 步(一般的一輪、等批准 15 秒再同意、`/rename`、`/quit`),其餘情境照原始碼做;(b) 不登入,全部照原始碼做,樣本用合成紀錄並標明不是真實紀錄,驗收條件第 3 條不算達成,2.5 停在 `review`,留一條延後項目;(c) 暫緩 | a。開發同時告知:下次回「跑完了」仍沒有樣本,就改走 b,不再問 | 使用者 |
| 2026-12-24 | Q5 的後續:使用者回「跑完了,可以開始寫」,核對仍沒有樣本(Codex 是 13:46 啟動的同一個程序,停在登入選單;沒有 `sessions/`、沒有 `auth` 檔;樣本用的資料夾是空的) | 照先前告知的約定改走 b:照原始碼做,樣本用合成紀錄並標明,2.5 停在 `review`,留延後項目「拿到真實紀錄後核對並換樣本」 | 開發依約定執行(使用者事前被告知,沒有反對) |
| 2026-12-24 | 計畫 `plan-v1.md` 與測試計畫 | 同意,可以開始寫程式(原話:「跑完了,可以開始寫」) | 使用者 |
| 2026-12-24 | Q2、Q3 | 用建議值(已在回報裡告知,使用者沒有異議) | 開發,使用者可推翻 |
| 2026-12-30 | 本機 e2e 與看成品 | 主對話轉達使用者 2026-12-30 的決定:所有線都先不跑本機 e2e、也不試跑(看成品);不請他跑 `npm run e2e`、`npm start`、`npm run preview`。報告與簽收照實寫「本機 e2e 沒有跑」「沒有實際看過」,延後清單檔尾記一筆要補跑什麼;push 之後 Windows CI 的 e2e 仍是完成的門檻 | 使用者(由主對話轉達,不是他在這個對話裡親自說的) |
| 2026-12-30 | 停止所有工作 | 主對話轉達使用者的指示:「停止所有工作」。停掉背景的兩個審查子代理,只在報告補中斷紀錄 | 使用者(由主對話轉達) |
| 2026-12-31 | 解除暫停 | 主對話轉達使用者 2026-12-31 的指示:LICENSE 那條已完成,換這條開始做;從報告的中斷紀錄接手(重新派審查),做到可以交付。仍然有效:不跑本機 e2e、不試跑;沒有真實樣本,驗收條件第 3 條記為未達成,做完停在 `review`、不標 done;git 寫入由使用者執行;`sprint-status.yaml` 只改自己那一行 | 使用者(由主對話轉達) |
| 2026-12-24 | Q4 名稱索引怎麼讀(方案 1~3,見「方案」) | 方案 1:獨立的小模組定時看索引有沒有變,有變才重讀,由 Codex 轉接器在共用核心外面合併 | 使用者 |

Q2、Q3 的原文(採用的就是其中的建議值):

| 編號 | 問題 | 必答? |
|---|---|---|
| Q2 | Codex 自己開的對話要不要顯示:`source` 是 `internal`(記憶整理、自動審查),或子代理種類是 `compact`、`memory_consolidation`、`other`。建議不顯示,它們不是使用者或模型開來做事的。模型開的子代理(`thread_spawn`)與 `/review` 的審查算在根對話上(Q3) | 可先用建議值 |
| Q3 | 2026-11-11 舊草稿的四個決定是否沿用:subagent 算在根 session;`codex exec`、IDE 擴充與桌面 app 開的 session 也顯示;不支援 `CODEX_HOME`(固定讀 `~/.codex`);提問工具與不推測的工具如 R3。建議全部沿用 | 可先用建議值 |

舊草稿 `_bmad-output/implementation-artifacts/spec-2-5-codex-cli-adapter.md` 記著 2026-11-11 的決定(含「使用者安裝 Codex CLI 照清單跑」)。之後 Codex 曾裝過 0.167.1 但沒執行,又應要求移除(`deferred-work.md:174`),所以 Q1 重新問一次。

## 這次不做

- 不讀 SQLite。0.180.0 起終端介面的新對話是 `paginated` 模式,名稱的正本在 `~/.codex/` 的 SQLite;只有明確改名時才會同時寫進 `session_index.jsonl`。自動產生的標題若沒寫進索引,就顯示資料夾名稱。
- 不讀壓縮檔 `rollout-*.jsonl.zst`(7 天沒動的紀錄可能被壓縮)與 `archived_sessions/`。
- 不支援 `CODEX_HOME`。
- 沒有 session 結束訊號:`/new`、`/clear`、關掉 Codex 之後,舊 session 照逾時離開(跟 Gemini、Cursor 一樣)。
- 不裝 hook、不改 Codex 的設定(AD-4)。
- 不改其他來源的偵測,不拆共用核心。

## 使用者給的素材

無。

## 已查到的事實(2026-12-24,只看公開原始碼,沒有真實紀錄)

依據是 `openai/codex` 的標籤 `rust-v0.180.0`(2026-12-23 發行的最新穩定版)。官方文件(repo 的 `docs/`)只剩導向網站的短檔,沒有說明紀錄格式,所以格式以寫檔的原始碼為準。舊草稿依據的是 2026-11-11 的 commit,六週內格式改了不少,下表標出差異。

| 項目 | 0.180.0 的情況 | 原始碼位置(`codex-rs/` 底下) | 跟舊草稿比 |
|---|---|---|---|
| 檔案位置 | `~/.codex/sessions/YYYY/MM/DD/rollout-<本地時間>-<thread id>.jsonl`;還原過的對話是 `rollout-<時間>-<thread id>_<rollout id>.jsonl` | `rollout/src/recorder.rs` 的 `precompute_new_rollout_path`、`rollout/src/rollout_file_name.rs` | 相同 |
| 每行格式 | `{timestamp, ordinal?, type, payload}`;`type` 有 `session_meta`、`response_item`、`event_msg`、`turn_context`、`compacted`、`token_usage_record`、`world_state` 等 13 種 | `history/src/rollout_payload.rs` 的 `RolloutItemWire` | 多了 `ordinal` 與幾種新的 `type` |
| 第一行 | `session_meta`:`id`、`session_id`(根對話的 id)、`parent_thread_id`、`cwd`、`source`、`thread_source`、`history_mode`、`cli_version`,還帶整份系統提示(`base_instructions`),所以這一行可能有幾十 KB | `protocol/src/protocol.rs` 的 `SessionMeta` | 多了 `session_id`、`history_mode` |
| 檔案何時出現 | 新對話先算好路徑,第一次要存檔時才建檔;之後每批紀錄馬上寫入 | `rollout/src/recorder.rs`(`deferred_creation`、`flush_if_materialized`) | 相同 |
| 兩種歷史模式 | `legacy` 與 `paginated`。終端介面的新對話用 `paginated` | `rollout/src/policy.rs`、`tui/src/app_server_session.rs:3409` | 新的 |
| 兩種模式都會寫的 | `task_started`、`task_complete`、`turn_aborted`、`token_count`,以及所有 `response_item`(`function_call`、`function_call_output`、`custom_tool_call`、`custom_tool_call_output`、`local_shell_call`、`tool_search_call`、`tool_search_output`、`message`、`reasoning` 等) | `rollout/src/policy.rs` 的 `persisted_event_msg`、`should_persist_response_item` | 對照表只用這些,兩種模式都適用 |
| 不寫的 | 批准請求(`exec_approval_request`、`apply_patch_approval_request`、`request_permissions`)、提問(`request_user_input`)、`error`、`stream_error` | 同上(列在 transient) | 相同 |
| 一輪的開始與結束 | `event_msg` 的 `task_started`(別名 `turn_started`)、`task_complete`(別名 `turn_complete`,失敗時帶 `error`)、`turn_aborted`(`reason`:`interrupted`、`replaced`、`review_ended`、`budget_limited`) | `protocol/src/protocol.rs:1595`、`:1604`、`TurnCompleteEvent`、`TurnAbortReason` | 多了 `budget_limited` |
| 工具呼叫先寫再執行 | 模型送出工具呼叫後,先把 `function_call` 寫進紀錄,才排進執行(註解原文:persist the item immediately, and queue the tool execution)。所以等批准時,紀錄裡有 `function_call`、沒有對應的 output | `core/src/stream_events_utils.rs:370-430` | 舊草稿標「未驗證」;這次在原始碼確認了,但仍沒有真實紀錄佐證 |
| 工具名稱 | 提問 `request_user_input`(另有 `request_user_input_async`);等待 `wait_agent`、`sleep`。`function_call` 多了 `namespace` 欄位 | `core/src/tools/handlers/request_user_input_spec.rs:13`、`sleep.rs:28`、`multi_agents_spec.rs:313` | 多了 async 版與 `namespace` |
| 名稱索引 | `~/.codex/session_index.jsonl`,每行 `{id, thread_name, updated_at}`,只加不改,同一個 id 以最後一行為準;刪除對話時會整檔重寫(先寫暫存檔再換掉)。旁邊有 `session_index.jsonl.lock` | `rollout/src/session_index.rs` | 相同 |
| 名稱何時寫進索引 | 明確改名時(兩種模式都寫)。`paginated` 對話的名稱正本在 SQLite | `thread-store/src/local/update_thread_metadata.rs:160-170`、`read_thread.rs` 的 `thread_name_from_metadata` | 新的 |
| subagent | 自己一個 rollout 檔,跟其他檔放在同一個日期資料夾,要讀第一行才分得出來:`source` 是 `{"subagent": …}`,`session_id` 是根對話的 id | `protocol/src/protocol.rs` 的 `SubAgentSource` | 欄位改了 |
| 壓縮 | 7 天沒動的紀錄可能被壓成 `.jsonl.zst`;resume 時會解回 `.jsonl` | `rollout/src/compression.rs`(`MIN_ROLLOUT_AGE`) | 新的 |
| 斜線指令 | `/rename`、`/new`、`/clear`、`/plan`、`/resume`、`/fork`、`/quit` 都還在 | `tui/src/slash_command.rs` | 相同 |

2026-12-24 使用者安裝後(開發只讀套件資訊與資料夾清單,沒有執行 `codex`):全域套件是 `@openai/codex` 0.180.0,跟上表依據的版本相同;`~/.codex/` 目前只有 `tmp/`,還沒有 `sessions/`。

2026-12-24 第一次啟動 `codex`(停在登入畫面)之後,`~/.codex/` 多了這些(只看名稱與大小,沒有開檔):`config.toml`、`installation_id`、`version.json`、`state_5.sqlite`、`logs_2.sqlite`、`goals_1.sqlite`、`memories_1.sqlite`、`queue_1.sqlite`(各有 `-shm`、`-wal`)、`log/`、`skills/`、`tmp/`、`.tmp/`。還沒有 `sessions/` 與 `session_index.jsonl`,符合「送出第一句話才建紀錄檔」。轉接器只認 `sessions/` 與 `session_index.jsonl`,其餘都不碰。

2026-12-24 使用者第二次回「跑完了」後的核對(只看程序清單、資料夾名稱與數量,沒有開任何檔):Codex 仍是 13:46 啟動的那一個程序,終端機畫面還停在登入選單;`~/.codex/` 沒有 `sessions/`、沒有 `session_index.jsonl`、沒有 `auth` 開頭的檔;樣本用的工作資料夾是空的(第 1 步會建立的 `hello.txt` 不存在)。結論:沒有登入,9 步都沒有執行,目前沒有任何真實紀錄。

還沒有真實紀錄可以證實的事:

1. 等批准時紀錄實際的樣子(只在原始碼確認)。
2. 一般使用時實際出現的工具名稱(例如執行指令用哪個工具)。
3. 自動產生的對話標題會不會寫進 `session_index.jsonl`。
4. 批准被拒絕、Esc 中斷時實際寫了哪些行。
5. subagent 的 `session_meta` 實際內容。

## 對照表:紀錄怎麼變成狀態(依 0.180.0 原始碼;沒有真實樣本核對過)

每一行是 `{timestamp, type, payload}`。讀法寬鬆:多出來的欄位照放行,型別不對的欄位當成沒有。

### 第一行決定這個檔是什麼

第一行要是 `session_meta` 而且 `payload.id` 可用,才開始跟這個檔;不是的話先不跟,下次檔案有變再試。

| `payload.source` | 這個檔算什麼 | session |
|---|---|---|
| 下面兩列以外的都算:字串(`cli`、`vscode`、`exec`、`mcp`、`unknown`)、`{"custom": …}`,或沒有這個欄位 | 主對話 | `codex:<payload.id>` |
| `{"subagent": {"thread_spawn": …}}` 或 `{"subagent": "review"}` | 子代理 | 算在根對話 `codex:<payload.session_id>` 上;`session_id` 沒有或等於自己的 `id` 時,改用 `parent_thread_id`;都沒有就不顯示 |
| 其他 `{"subagent": …}`(`compact`、`memory_consolidation`、`other`)、`{"internal": …}`,或 `thread_source` 是 `guardian_review`、`memory_consolidation` | Codex 自己開的 | 不顯示(Q2 的建議值) |

### 主對話的每一行

| 紀錄 | 送出的共用事件 | 面板上的效果 |
|---|---|---|
| 這個檔讀到的第一筆 | `session.start`,再送 `session.meta`(名稱) | session 出現 |
| `event_msg`:`task_started`(或 `turn_started`) | `turn.start` | 思考中 |
| `response_item`:`function_call`、`custom_tool_call`(有 `call_id` 與 `name`) | `tool.start` | 工作中;開著超過 10 秒推測成「要你批准」,`request_user_input` 推測成「要你決定」,`wait_agent`、`sleep` 不推測 |
| `response_item`:`local_shell_call`、`tool_search_call`(有 `call_id`) | `tool.start`,工具名稱固定為 `local_shell`、`tool_search` | 同上 |
| `response_item`:`function_call_output`、`custom_tool_call_output`、`tool_search_output`(有 `call_id`) | `tool.end` | 回到思考中 |
| `event_msg`:`task_complete`(或 `turn_complete`) | 帶 `error` 物件時先送 `error`,再送 `turn.end` | 做完了,之後等你回覆;有 `error` 時先顯示出錯了 |
| `event_msg`:`turn_aborted`(Esc 中斷等) | 帶 `error` 物件時先送 `error`,再送 `turn.end` | 同上 |
| 其他有 `timestamp` 的行(`message`、`reasoning`、`web_search_call`、`turn_context`、`token_count` …) | `activity` | 不改狀態,只更新最後活動時間 |
| 沒有 `timestamp` 又不屬於上面任何一種的行 | 不送 | 無 |

- 連續兩個 `turn.end` 只送一個(中間有 `turn.start` 或 `tool.start` 才重新算)。
- 事件的時間用該行的 `timestamp`;沒有就用同一個檔目前讀到最新的時間,再沒有就用檔案的修改時間。
- 工具名稱只取 `name`,不含 `namespace`。

### 子代理的每一行(送到根對話上)

| 紀錄 | 送出的共用事件 |
|---|---|
| 工具呼叫(同上四種) | 根對話的 `tool.start` |
| 工具結果(同上三種) | 根對話的 `tool.end` |
| `task_complete`、`turn_aborted` | 替這個子代理還開著的工具各送一個 `tool.end`(它被中斷時不會留下關不掉的工具),再送 `activity` |
| 其他任何一行 | `activity` |

根對話還沒在讀過的檔裡開始之前,子代理的事件都不送。子代理自己的一輪開始、結束、錯誤不會變成根對話的。

### 名稱

`session_index.jsonl` 裡該對話 id 最後一筆非空白的 `thread_name`;沒有就用第一行 `cwd` 的最後一段(資料夾名稱)。每次讀到新紀錄時帶一次;索引有變時,對還沒逾時的 session 補送一次。

## 留給這次的延後項目(`deferred-work.md`)

- 172~174:Story 2.5 本體(這張單)。其中「抽共用讀檔模組」已由 Story 2.6 做完,改成直接使用 `src/main/detection/adapters/jsonl/`。
- 318:對話被刪時立刻離場,是否比照到 Codex。不納入,這次沒有結束訊號可用。

## 樣本清單(選 A 時由使用者執行,約 15 分鐘)

準備:安裝 Codex CLI 0.180.0,用 ChatGPT 付費方案或 API key 登入;開一個空資料夾當工作目錄,避免紀錄裡有真實專案的內容。

| # | 做什麼 | 要確認的事 |
|---|---|---|
| 1 | 請它「列出這個資料夾的檔案,再建立 hello.txt」 | 一般的一輪與工具呼叫 |
| 2 | 請它「執行 curl -I https://example.com」,跳出批准時先等 15 秒再同意 | 等批准時紀錄的樣子、時間差 |
| 3 | 請它「執行 curl -I https://example.org」,這次不同意 | 批准被拒絕時寫了什麼 |
| 4 | 請它「從 1 數到 300,每行一個數字」,開始輸出後按 Esc | 中斷時寫了什麼 |
| 5 | 輸入 `/rename 樣本一` | 名稱索引 |
| 6 | 輸入 `/plan`,再請它「幫我規劃一個小工具,開始前先問我一個問題」,它提問時先等 15 秒再回答 | 提問工具的名稱與時間差 |
| 7(可選) | 請它「用一個子代理列出這個資料夾的檔案」 | subagent 的紀錄 |
| 8 | 輸入 `/new`,再說一句話 | 新對話是新的檔;舊的沒有結束訊號 |
| 9 | 輸入 `/quit` | 結束時有沒有多寫什麼 |

不取樣的:resume(原始碼顯示直接開舊檔續寫,不再寫 `session_meta`)、一輪失敗的 `error`(不容易刻意做出來,欄位以原始碼為準)。

跑完後,由開發用只看結構的指令核對(只印 `type`、欄位名稱、工具名稱、行數、時間差,不印內容),再定稿對照表。

## 調查結果(Phase 1,2026-12-24)

### 現在的流程

紀錄檔改變 → 共用 JSONL 轉接器(`src/main/detection/adapters/jsonl/log-adapter.ts`)讀新行 → 各來源的 `translate` 翻成共用事件 → `detection.ts` → `sessions.ts` 套用並推測 → `reducer.ts` 判斷狀態 → StageView → 面板與角色。

- 最像的既有功能是 Gemini CLI 轉接器(148 行的 `gemini.ts`):session id 也在檔案的第一行,靠共用核心的 `startState`(`jsonl/source.ts:124`)在跟檔之前先讀第一行,上限 1 MiB(`src/shared/constants.ts:216`)。Codex 的第一行有幾十 KB,夠用。
- 一輪結束有寫的來源是 Cursor(`turnEnd: 'exact'`);Codex 的能力表已是 `turnEnd: 'exact'`(`src/shared/sources.ts:156`),符合 `task_complete`。
- 轉接器外面再包一層、另外讀第二種檔案,已有先例:Claude Code 的狀態檔(`claude-code/claude-code.ts:177-297`,用 `context.setTimer` 每秒讀一次,攔下 `emit` 合併)。Codex 的名稱索引可以比照。
- 共用核心不會自己送 `session.end`(`log-adapter.ts:37`),所以 Codex 的 session 照逾時離開。
- 共用核心在每次讀完後會再送一次目前的顯示名稱(`nameEvent`,`jsonl/source.ts:137`)。
- 面板的健康列照 StageView 的 `adapters` 內容列出,不用改畫面(`src/panels/session-rows.ts:302-307`)。

### 影響檔案

| 檔案:行號 | 層 | 改 / 不改,原因 | 驗證指令 | 輸出重點 |
|---|---|---|---|---|
| `src/main/detection/adapters/codex/`(新) | main | 改:`paths`、`translate`、名稱索引、`codex.ts` | `find src/main/detection -type f` | 目前沒有 `codex` 資料夾 |
| `src/main/main.ts:296-310`、註解 `:12`、`:72`、`:294`、`:565` | main | 改:多接 `createCodexAdapter`,註解補上 Codex | `grep -n 'createDetection({\|createGeminiAdapter' src/main/main.ts` | 轉接器陣列在 299~308 行,目前三個 |
| `src/shared/sources.ts:116-117`、`:156` | 通道合約 | 改:codex 的提問工具、不推測的工具;註解 | `grep -n 'codex' src/shared/sources.ts` | 目前沒有工具清單,註解寫「由 Story 2.5 補上」 |
| `src/shared/constants.ts` | 通道合約 | 可能改:名稱索引的重讀間隔(方案 1 才要) | `grep -n '_MS =' src/shared/constants.ts` | 現有 `STATUS_FILE_POLL_MS = 1_000` 可參考 |
| `scripts/deidentify-codex.mjs`(新) | 工具 | 改:白名單去識別化(範本 `scripts/deidentify-gemini.mjs`,646 行) | `ls scripts` | 目前有 claude-code、cursor、gemini 三支 |
| `test/fixtures/codex/`(新) | 測試 | 改:樣本 | `ls test/fixtures` | 目前有 claude-code、cursor、gemini |
| `test/main/detection-codex*.test.ts`(新) | 測試 | 改:路徑、翻譯快照、轉接器、fixture 與唯讀 | `ls test/main \| grep detection-gemini` | Gemini 有 4 個測試檔可當範本 |
| `test/main/windows-main.test.ts:680-686`、`:1030-1034` | 測試 | 改:多一個轉接器的 mock 與啟動順序 | `grep -n 'createGeminiAdapter' test/main/windows-main.test.ts` | 目前期待三個轉接器 |
| `test/shared/sources.test.ts:70` | 測試 | 改:codex 能力的斷言 | `grep -n -i codex test/shared/sources.test.ts` | 目前斷言沒有工具清單 |
| `ARCHITECTURE-SPINE.md` AD-4 的 `codex` 列(103 行) | 文件 | 交付時更新:名稱正本在 SQLite、已知抓不到的項目 | `grep -n codex` | 目前寫「批准、提問、錯誤」抓不到;錯誤其實在 `task_complete` 有寫 |
| `CODEMAP.md`、`sprint-status.yaml:52`、`deferred-work.md`(檔尾加) | 文件 | 交付時更新 | `grep -n '2-5' sprint-status.yaml` | 目前 `backlog` |
| `src/main/detection/adapters/jsonl/`(15 檔)、`gemini/`、`cursor/`、`claude-code/`、`demo/` | main | 不改:Codex 需要的入口(`startState`、`nameEvent`、`gate`)都已經有 | 讀 `jsonl/source.ts` | 見上 |
| `detection.ts`、`sessions.ts`、`inference.ts`、`reducer.ts`、`adapter.ts`、`src/shared/detection-events.ts` | main、合約 | 不改:事件種類與推測規則都已支援 | 讀檔 | `tool.start` 開著超過 `approvalInferMs` 就推測;提問工具依能力表 |
| `src/panels/`、`src/overlay/`、`src/preload/` | 畫面 | 不改:只看 StageView | `git grep -n 'SOURCE_DISPLAY_NAMES' -- src/panels` | 來源名稱與健康都是查表 |
| `test/e2e/` | 測試 | 不改:暫存的 HOME 沒有 `.codex`,Codex 會是「找不到」;沒有測試斷言健康列的數量 | `git grep -n 'adapters' -- test/e2e` | 只有 `status-file.spec.ts:107` 看 claude-code 的健康 |
| 其餘提到 `codex` 的 18 個測試檔(`pool-assign`、`detection-sessions`、`session-rows` 等) | 測試 | 不改:它們只把 `codex` 當成一個來源代碼來用 | `git grep -c -i codex -- test` | 測試共 20 個檔提到 `codex`,要改的是上面列的 2 個 |

不新增 IPC 通道,所以沒有回應包裝要記錄。不需要新的外部套件。

### 同時發生的情況

- 剛開、還沒送出第一句話:紀錄檔還沒建,session 不會出現。送出後才出現。
- 等批准:紀錄停在 `function_call`,10 秒(`approvalInferMs`)後推測成「要你批准」。指令本身跑超過 10 秒也會被推測成批准,跟沒有狀態檔的 Claude Code 一樣。
- 提問:`request_user_input` 開著超過 10 秒,推測成「要你決定」。
- 同一個對話有兩個檔(還原之後):兩個檔對到同一個 session。
- subagent:檔名看不出來,讀第一行才知道。它的工具算在根 session 上;根 session 還沒出現時,它的紀錄先不算。
- resume 舊對話:寫回舊日期資料夾裡的檔,所以年、月、日資料夾都要跟,檔案只跟最近修改過的。
- 舊紀錄被壓成 `.zst` 再被 resume:Codex 會解回 `.jsonl`,當成新出現的檔補讀。
- 名稱索引被整檔換掉:每次重讀整個檔,取每個 id 的最後一行。
- `/new`、`/clear`、關掉 Codex:舊 session 沒有結束訊號,照逾時離開。
- Story 6.1(Copilot)同時改 `main.ts`、`windows-main.test.ts`、可能還有 `sources.ts`、`constants.ts`、AD-4:Codex 的改動集中在自己的區塊,合併順序是這張單先。

### 方案(Q4:名稱索引怎麼讀)

rollout 的部分只有一種合理做法:沿用共用 JSONL 核心,加上 Codex 自己的 `paths` 與 `translate`。Gemini、Cursor 都是這樣,共用核心需要的入口都已經有。要選的是名稱索引這個「第二個檔」怎麼讀。

| 方案 | 做法 | 複雜度與風險 | 修改範圍 | 相容性 |
|---|---|---|---|---|
| 1(建議) | 獨立的小模組,定時看 `session_index.jsonl` 的大小與修改時間,有變才重讀;由 Codex 轉接器包在共用核心外面合併(比照 Claude Code 狀態檔) | 低。名稱最慢晚一個間隔才更新 | 只有 `codex/` 與一個常數 | 不影響其他來源 |
| 2 | 用檔案監看(chokidar)跟這一個檔 | 中。索引會被整檔換掉,監看單一檔案在換檔時容易失效,還要多管一個監看器 | `codex/` | 不影響其他來源 |
| 3 | 把「第二個檔」做進共用核心 | 高。會動到三個既有來源,Story 6.1 也在同一時間用這個核心 | `jsonl/` 與四個轉接器 | 要重跑所有來源的測試 |

### 等樣本期間補查到的(2026-12-24)

基準(還沒改任何程式):這個 worktree 既有的 `node_modules` 可用(`npm ls --depth=0` 沒有缺少或不符),不用重裝;`npm run typecheck` 通過;`npx vitest run` 139 個檔通過、1 個略過,測試 6788 通過、2 略過,跟主線基準相同。

| 項目 | 查到什麼 | 依據 | 對做法的影響 |
|---|---|---|---|
| 改名寫在哪 | 只寫名稱索引(與 SQLite),不寫進 rollout。0.180.0 的事件定義裡沒有改名事件,`thread_name` 只出現在不存檔的 `SessionConfiguredEvent` | `protocol/src/protocol.rs:4522`、`rollout/src/policy.rs`(沒有對應項目) | 名稱不能等「下次讀到新紀錄」才更新:對話閒置時改名,紀錄檔不會動。所以要主動看索引有沒有變(Q4 方案 1 的理由) |
| 只送名稱會不會多出 session | 會。任何事件(含 `session.meta`)遇到沒在追蹤的 session 都會建立一個新的 | `src/main/detection/sessions.ts:259-290`、`src/main/detection/reducer.ts:90-95` | 索引變了,只對「還在面板上」的 session 補送名稱:轉接器記每個 session 最後一筆紀錄的時間,離現在超過 `sessionExpireMs` 減 1 分鐘就不送;它之後有新紀錄時,名稱會跟著那次讀取一起送 |
| 名稱事件算不算活動 | 不算。`session.meta` 不更新最後活動時間,不會讓 session 延後逾時,也不改狀態 | `src/main/detection/reducer.ts:90-95` | 補送名稱是安全的 |
| subagent 的閘門 | 共用核心的閘門在開檔之前就要決定讀不讀(`gate.allows`),只拿得到路徑;Codex 的 subagent 要讀第一行才分得出來 | `src/main/detection/adapters/jsonl/source.ts:65`、`reader.ts:264` | 不用共用的 `createSubagentGate`。subagent 的檔照樣跟,但 Codex 轉接器在翻譯之後過濾:根 session 還沒在讀過的檔裡開始之前,它的事件不送。閘門只用來記「哪些 session 開始了」與重設 |
| 初次掃描的順序 | 同一組裡依修改時間由舊到新 | `src/main/detection/adapters/jsonl/scan.ts:60` | Codex 只有一組(檔名分不出主對話與 subagent)。subagent 還在跑時,它的檔比根對話的新,所以根對話先讀到;已經結束的 subagent 可能先讀到而被略過,它的紀錄都是舊的,不影響現在的狀態 |
| 工具呼叫怎麼配對 | `function_call` 對 `function_call_output`、`custom_tool_call` 對 `custom_tool_call_output`、`tool_search_call` 對 `tool_search_output`、`local_shell_call` 對 `function_call_output`,都靠 `call_id`。`web_search_call`、`image_generation_call` 只有一筆,沒有對應的結束 | `protocol/src/models.rs:1150` 起的 `ResponseItem` | 只有成對的才翻成工具開始與結束;沒有可用 `call_id` 的、只有一筆的,都只算活動。否則會留下關不掉的工具,10 秒後被誤判成「要你批准」 |
| 要跟哪些資料夾 | resume 會寫回舊日期資料夾的檔 | `rollout/src/recorder.rs`(resume 開原檔續寫) | 年、月、日資料夾都要跟(名稱是 4、2、2 位數字的才跟),每個資料夾一個監看;檔案只跟最近修改過的。跟 Claude Code 每個專案資料夾一個監看是同一個量級 |

## 審查後的更正(2026-12-31)

- 「調查結果」的「初次掃描的順序」寫「已經結束的 subagent 可能先讀到而被略過,它的紀錄都是舊的,不影響現在的狀態」。這句不完全對:先被讀到的子代理如果還停在沒有 output 的工具呼叫(例如等批准),那一筆就是現在的狀態,而它會被略過,「要你批准(推測)」要等子代理再寫一筆才出現。只在 app 啟動與 sessions 資料夾消失再回來時發生。這次不修,列為已知限制並記進延後清單(審查 A 中-2、B 中-1)。
- 對照表沒有涵蓋「Codex 程序中途被關掉、之後 resume」:舊的工具呼叫沒有 output,新一輪的 `task_started` 不會關掉它,整輪會顯示「要你批准(推測)」。這次不修,記進延後清單(審查 A 中-1);要不要在新一輪開始時先關掉舊呼叫,等有真實紀錄再決定。
- 「名稱」:根對話逾時離場後由子代理的紀錄帶回來時,現在也會帶名稱(審查 B 中-2,已修)。
- 去識別化腳本保留的「代碼」從「長得像代碼」改成「在已知值清單裡」(審查 B 中-3,已修)。

