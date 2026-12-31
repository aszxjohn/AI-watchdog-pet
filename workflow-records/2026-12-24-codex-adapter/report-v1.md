# Codex CLI 轉接器(Story 2.5)實作報告

狀態:進行中   版本:v1   對應:`spec-v1.md`、`plan-v1.md`

## 開工檢查(2026-12-24)

| 項目 | 結果 |
|---|---|
| 規格已確認、計畫已同意 | 使用者回「跑完了,可以開始寫」。同意後只改了兩份檔的「目前階段」與已決定的紀錄,任務內容沒有改 |
| 每條需求對得到任務與測試 | 是,見 `plan-v1.md` 的對照表與測試計畫 |
| 使用者說過可以開始 | 是 |
| `git status` | 只有這張單的 `workflow-records/2026-12-24-codex-adapter/`(未追蹤),沒有別人的未存檔改動 |
| `npm run typecheck` | 通過 |
| 主線有沒有新 commit | 有 1 個:`eb61e60 docs: README 拿掉 Demo 分支的說明`,只動 `README.md`。跟這張單沒有重疊,交付前再請使用者合進來 |
| `node_modules` | 既有的可用(`npm ls --depth=0` 沒有缺少或不符),沒有重裝 |
| 基準 | `npx vitest run`:139 個檔通過、1 個略過;6788 通過、2 略過 |

## 樣本的狀況

沒有真實紀錄。使用者三次回「跑完了」,三次核對都是:Codex 停在登入畫面,`~/.codex/` 沒有 `sessions/`,樣本用的資料夾是空的。照事前告知的約定改走 Q5 的 b:

- 對照表、欄位、工具名稱全部以 `openai/codex` 標籤 `rust-v0.180.0` 的原始碼為準。
- `test/fixtures/codex/` 放的是照原始碼手寫的合成紀錄,不是去識別化的真實紀錄。
- 驗收條件第 3 條(樣本為去識別化的真實紀錄)**未達成**。

## 誰來寫

任務 9 個,照流程分三批交給子代理依序做,主對話核對實際改動並重跑測試:

| 批 | 任務 | 內容 |
|---|---|---|
| 一 | 1、2、3 | 共用合約、路徑、翻譯 |
| 二 | 4、5、6、7 | 名稱索引、名稱合併、轉接器、接進主程式 |
| 三 | 8 | 去識別化腳本、樣本、樣本測試 |
| 主對話 | 9 | 文件(交付時) |

## 各任務的紀錄

| 任務 | 做了什麼 | 驗證指令 | 結果 |
|---|---|---|---|
| 1 | `src/shared/sources.ts` 的 `codex` 能力加上提問工具 `request_user_input`、不推測 `wait_agent` 與 `sleep`,註解改寫;`src/shared/constants.ts` 加三個常數;`test/shared/sources.test.ts` 的斷言跟著改 | `npx vitest run test/shared/sources.test.ts` | 38 通過 |
| 2 | 新增 `codex/paths.ts`:`isRollout`、`rolloutAt`、`shouldWatch`、`scanRollouts`;測試 `test/main/detection-codex-paths.test.ts` | `npx vitest run test/main/detection-codex-paths.test.ts` | 64 通過 |
| 3 | 新增 `codex/translate.ts`:`startRollout`、`translateRecord`、`currentNameEvent`;測試 `test/main/detection-codex-translate.test.ts` | `npx vitest run test/main/detection-codex-translate.test.ts` | 174 通過 |
| 4 | 新增 `codex/session-index.ts`:唯讀讀名稱索引,大小與修改時間沒變不開檔,只讀尾端 4 MiB,檔案不在回 `missing`,其他失敗沿用上次的名稱;測試 `test/main/detection-codex-session-index.test.ts` | `npx vitest run test/main/detection-codex-session-index.test.ts` | 31 通過 |
| 5 | 新增 `codex/names.ts`:rollout 送來的名稱換成索引的;索引改了補送;離逾時不到 60 秒不送,滿逾時忘掉;測試 `test/main/detection-codex-names.test.ts` | `npx vitest run test/main/detection-codex-names.test.ts` | 22 通過 |
| 6 | 新增 `codex/codex.ts`:接共用核心(子代理等根對話開始才算),有索引才包一層定時讀;測試 `test/main/detection-codex.test.ts`(接真的 `createDetection`) | `npx vitest run test/main/detection-codex.test.ts` | 53 通過 |
| 7 | `src/main/main.ts` 多接 `createCodexAdapter`(排在 Claude Code 之後)並補四處註解;`test/main/windows-main.test.ts` 加 mock 與啟動順序;`src/main/detection/detection.ts` 檔頭註解補上 Codex CLI | `npx vitest run test/main/windows-main.test.ts` | 83 通過 |
| 4~7 核對 | 主對話讀過三個新原始檔全文與 `main.ts`、`windows-main.test.ts`、`detection.ts` 的差異;拿掉名稱索引裡計畫沒有的「含控制字元的名稱不算」規則(見下面)後重跑 | Codex 的 5 個測試檔加 `windows-main`、`sources`、`detection` 三個既有測試檔;`npm run typecheck`;`npm run lint`;`npm run depcruise` | 8 個檔 597 通過;型別、lint、相依規則都通過 |
| 1~3 核對 | 主對話讀過實際改動(共用檔的差異、兩個新原始檔全文),並重跑 | 上面三個測試檔加 `detection-inference`、`detection-sessions` 兩個既有測試檔;`npm run typecheck`;`npm run lint`;`npm run depcruise` | 5 個檔 417 通過;型別、lint、相依規則都通過 |
| 8 | 新增 `scripts/deidentify-codex.mjs`(白名單去識別化腳本)、`test/fixtures/codex/`(README、名稱索引 1 行、一個 rollout 18 行,**合成的**)、`test/main/detection-codex-fixtures.test.ts` | `npx vitest run test/main/detection-codex-fixtures.test.ts` | 60 通過 |
| 8 核對 | 主對話讀過腳本全文、樣本與 README 全文、測試檔的快照與只讀兩段和「實跑腳本」的失敗案例;確認樣本標明是合成的、沒有個人路徑;用專案自己的掃描規則掃過這個分支全部 24 個改動與新增的檔 | Codex 的 6 個測試檔加 `windows-main`、`sources`、`detection`;`npm run typecheck`;`npm run lint`;`npm run depcruise`;掃描(見「全套檢查」) | 9 個檔 657 通過;型別、lint(397 個檔)、相依規則(407 個模組)都通過;掃描 24 個檔 14,622 行 0 筆 |

## 接手紀錄(2026-12-31)

主對話轉達使用者 2026-12-31 的指示:解除暫停,從下面的中斷紀錄接手,做到可以交付。接手時核對:工作區跟停下來時一樣(改過的既有檔 6 個、新檔與紀錄檔都在,沒有半成品);分支仍在 `1f7e397`;`main` 在 `e2df75a`,比這個分支多 13 個 commit(多了 LICENSE 與發行設定、D7 與 D8 的收尾等);兩邊都改到的已追蹤檔只有 `src/shared/constants.ts`(`main` 拿掉 `STAGE_ROW_*`,跟我加的三個常數不在同一段),我的新檔沒有跟 `main` 撞名的。兩個審查子代理重新派出。

## 中斷紀錄(2026-12-30,使用者指示停止所有工作,由主對話轉達)

停在 Phase 5 的第 4 步:任務 1~8 已做完並核對,雙向對照與自我檢查已寫在本檔的「審查」;兩個審查子代理(A 正確性、B 接縫與安全)派出後還沒回報就被停掉,**沒有任何審查結果**,任務 9、接上 `main` 之後的全套檢查、簽收、交付都還沒做,也還沒 commit。工作區是完整可跑的(`src/shared/constants.ts` **沒有**還原,三個常數都在;另存的一份在共用筆記資料夾的 `story-2-5-codex-saved/`,只是備份)。接手時從這裡開始:重新派兩個審查 → 處理發現 → 請使用者把 `main` 快轉進這個分支(`main` 多 6 個 commit,`9304de7` 也改了 `src/shared/constants.ts`,快轉前要先把這個檔還原成分支原本的內容、快轉後把三個常數加回去;動手前先重查 `main` 有沒有再前進、有沒有新的重疊檔) → `npm ci`(`main` 多了開發用套件 happy-dom) → 任務 9(AD-4 的 `codex` 那一列、`npm run codemap`、延後清單檔尾加項目、`sprint-status.yaml:52` 改 `review`) → 全套檢查 → Phase 6 簽收 → Phase 7 交付。本機 e2e 與看成品照 2026-12-30 的決定不做。

## 接手紀錄(2026-12-30)

使用者回「接著做」。接手時核對:工作區只有任務 1~3 的檔,沒有半成品;`~/.codex/` 仍然沒有 `sessions/`、名稱索引與登入檔(沒有真實樣本,照原始碼做的路線不變);`main` 比這個分支多 3 個 commit(`eb61e60`、`761c70e`、`b62060a`),動到的檔跟這張單目前的改動沒有重疊,交付前請使用者快轉。合進來之後的基準:vitest 多 B10 的 52 個測試,e2e 是 62 個。第二批(任務 4~7)重新派出。

## 中斷紀錄(2026-12-24)

用量額度用完,第二批(任務 4~7)剛派出去就由主對話停掉。停掉時它還在讀規格,沒有寫任何檔(`git status` 只有任務 1~3 的檔)。接手時從任務 4 開始:派工內容照「誰來寫」的第二批,補充細節(名稱索引遇到含控制字元的名稱當成沒有名稱、`poll` 要記住最新的索引名稱給 `fromRollouts` 用、外層包裝照 Claude Code 的寫法)已寫在對話裡的派工內容,計畫的任務 4~7 也有。任務 8、9 與看成品都還沒做。

## 已知的限制(實作時確認的)

- 名稱合併用牆上時鐘(轉接器合約只給這個),判斷器用單調時鐘。系統時間往回調超過 60 秒時,可能在 session 離場後補送名稱而把它重新建出來;休眠後只會更保守(少送一次,下一筆紀錄會補上)。
- 啟動重播時,比根對話的檔更早停筆的子代理會先被讀到而略過(計畫已接受)。它當時還開著的工具呼叫不會顯示,要等它再寫入。審查後補充(2026-12-31):它如果正停在等批准,「要你批准(推測)」就不會出現,這是會少顯示一種狀態的情況,已記進延後清單。
- 根對話逾時離場後,如果先寫紀錄的是它的子代理,session 會被重新建出來但暫時沒有資料夾名稱,要等根對話自己的檔再被讀到;索引裡有名稱的話下一次輪詢會補上。2026-12-31 審查後已修:子代理的讀取也替根對話送名稱,這一條不再是限制。
- Codex 程序在工具呼叫中途被關掉、之後 resume 時,新一輪整輪會顯示「要你批准(推測)」(審查 A 中-1,2026-12-31;沒有修,已記進延後清單)。
- 沒裝 Codex 的機器:每 2 秒一次查檔(檔案不在),成本可忽略;健康列多一列「Codex CLI:找不到」。
- 測試只在 macOS 跑過;CI 只跑 Windows,要等 push 之後才知道結果。

## 測試計畫的結果

| 編號 | 結果 | 備註 |
|---|---|---|
| T1 | 通過 | `test/shared/sources.test.ts`,38 條 |
| T2 | 通過 | `test/main/detection-codex-paths.test.ts`,65 條(審查後多 1 條) |
| T3~T9 | 通過 | `test/main/detection-codex-translate.test.ts`,174 條 |
| T10 | 通過 | `test/main/detection-codex-session-index.test.ts`,31 條 |
| T11 | 通過 | `test/main/detection-codex-names.test.ts`,22 條 |
| T12~T18 | 通過 | `test/main/detection-codex.test.ts`,54 條(接真的 `createDetection`;審查後多 1 條) |
| T19 | 通過 | `test/main/windows-main.test.ts`,83 條 |
| T20、T21 | 通過 | `test/main/detection-codex-fixtures.test.ts`,63 條(審查後多 3 條)。樣本是合成的,所以 T20 驗到的是「合成樣本符合白名單、腳本會丟掉或換掉其他內容」,不是真實紀錄 |
| T22 | 通過 | 2026-12-31 接上 `main` 之後照 CI 的順序跑,全部結束碼 0;數字在「全套檢查」 |
| T23 | **沒有執行** | 本機 e2e 沒有跑(2026-12-30 使用者的決定)。push 之後 Windows CI 的 e2e 是完成的門檻 |
| T24~T26 | **沒有執行** | 沒有實際看過(同上;另外 Codex 也沒有登入) |

以上自動測試都只在 macOS 跑過。

## 跟計畫不一樣的地方

都是內部做法,使用者看得到的行為沒有變;簽收時一併請使用者確認。

| 在哪 | 計畫怎麼寫 | 實際怎麼做 | 為什麼 |
|---|---|---|---|
| `names.ts` 算「最後一筆紀錄的時間」 | 重播的事件用它的 `ts` | 重播的事件用 `ts` 與現在兩者較早的那個 | `src/main/detection/sessions.ts` 的 `eventTime` 不會把重播的事件排到未來。照原樣用 `ts`,時間戳在未來的紀錄會讓名稱合併以為 session 還很新,在它離場後補送名稱而把它重新建出來 |
| `session-index.ts` 路徑不是一般檔案(例如是資料夾)時的 `problem` | 回錯誤代碼 | 回固定字串 `not-a-file` | 這條路沒有例外可以取代碼;名稱照樣沿用上一次的 |
| `src/main/detection/detection.ts` | 不在計畫的檔案清單 | 檔頭註解列出轉接器的那一句補上 Codex CLI(只改註解) | 註解要跟行為一致(RP-25) |
| `scripts/deidentify-codex.mjs` 輸出的檔名 | 固定寫 `sessions/2026/01/01/rollout-2026-01-01T00-00-00-<樣本 id>.jsonl` | 資料夾與檔名取自該檔第一行平移後的時間(UTC);最早的那個檔就是計畫寫的檔名,其他檔照它晚多久排 | 一次給多個對話時,每個檔要有自己的檔名,而且日期資料夾要對得上內容 |
| 腳本的用法訊息 | `--out <輸出的 .codex 資料夾>` | `--out <folder>` | 腳本的訊息照專案慣例用英文 |
| 樣本測試 | 快照與只讀檢查 | 多三個案例:照時間戳一行一行寫入的狀態時間線、樣本再過一次腳本結果不變、同步之後(即時階段)的只讀檢查 | 重播看不到「要你批准(推測)」與「做完了」,第二回合的情境只有照時間寫入才驗得到 |
| `codex.ts`、`translate.ts`:名稱事件(審查後,2026-12-31) | 名稱只跟著根對話自己的檔送 | 子代理的檔每次讀出事件之後,也替根對話送一次名稱(`rootNameEvent`);轉接器記住每個已開始的根對話的資料夾名稱 | 審查 B 中-2、審查 A 低-2:根對話逾時離場後,子代理的紀錄會把它帶回來,原本帶回來的 session 沒有名稱(面板顯示 id)。使用者看得到的差別只有這個情況下名稱是對的 |
| `scripts/deidentify-codex.mjs`:哪些值算「代碼」(審查後,2026-12-31) | 長得像代碼的值(字母開頭、64 字以內的英數底線)原樣保留 | 只保留 `CODEX_CODES` 清單裡的值(依 0.180.0 原始碼整理的已知值);其他一律丟掉或換成固定值。`CODE_MAX_LENGTH` 拿掉,多匯出 `CODEX_CODES` | 審查 B 中-3:`originator` 等欄位是啟動 Codex 的用戶端自己填的,可能是公司內部工具或產品名稱,只驗形狀會原樣寫進公開的樣本 |
| `scripts/deidentify-codex.mjs`:輸出資料夾(審查後,2026-12-31) | 沒有限制 | 輸出路徑有任一段叫 `.codex` 就拒絕,什麼都不寫 | 審查 B 低-3:誤把輸出指到 Codex 自己的資料夾時,會在裡面多出合成的紀錄,轉接器會把它當成一個 session |

## 計畫沒寫到、實作時定下來的細節

| 在哪 | 細節 |
|---|---|
| `translate.ts` | 判斷 `source` 有沒有 `internal`、`subagent`、`thread_spawn`,看的是欄位在不在;值是 JSON `null` 也算有 |
| `translate.ts` | 找根對話時,只有 `session_id` 會跟自己的 `id` 比(等於自己就改用 `parent_thread_id`) |
| `translate.ts` | 子代理:已經開著的 `call_id` 再開一次只記一次;不在清單裡的工具結果仍送 `tool.end`(判斷器對不認得的 id 不做事) |
| `translate.ts` | 工具種類用自有屬性查表,`payload.type` 是 `toString` 這類字不會被當成工具呼叫 |
| `paths.ts` | 檔名區分大小寫:`Rollout-x.jsonl` 不算紀錄檔 |
| `session-index.ts` | 名稱照共用的 `displayNameOf` 處理(去頭尾空白、最多 256 個字),中間的字元原樣保留,跟其他來源一致。派工時我多加過「含控制字元的名稱不算」,核對時發現共用的事件格式並不擋這種名稱、計畫也沒有這條,已拿掉 |
| `session-index.ts` | `stat` 成功但開檔時檔案剛好不見(兩步之間被換掉):當成一般失敗,沿用名稱,下一次讀才變成 `missing`。關檔失敗不算失敗 |
| `names.ts` | 每個事件(含名稱事件)都算進最後時間。共用核心只在一次讀取有其他事件時才附名稱事件,而且它的時間是該檔最新的時間戳,所以不會跟判斷器的逾時分歧 |
| `codex.ts` | 輪詢時 `emit` 丟例外:那個名稱已記成送過,不重送,等下次改名或該 session 的下一筆紀錄(做法跟 Claude Code 的轉接器一致) |
| `deidentify-codex.mjs` | 「代碼」是字母開頭加字母、數字、底線,最多 64 個字;版本是三段數字加可選的小寫短標籤 |
| `deidentify-codex.mjs` | 讀不懂的時間輸出成 `null`,由 `fixtureProblems()` 擋下,整次不寫檔;本來就沒有的時間維持沒有 |
| `deidentify-codex.mjs` | 名稱索引只留「id 在輸入的 rollout 裡出現過」的行(第一行提到的父對話、分支來源也算);有 `--index` 但沒有行留下時寫出空檔 |
| `deidentify-codex.mjs` | 結束碼:用法錯 2,有問題 1。寫檔用「已存在就失敗」的旗標,從不覆寫;中途寫檔失敗會刪掉這次已寫的檔(建好的資料夾會留著) |
| 樣本測試 | 快照用假的牆上時鐘(樣本的時間固定在 2026-01-01,用真時鐘 session 早已逾時) |

## 看成品

**沒有實際看過。** 2026-12-30 主對話轉達使用者的決定:所有線都先不跑本機 e2e、也不試跑。所以這張單沒有請使用者開 app 看,測試計畫的 T24~T26(看成品)與 T23(本機 e2e)都沒有執行。之後要補的事記在延後清單檔尾。

## 審查(Phase 5,2026-12-30)

### 範圍

`git status` 列出的全部:改過的既有檔 6 個(`src/shared/sources.ts`、`src/shared/constants.ts`、`src/main/main.ts`、`src/main/detection/detection.ts`、`test/shared/sources.test.ts`、`test/main/windows-main.test.ts`,共 +72 −14 行),新檔是 `src/main/detection/adapters/codex/` 五個、`scripts/deidentify-codex.mjs`、`test/fixtures/codex/` 三個、`test/main/detection-codex*.test.ts` 六個,加上這個資料夾的紀錄檔。

### 規格 → 程式

行號是 2026-12-31 接上 `main`、審查後的修正都做完之後的。

| 需求 | 實作在哪 | 測試在哪 | 結果 |
|---|---|---|---|
| R1 讀 rollout、判斷狀態 | `codex/paths.ts:59`、`:96`、`:107`、`:128`;`codex/translate.ts:257`(第一行分類)、`:400`(每一行;`turn.start` `:335`、工具 `:306-314`、`turn.end` `:344`、`session.start` 與名稱 `:444-447`、`activity` `:470`);`codex/codex.ts:110-169`;`src/main/main.ts:306-309` | `detection-codex-paths.test.ts`、`detection-codex-translate.test.ts:233`、`:441`;`detection-codex.test.ts:388`、`:527`、`:744`;`detection-codex-fixtures.test.ts:1766`、`:1807` | 有 |
| R2 顯示名稱 | `codex/session-index.ts:95`(讀索引);`codex/names.ts:89`(換名稱)、`:115`(補送);`codex/codex.ts:210-227`、`:257`;`codex/translate.ts:512`(資料夾名稱)、`:535` 與 `codex/codex.ts:142-153`(子代理的讀取替根對話送名稱) | `detection-codex-session-index.test.ts`、`detection-codex-names.test.ts`、`detection-codex.test.ts:979`、`:896`、`detection-codex-fixtures.test.ts:1807` | 有 |
| R3 能力表與推測 | `src/shared/sources.ts:160-166`(註解 `:116-121`) | `test/shared/sources.test.ts:70`;`detection-codex.test.ts:466`、`:477`、`:488` | 有 |
| R4 出錯了只在紀錄有寫時 | `codex/translate.ts:337-344`(只有一輪結束帶 `error` 物件時) | `detection-codex-translate.test.ts:745`、`:788`;`detection-codex.test.ts:501` | 有 |
| R5 完全唯讀 | 整個轉接器只有兩處開檔,旗標都是 `'r'`:`jsonl/reader.ts:300`(共用核心)、`codex/session-index.ts:113`;`codex/` 底下沒有任何寫檔、建資料夾、改名、刪除、執行指令的呼叫(搜尋過) | `detection-codex-fixtures.test.ts:1950`、`:2038`(真的監看器,比對前後雜湊與開過的檔);`detection-codex-session-index.test.ts:690`;`detection-codex.test.ts:1587` | 有 |
| R6 樣本與快照測試 | `test/fixtures/codex/`、`scripts/deidentify-codex.mjs` | `detection-codex-fixtures.test.ts:277`、`:403`、`:1715` | **部分**:快照測試有、通過;樣本是合成的,「去識別化的真實紀錄」未達成 |
| R7 壞行、`degraded`、`missing` | 沿用共用核心(`codex/codex.ts:120-169` 只交設定) | `detection-codex.test.ts:1163`、`:1196`、`:1208`、`:1244` | 有 |
| R8 子代理算在根對話 | `codex/translate.ts:241-248`(找根對話)、`:354-392`(子代理的每一行);`codex/codex.ts:133-168`(根對話開始前不送) | `detection-codex-translate.test.ts:1169`;`detection-codex.test.ts:820` | 有 |
| R9 其他來源不變 | 既有檔只加 Codex 的區塊(見「範圍」);兩個既有測試檔只改跟 Codex 有關的期待值 | 全套 vitest(見「全套檢查」) | 有:接上 `main` 之後 163 個檔全部通過 |

### 程式 → 規格

| 新增的東西 | 對得回哪裡 |
|---|---|
| `CODEX_NAME_INDEX_POLL_MS`、`CODEX_NAME_INDEX_MAX_BYTES`、`CODEX_NAME_UPDATE_MARGIN_MS`(`src/shared/constants.ts:206-222`) | 計畫任務 1 |
| `paths.ts` 的 `WATCH_DEPTH`、`RolloutFile`、`isRollout`、`rolloutAt`、`shouldWatch`、`scanRollouts` | 計畫任務 2 |
| `translate.ts` 的 `RolloutKind`、`RolloutState`、`OPEN_CALLS_MAX`、`NOT_STARTED`、`startRollout`、`translateRecord`、`currentNameEvent` | 計畫任務 3 |
| `session-index.ts` 的 `SessionIndexRead`、`SessionIndexReader`、`createSessionIndexReader` | 計畫任務 4 |
| `session-index.ts` 的 `INDEX_MISSING`、`SessionIndexFs`、`SessionIndexReaderOptions` | 計畫任務 4 寫在字串與參數型別裡的東西,這裡只是取了名字(測試與 `codex.ts` 要用) |
| `session-index.ts` 的 `INDEX_NOT_A_FILE` | 計畫沒有,已列在「跟計畫不一樣的地方」 |
| `translate.ts` 的 `rootNameEvent` | 計畫沒有,審查後加的,已列在「跟計畫不一樣的地方」 |
| `names.ts` 的 `NameMerge`、`createNameMerge` | 計畫任務 5 |
| `codex.ts` 的 `CodexAdapterOptions`、`createCodexAdapter` | 計畫任務 6 |
| `scripts/deidentify-codex.mjs` 匯出的函式與固定值 | 計畫任務 8(樣本測試要用) |
| `scripts/deidentify-codex.mjs` 的 `CODEX_CODES` | 計畫沒有,審查後加的,已列在「跟計畫不一樣的地方」 |
| 新通道、新設定、新套件 | 沒有:`src/shared/ipc*`、preload、`package.json` 這張單都沒有改(`package.json` 的差異都是 `main` 帶進來的) |

### 自己檢查

| 項目 | 結果 |
|---|---|
| 沒有 `TODO`、除錯輸出、被註解掉的舊程式 | 是(腳本的 `console.log`、`console.error` 是它的正式輸出) |
| IPC 失敗時畫面有反應 | 不適用,沒有動 IPC |
| 丟出例外後,旗標和計時器會復原 | 是:`codex/codex.ts:230-248`,讀索引失敗只寫一行 log,下一次照排;`detection-codex.test.ts:1425`、`:1454` |
| 舊的設定檔和已匯入的角色包還能用 | 沒有動設定與角色包 |
| 角色包 API 文件 | 不適用 |
| 新套件都在計畫裡同意過 | 沒有新套件 |
| 沒有金鑰、個人路徑、真實角色或作品名稱 | 掃描 29 個檔 0 筆(見「全套檢查」) |
| `review-patterns.md` 同模組的舊錯 | 對過 RP-01(啟動失敗由 `detection.ts:373-394` 接住,外層的寫法跟 Claude Code 的轉接器同一順序)、RP-02(`:1489`~`:1567`)、RP-03(`:1244`)、RP-06 與 RP-07(`:1316`、`:1361`、`:1425`)、RP-12(牆上時鐘的限制已列在「已知的限制」)、RP-13(`detection-codex-names.test.ts:334`、`detection-codex.test.ts:566`、`:844`)、RP-14(`test/main/windows-main.test.ts` 的啟動順序,拿掉 `main.ts` 那一段就會紅)、RP-16(子代理做過改壞自檢)、RP-20(`:1699`,log 沒有路徑、id、名稱、內容)、RP-22(真的監看器:同步後追加、晚建立的日期資料夾;符號連結由共用核心在 Claude Code 的測試涵蓋)、RP-25(註解與文件一起改)、RP-27(來源的顯示名稱沿用既有的) |

### 審查發現與處理(2026-12-31)

兩個審查子代理(A 正確性、B 接縫與安全)同時派出,只給規格、計畫與改動範圍,沒有給這份報告。兩邊都沒有「嚴重」或「高」。每一筆都先在程式裡對過才決定怎麼處理。沒有嚴重或高的修正,所以不需要請原審查者複查。

| 編號 | 嚴重度 | 發現 | 我對過的結果 | 處理 |
|---|---|---|---|---|
| A 中-1 | 中 | Codex 程序中途被關掉時留下沒有 output 的工具呼叫;之後 resume 寫 `task_started`,共用狀態機的 `turn.start` 不會關掉舊呼叫,整輪都顯示「要你批准(推測)」,到 `task_complete` 才恢復 | 成立:`src/main/detection/reducer.ts:317-324` 的 `turn.start` 不清 `openTools`,`codex/translate.ts` 的主對話不記還開著的呼叫。「被強制關掉時不寫 `turn_aborted`」是推論,沒有真實紀錄 | 不在這張單修,記進延後清單。原因:這是規格的對照表沒有想到的情況,修法會改對照表(新一輪開始時先替舊呼叫送 `tool.end`),而且前提要真實紀錄才能確認;照流程這種情況由使用者決定 |
| A 中-2、B 中-1 | 中 | app 啟動重播時,還停在等批准的子代理如果比根對話舊,它的事件先被讀到而丟掉,之後不補;「要你批准(推測)」不出現,要等它再寫一筆 | 成立:`codex/codex.ts` 的 `translate` 包裝把擋下的事件直接丟掉;規格寫「它的紀錄都是舊的,不影響現在的狀態」不對(停在沒有 output 的工具呼叫時,那一筆就是現在的狀態)。只在 app 啟動與 sessions 資料夾消失再回來時發生,即時讀取不受影響 | 不在這張單修,記進延後清單(要把擋下的呼叫暫存、根對話讀到後補送,動到重播的順序,不是小修)。`codex/codex.ts` 檔頭的說明已改掉那句話並列為已知限制;規格補了更正 |
| B 中-2、A 低-2 | 中 | 根對話逾時離場後,子代理的紀錄會把它帶回來,但沒有名稱(面板顯示一串 id),要等根對話自己再寫一筆 | 成立 | 已修:子代理的檔讀出事件後也替根對話送名稱(索引有名稱就用索引的)。新測試 `test/main/detection-codex.test.ts`「a session that left comes back by its subagent's record with its name」;三個既有測試的期待值多一筆名稱事件 |
| B 中-3 | 中 | 去識別化腳本對 `originator`、`source`、`thread_source`、`history_mode`、`type`、`role`、`status`、`reason` 只驗「長得像代碼」,第三方用戶端自訂的名稱會原樣寫進樣本 | 成立(我在 12/30 核對腳本時也注意到 `originator`) | 已修:只保留已知值清單 `CODEX_CODES`,其他丟掉或換成固定值;`fixtureProblems()` 同步改成驗清單。新測試「keeps no value that only looks like a code」;「a code is one of CODEX_CODES」取代原本驗形狀的測試 |
| A 低-1 | 低 | 同步之後才出現、內容是舊歷史的 rollout(例如解壓回來的)會被當成即時事件,面板短暫顯示「做完了」或「出錯了」 | 成立(共用讀檔核心的既有行為) | 不處理(低);記在這裡 |
| A 低-3 | 低 | `FIRST_LINE_MAX_BYTES` 的說明沒提 Codex;`CODEX_NAME_INDEX_MAX_BYTES` 的說明講得太肯定 | 成立 | 已修(只改註解,`src/shared/constants.ts`) |
| A 低-4 | 低 | 改壞兩處後測試照樣過:`codex/paths.ts` 的「剛好四段」、`codex/codex.ts` 的 `state.started &&` | 第一處成立;第二處在實際流程碰不到(第一行讀到就會翻出紀錄) | 第一處補了一個案例(`detection-codex-paths.test.ts`「what is in a folder named as a rollout」),並暫時改壞確認擋得住、再還原;第二處不處理 |
| A 低-5 | 低 | 任務 9 的文件還沒改 | 是,照計畫在接上 `main` 之後做 | 接上 `main` 之後做 |
| B 低-1 | 低 | 牆上時鐘往回調之後,改名可能把已離場的 session 重新建出來 | 成立(已知限制裡原本就有牆上時鐘這一條) | 不處理(低) |
| B 低-2 | 低 | 名稱索引短暫不存在時,名稱會閃回資料夾名稱 | 成立;Codex 用改名取代,正常不會有空窗 | 不處理(低) |
| B 低-3 | 低 | 腳本沒有擋「輸出資料夾就是 Codex 自己的資料夾」 | 成立 | 已修:輸出路徑有任一段叫 `.codex` 就拒絕;新測試兩個案例 |
| B 低-4 | 低 | 規格檔寫了本機的觀察紀錄(程序啟動時間、`~/.codex` 底下的檔名、有沒有登入),會進公開 repo;沒有帳號、金鑰、個人路徑 | 成立;掃描 0 筆 | 簽收時請使用者決定留著還是縮成一句(刪既有內容要先問) |
| B 低-5 | 低 | 沒有「真實監看器加符號連結」的自動測試 | 成立;審查者實測行為正確 | 不處理(低;Windows 建符號連結要權限,CI 上不穩) |

兩位審查者另外各自列了「沒查到的」:Codex 的真實行為沒有紀錄可對、沒有在 Windows 上實跑、已在跟的檔每次讀到檔尾沒有上限(共用核心的既有行為)。這些跟「已知的限制」與延後清單一致。

修正都在看得到的行為之外,或只影響很少見的情況;使用者 12/30 已決定不看成品,所以沒有回到「看成品」。

### 全套檢查

#### 接上 `main` 之前(2026-12-31,macOS,分支在 `1f7e397` 加上未提交的改動)

| 指令 | 結果 |
|---|---|
| `npx vitest run --reporter=dot` | 結束碼 0;145 個檔通過、1 個略過;7197 個測試通過、2 個略過(審查前是 7192,多的 5 個是審查後補的) |
| `npm run typecheck` | 結束碼 0 |
| `npm run lint` | 結束碼 0 |
| `npm run depcruise` | 結束碼 0;407 個模組、2319 條相依,沒有違規 |
| 敏感內容掃描(用 repo 的 `scripts/scan-sensitive.mjs` 的規則掃全部改動與新檔) | 24 個檔、14,968 行,0 筆 |

`npm run codemap` 還沒跑:`CODEMAP.md` 在 `main` 上也改過,接上之後才重新產生。本機 e2e 沒有跑(使用者 2026-12-30 的決定)。這些檢查都只在 macOS 跑過。

#### 接上 `main` 之後(2026-12-31,macOS,分支在 `e2df75a` 加上未提交的改動)

使用者 2026-12-31 跑了 `git merge --ff-only main`(`1f7e397..e2df75a`,127 個檔)。之後把 `src/shared/constants.ts` 的三個常數與兩處註解加回去(跟存下來的版本逐行比對相同)、`npm ci`(結束碼 0)、做完任務 9 的文件,再照 CI(`.github/workflows/ci.yml` 的 check 工作)的順序跑:

| 指令 | 結果 |
|---|---|
| `npm run typecheck` | 結束碼 0 |
| `npm run lint` | 結束碼 0(451 個檔的排版都對) |
| `npm run codemap:check` | 結束碼 0;`CODEMAP.md is up to date (241 files)` |
| `npm run notices:check` | 結束碼 0;`THIRD-PARTY-NOTICES.txt is up to date (30 packages)`(這張單沒有加套件) |
| `npm test`(vitest) | 結束碼 0;163 個檔通過、1 個略過;7422 個測試通過、2 個略過 |
| `npm run depcruise` | 結束碼 0;461 個模組、2622 條相依,沒有違規 |
| 敏感內容掃描(同上的規則,掃全部改動與新檔) | 29 個檔、16,625 行,0 筆(簽收與摘要寫完之後再掃一次的數字) |

沒有跑的:本機 e2e(`npm run e2e`)、開 app 看成品(使用者 2026-12-30 的決定);任何 Windows 上的執行(只有 push 之後的 CI)。

## 簽收(Phase 6,2026-12-31)

重新讀過規格與這份報告之後逐條填。「通過」都有實際執行的輸出(見「全套檢查」與「測試計畫的結果」)。

| 規格編號 | 需求 | 證據 | 結果 |
|---|---|---|---|
| R1 | 讀 rollout,session 出現在面板;五種狀態由紀錄判斷 | T2~T9、T12~T18、T21 通過(合成樣本與測試裡寫的紀錄);實機開 Codex 看面板(T24)沒有做 | **沒有實際看過** |
| R2 | 顯示名稱優先取名稱索引;沒有就用資料夾名稱;索引變了名稱跟著變 | T10、T11、T12~T18 通過;實機 `/rename`(T25)沒有做 | **沒有實際看過** |
| R3 | 批准、提問由推測產生並標「推測」;`request_user_input` 推測成「要你決定」;`wait_agent`、`sleep` 不推測 | T1(`test/shared/sources.test.ts` 38 條)與 `detection-codex.test.ts:466`、`:477`、`:488` 通過;實機等批准(T26)沒有做 | 通過(規格寫的驗收方式是測試);畫面上的「推測」標記沒有實際看過 |
| R4 | 「出錯了」只在紀錄有寫時顯示 | `detection-codex-translate.test.ts:745`、`:788`、`detection-codex.test.ts:501` 通過 | 通過 |
| R5 | 完全唯讀 | `detection-codex-fixtures.test.ts:1950`、`:2038`(真的監看器跑在樣本的複本上,比對前後雜湊與開過的檔)、`detection-codex.test.ts:1587`、`detection-codex-session-index.test.ts:690` 通過;`codex/` 底下沒有寫入類的呼叫 | 通過。沒有對真實的 `~/.codex/` 量過前後雜湊(本機沒有 `sessions/`) |
| R6 | `test/fixtures/codex/` 是去識別化的真實紀錄,快照測試通過 | 快照測試通過(T20、T21);樣本是照 0.180.0 原始碼手寫的合成紀錄,不是真實紀錄 | **無法驗證(未達成)**:缺真實的 Codex 紀錄。使用者已決定:記為未達成,Story 2.5 停在 `review` |
| R7 | 壞行跳過並計數;連續 20 行讀不懂標 `degraded`;資料夾不存在標 `missing`,之後出現會接上 | `detection-codex.test.ts:1163`、`:1196`、`:1208`、`:1244` 通過 | 通過 |
| R8 | 子代理不另外出現一個 session,算在根對話上 | `detection-codex-translate.test.ts:1169`、`detection-codex.test.ts:820` 的「subagents」那一組通過 | 通過。已知限制:啟動重播時較舊的子代理會被略過(延後清單) |
| R9 | 既有三個來源的行為不變 | 接上 `main` 之後 `npm test` 163 個檔全部通過;既有測試只改了跟 Codex 有關的兩處期待值(`test/shared/sources.test.ts`、`test/main/windows-main.test.ts`) | 通過 |

「這次不做」核對:沒有讀 SQLite、`.jsonl.zst`、`archived_sessions/`;沒有 `CODEX_HOME`;沒有結束訊號;沒有裝 hook、沒有改 Codex 的設定;沒有改其他來源的偵測,共用核心(`src/main/detection/adapters/jsonl/`)、判斷器(`reducer.ts`、`inference.ts`)、共用事件格式(`src/shared/detection-events.ts`)都不在這張單的改動裡(`git status` 核對)。

「不能被改到的」核對:其他三個來源的轉接器與測試沒有改動;判斷器的條件表與優先序、共用事件的格式沒有改動。

延後清單帶進來的項目:

- 原第 58 項(Story 2.5 本體):部分處理,檔尾加了一項說明,另外兩項寫還要做什麼(用真實紀錄核對與換樣本;補跑本機 e2e 與看成品)。
- 「對話被刪時立刻離場,是否比照到 Codex」:規格已決定不納入(沒有結束訊號可用),原項目不動。
- 「NFR1 的量測加上 Codex」(`main` 上後來加的項目):這張單沒有做,原項目仍然有效。

關卡 6:

- 每條需求都有結果和證據:是。
- 沒有「不通過」:是。
- 「無法驗證」與「沒有實際看過」:都是使用者事先的決定(2026-12-30 不跑本機 e2e、不試跑;2026-12-31 轉達:沒有真實樣本,驗收條件第 3 條記為未達成,做完停在 `review`)。交付訊息裡再列一次,由使用者執行 commit 表示放行。
- 另外請使用者確認:「跟計畫不一樣的地方」9 處;規格檔裡的本機觀察紀錄要不要縮短(審查 B 低-4)。

## 完成摘要(Phase 7,2026-12-31)

**做了什麼:** Codex CLI 轉接器。讀 `~/.codex/sessions/` 底下的 rollout 判斷狀態,讀 `~/.codex/session_index.jsonl` 取名稱(每 2 秒看一次有沒有變),子代理的紀錄算在根對話上;只讀不寫。接進主程式的轉接器清單,排在 Claude Code 之後。另外有一支去識別化腳本,之後拿到真實紀錄時用來換樣本。

**改了哪些檔案:**

- 新增:`src/main/detection/adapters/codex/` 五個檔(`paths.ts`、`translate.ts`、`session-index.ts`、`names.ts`、`codex.ts`);`scripts/deidentify-codex.mjs`;`test/fixtures/codex/` 三個檔;`test/main/detection-codex*.test.ts` 六個檔;`workflow-records/2026-12-24-codex-adapter/` 三個檔。
- 修改:`src/main/main.ts`(接線與註解)、`src/shared/sources.ts`(codex 的能力)、`src/shared/constants.ts`(三個常數與兩處註解)、`src/main/detection/detection.ts`(註解)、`test/main/windows-main.test.ts`、`test/shared/sources.test.ts`;文件 `ARCHITECTURE-SPINE.md`(codex 那一列)、`CODEMAP.md`(重新產生)、`deferred-work.md`(檔尾加 10 項)、`review-patterns.md`(檔尾加一行)、`sprint-status.yaml`(只改 2.5 那一行,改成 `review`)。
- 沒有加套件。

**測試結果:** 接上 `main` 之後,macOS 上 `typecheck`、`lint`、`codemap:check`、`notices:check`、`npm test`(163 個檔、7422 個測試通過,2 個略過)、`depcruise` 都是結束碼 0;敏感內容掃描 29 個檔 0 筆。其中 Codex 自己的測試六個檔共 409 條。

**沒看過或沒驗證的:**

- 本機 e2e 沒有跑;沒有實際開 app 看過(T23~T26 沒有執行)。
- 沒有真實的 Codex 紀錄:格式全部依 0.180.0 的公開原始碼,樣本是合成的;驗收條件第 3 條未達成。
- 沒有在 Windows 上跑過任何測試;要等 push 之後的 CI。
- 沒有對真實的 `~/.codex/` 量過前後雜湊。

**剩下的風險:**

- Codex 實際寫的紀錄跟原始碼讀到的有出入時,可能少顯示一種狀態或名稱不對;讀法是寬鬆的(不認得的行只算活動),不會讓轉接器或其他來源壞掉。
- 兩個已知會顯示錯狀態的少見情況沒有修(延後清單):啟動重播時較舊的子代理停在等批准不會顯示;程序中途被關掉再 resume 時整輪誤顯示「要你批准(推測)」。
- 沒裝或沒用 Codex 的機器,健康列多一列「Codex CLI:找不到」,每 2 秒多一次查檔。

**狀態:** 已交付,見下面的「CI」。Story 2.5 停在 `review`,要等用真實紀錄核對過才能標 done。

## CI(2026-12-31)

使用者 2026-12-31 執行 commit(`32ed607`,29 個檔)、把分支快轉合回 `main`、push。核對:`main`、`origin/main` 與這個分支都在 `32ed607`,commit 內含這張單的 29 個檔。

`main` 的 CI(run 52936981283,commit `32ed607`)全綠:

| 工作 | 結果 | 時間(UTC) |
|---|---|---|
| check (windows-latest) | success | 09:08:51 ~ 09:10:40 |
| e2e (windows-latest) | success | 09:08:51 ~ 09:13:03 |

這是這張單的程式第一次在 Windows 上跑(vitest 與 e2e)。本機(macOS)的 e2e 仍然沒有跑、成品仍然沒有實際看過,延後清單檔尾有記之後要補什麼。

