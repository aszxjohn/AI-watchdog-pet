# 量測 NFR1「2 秒內反映」:實作計畫 v1

依據:`spec-v1.md`(已確認),方案 1,Q7、Q8、Q9 都是 A。沒有新套件、沒有新 IPC 通道、不動 `src/`、不動存檔格式與角色包 API。只新增測試用的檔案。

## 跟規格「要新增的檔案」不同的地方

規格列了 `test/e2e/nfr1-recorder.ts`。計畫改成 `test/helpers/nfr1-latency.ts`,並把 Playwright 的黏合程式放進 spec 檔。

原因:e2e 我不能自己跑。在視窗裡執行的記錄器,以及比對、統計的邏輯,如果放在 `test/helpers/`、不匯入 Playwright,vitest 就能用假的 `document`、`MutationObserver`、`awp` 直接測到同一個函式。這樣使用者第一次跑 e2e 之前,只剩「真的 Electron 與真的時間」沒被我驗過。新增的程式檔仍是 4 個。

已用 `grep -rnE` 在 `src test scripts prototypes` 確認下面的新名稱都沒有撞名(0 筆)。

## 任務

### 任務 1:比對、統計與頁面內記錄器(R2、R3)

新檔 `test/helpers/nfr1-latency.ts`。純邏輯:不碰檔案、不匯入 Playwright 與 Electron。

```ts
/** NFR1:確定的狀態改變,要在這麼久之內反映到畫面(epics.md:50)。 */
export const NFR1_BUDGET_MS = 2_000;

/** 視窗收到的 StageView 裡的一個 session。 */
export interface ViewSession {
  readonly sessionKey: string;
  readonly state: string;
  readonly confidence: string;
  readonly displayName: string | null;
}
/** 面板表格的一列,照 DOM 讀到的。 */
export interface PanelRow {
  readonly source: string; // 第 2 格的文字,例如 Claude Code
  readonly name: string; // 第 3 格的第一段文字
  readonly state: string; // tr 的 data-state
}
/** 記錄器依序記下的東西;at 是視窗裡的 Date.now()。 */
export type RecorderEntry =
  | { readonly kind: 'view'; readonly at: number; readonly rev: number;
      readonly sessions: readonly ViewSession[] }
  | { readonly kind: 'rows'; readonly at: number;
      readonly rows: readonly PanelRow[] };

/** 表格裡的哪一列:同來源、同名稱的第 nth 列(從 0 算)。 */
export interface RowIdentity {
  readonly source: string;
  readonly name: string;
  readonly nth: number;
}

/** 在視窗裡執行(交給 page.evaluate);只用 globalThis,不引用模組裡的東西。 */
export function recordInPage(withRows: boolean): void;

/** state 給 null 代表「這個 session 不在了」。 */
export function sessionShown(entry: RecorderEntry, sessionKey: string, state: string | null): boolean;
export function rowShown(entry: RecorderEntry, row: RowIdentity, state: string | null): boolean;
/** 第一筆符合的 at;沒有就 null。 */
export function firstAt(entries: readonly RecorderEntry[], shows: (entry: RecorderEntry) => boolean): number | null;

export type MeasuredSource =
  | 'claude-code-transcript' | 'claude-code-status-file' | 'gemini' | 'cursor';
export type SampleKind =
  | 'single' | 'burst' | 'new-session' | 'new-project' | 'status' | 'process-end';
export interface Sample {
  readonly kind: SampleKind;
  readonly step: string; // 寫了什麼,例如 tool-start、status waiting、kill
  readonly expected: string; // 等哪個狀態;離場寫 gone
  readonly writtenAt: number; // 寫入前一刻,epoch ms
  readonly panelsViewAt: number; // 面板視窗收到含新狀態的 StageView
  readonly overlayViewAt: number; // 桌面角色視窗收到
  readonly panelRowAt: number; // 面板表格那一列改了
}
export interface Spread { readonly count: number; readonly min: number;
  readonly median: number; readonly max: number }
export interface Latencies { readonly panelsView: Spread;
  readonly overlayView: Spread; readonly panelRow: Spread }
export interface SourceResult {
  readonly samples: readonly Sample[];
  readonly all: Latencies;
  readonly byKind: Partial<Record<SampleKind, Latencies>>;
  /** 三種延遲的最大值都不超過 NFR1_BUDGET_MS。只記錄,不拿來判定測試成敗。 */
  readonly withinBudget: boolean;
}
export function spreadOf(values: readonly number[]): Spread | null; // 空的回 null
export function resultOf(samples: readonly Sample[]): SourceResult; // 至少 1 筆,否則丟錯
export function resultLines(source: MeasuredSource, result: SourceResult): string[]; // 每行以 [nfr1] 開頭
```

行為:

- `recordInPage`:在 `globalThis.awpNfr1` 放 `{ entries: [] }`。已經有就什麼都不做(重複安裝只有一份)。
  - 用 `awp.stageView.subscribe` 訂閱:每次被叫就記一筆 `view`,只取每個 session 的 `sessionKey`、`state`、`confidence`、`displayName`。
  - `withRows` 為真時,用 `MutationObserver` 看 `document.documentElement`(`subtree`、`childList`、`characterData`、`attributes` 且只看 `data-state`)。每次回呼讀 `table.session-table tbody tr` 的所有列;跟上一筆不同才記一筆 `rows`。安裝當下先讀一次。
  - 依據:面板表格每列有 `data-state`(`src/panels/App.tsx:638`),第 2 格是來源名、第 3 格先放名稱(同檔 `:653-655`);兩個視窗都用 `awp.stageView`(`src/shared/preload-api.ts:156`、`:161`,`PRELOAD_API_KEY = 'awp'`);同一頁可以多個訂閱者共用一個訂閱(`src/preload/stage-view.ts:154-172`)。
- `sessionShown`:`kind` 是 `view`,而且該 session 的 `state` 相同、`confidence` 是 `exact`。`state` 為 null 時:清單裡沒有這個 `sessionKey`。
- `rowShown`:`kind` 是 `rows`,同來源同名稱的列裡第 `nth` 列的 `state` 相同。`state` 為 null 時:沒有第 `nth` 列。
- `spreadOf`:中位數在偶數筆時取中間兩筆的平均。
- 延遲一律是「那個時間點 − `writtenAt`」,單位毫秒。

為什麼用「來源+名稱+第幾列」認列:表格的 DOM 沒有 session key。列的順序是「先依來源,同來源照第一次看到的順序」(`src/panels/session-rows.ts:261-297`),新 session 排在同來源最後,所以同名稱的第 nth 列是穩定的。

驗證:`npx vitest run test/main/nfr1-latency.test.ts`,任務 3 的「比對與統計」「頁面內記錄器」兩組通過。

### 任務 2:寫假紀錄的函式(R1、R2、R8)

新檔 `test/helpers/synthetic-sessions.ts`。只用 `node:fs`、`node:path`、`node:crypto`,vitest 與 Playwright 都能匯入。

為什麼不沿用 `test/e2e/helpers.ts` 的 `writeClaudeSession`、`appendClaudeRecord`:那個檔匯入 Playwright,vitest 不能用;它沒有「工具開始、工具結束」這兩種紀錄,也沒有 Gemini 與 Cursor;而且這次不能改它(R8)。

```ts
export type SyntheticSource = 'claude-code' | 'gemini' | 'cursor';
/** 一步寫一筆紀錄;之後的狀態見 STEP_STATES。 */
export type SyntheticStep = 'prompt' | 'tool-start' | 'tool-end' | 'turn-end';
export const STEP_STATES: Readonly<Record<SyntheticStep, 'thinking' | 'working' | 'done'>>;
// prompt → thinking、tool-start → working、tool-end → thinking、turn-end → done

export interface WriteOptions {
  /** 紀錄的時間,epoch ms(預設 Date.now())。有給的時候,檔案的修改時間也設成它(假時鐘的測試用)。 */
  readonly at?: number;
}
export interface SyntheticLog {
  readonly source: SyntheticSource;
  readonly sessionKey: string; // 例如 gemini:<uuid>
  readonly name: string; // 面板顯示的名稱,等於 project
  readonly file: string;
  append(step: SyntheticStep, options?: WriteOptions): void;
}
/** 四個紀錄資料夾(app 啟動前要先存在,否則 30 秒後才會再找)。 */
export function makeRecordRoots(home: string): {
  readonly claudeProjects: string; readonly claudeSessions: string;
  readonly geminiTmp: string; readonly cursorProjects: string;
};
/** 建一個新 session 的紀錄檔,內含一筆使用者提示(狀態:思考中)。 */
export function createSyntheticLog(home: string, source: SyntheticSource,
  project: string, options?: WriteOptions): SyntheticLog;
/** 寫 <home>/.claude/sessions/<pid>.json。 */
export function writeStatusFile(home: string, sessionKey: string, pid: number,
  status: { readonly status: 'busy' | 'idle' | 'waiting'; readonly waitingFor?: string },
  options?: WriteOptions): void;
```

路徑與名稱(`project` 只能用英數與 `-`):

| 來源 | 檔案 | 面板顯示的名稱從哪來 |
|---|---|---|
| Claude Code | `<home>/.claude/projects/-<project>/<uuid>.jsonl` | 紀錄的 `cwd` 設成 `<home>/<project>`,取最後一段(`jsonl/records.ts:70-76`) |
| Gemini CLI | `<home>/.gemini/tmp/<project>/chats/session-<時間>-<8 碼>.jsonl` | 專案資料夾名(`gemini/translate.ts` 的 `startChat`) |
| Cursor | `<home>/.cursor/projects/<project>/agent-transcripts/<uuid>/<uuid>.jsonl` | 專案資料夾名;推不回真實資料夾時就用它(`cursor/project-name.ts` 檔頭) |

每一步寫的紀錄(格式照三個 `translate.ts` 與 `test/fixtures/` 的樣本):

| 步驟 | Claude Code | Gemini CLI | Cursor |
|---|---|---|---|
| 建檔 | 一筆 `prompt` | 檔頭一行(`sessionId`、`kind: 'main'`)加一筆 `prompt`,同一次寫入 | 一筆 `prompt` |
| `prompt` | `type: 'user'`,`message.content` 是字串 | `type: 'user'`,`content: [{ text }]` | `role: 'user'`,`message.content: [{ type: 'text', text }]` |
| `tool-start` | `type: 'assistant'`,`content: [{ type: 'tool_use', id, name: 'Bash' }]`,`stop_reason: 'tool_use'` | `type: 'gemini'`,新的 `id`,`content: ''`,沒有 `toolCalls`(佔位的工具) | `role: 'assistant'`,內容含一個 `{ type: 'tool_use', name: 'Shell', input: {} }` |
| `tool-end` | `type: 'user'`,`content: [{ type: 'tool_result', tool_use_id: id }]` | 同一個 `id` 再寫一次,帶 `toolCalls: [{ id, name, status: 'success', timestamp }]` | `role: 'assistant'`,只有文字 |
| `turn-end` | `type: 'assistant'`,`stop_reason: 'end_turn'` | `type: 'info'`,`content: 'Request cancelled.'` | `type: 'turn_ended'`,`status: 'success'` |

Gemini 的一輪結束平常是 10 秒後推測的,不算「確定」。唯一由紀錄明講的結束是使用者取消(`REQUEST_CANCELLED`,`gemini/translate.ts:95`),所以用它。

`append` 一次 `appendFileSync` 寫完整一行。Claude Code 與 Gemini 的紀錄帶 `timestamp`;Cursor 的紀錄沒有時間,事件的時間是檔案修改時間(`jsonl/reader.ts:196`),所以 `at` 有給時用 `utimesSync` 設定(既有做法:`test/main/detection-cursor.test.ts:141-146`)。

驗證:`npx vitest run test/main/nfr1-latency.test.ts`。任務 3 的假時鐘測試把這些紀錄交給真的轉接器讀,每一步都要得到 `STEP_STATES` 的狀態;格式寫錯測試會紅。

### 任務 3:假時鐘測試,證明 main 內部的上限(R4、R5)

新檔 `test/main/nfr1-latency.test.ts`。接線照 `test/main/pool-assign.test.ts:1642-1689` 的 `wireStage`(跟 `main.ts` 同順序),差別是轉接器用真的:

- 暫存資料夾當 HOME,`makeRecordRoots` 建好四個資料夾。
- `createClaudeCodeAdapter({ root, statusRoot, watch, isAlive, statusFs })`、`createGeminiAdapter({ root, watch })`、`createCursorAdapter({ root, watch, stat, platform: 'darwin' })`。`watch` 各用一個 `fakeWatcher()`(`test/helpers/jsonl-adapter.ts:61`);`isAlive` 查一個測試自己管的 pid 集合;`stat` 一律丟 `ENOENT`。
- `createDetection({ settings: fakeSettings(), monotonic, wall, setTimer, clearTimer, adapters })`,時鐘用 `fakeClock()`。
- `loadPool`(暫存檔)、空的角色包清單、`createAssigner`、`detection.onSynced(assigner.sync)`、`createStageView`、`assigner.watchPool()`。
- 兩個假視窗:`createFakeWebContents(1, 'app://panels/index.html', false)`、`createFakeWebContents(2, 'app://overlay/index.html', false)`,都 `hub.subscribe`。
- `vi.mock('electron', …)` 與 `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })`,跟 `pool-assign.test.ts:61`、`:255` 一樣(池子存檔的延後寫入用的是全域計時器)。

「視窗收到的狀態」的讀法:該視窗 `sent` 裡最後一筆帶 `sections.sessions` 的 delta。

測試組:

1. **每一步都在同一個呼叫內送到兩個視窗**(三個來源各一):`ready()` 後,依序 `tool-start`、`tool-end`、`turn-end`、`prompt`。每步:寫紀錄 → 呼叫 `watcher.on().changed(file)` → 不前進時鐘,立刻斷言兩個視窗的狀態等於 `STEP_STATES[step]`、`confidence` 是 `exact`。步與步之間 `clock.advance(1_000)`(在寫入之前)。
2. **新的 session**(三個來源各一):`ready()` 之後才 `createSyntheticLog`,呼叫 `added(file)`,同一個呼叫內兩個視窗都有它、狀態 `thinking`。
3. **通知漏掉,補讀補上**(三個來源各一):寫 `tool-start` 並通知(顯示 `working`)→ 再寫 `turn-end` 但不通知 → `advance(TRAILING_READ_MS - 1)` 仍是 `working` → `advance(1)` 變 `done`。
4. **狀態檔**:session 有活著的 pid 與 `busy` 的狀態檔。剛讀完就寫 `waiting`(`waitingFor: 'input needed'`)→ `advance(STATUS_FILE_POLL_MS - 1)` 仍是 `thinking` → `advance(1)` 變 `decision`、`exact`。再寫 `busy`,一輪後回 `thinking`。
5. **行程結束**:從 pid 集合拿掉 → `advance(STATUS_FILE_POLL_MS - 1)` 還在 → `advance(1)` 兩個視窗都沒有它。
6. **狀態檔剛好讀到壞內容**:`statusFs` 讓接下來兩次 `readFileSync` 回傳 `{`(同一輪的重讀也壞)。寫 `waiting` 後:`advance(2 * STATUS_FILE_POLL_MS - 1)` 還沒 → `advance(1)` 才變 `decision`。
7. **上限對 2 秒**:`TRAILING_READ_MS < NFR1_BUDGET_MS`、`STATUS_FILE_POLL_MS < NFR1_BUDGET_MS`、`2 * STATUS_FILE_POLL_MS <= NFR1_BUDGET_MS`。有人把輪詢改成 3 秒,這裡會紅。
8. **比對與統計**(任務 1 的純函式)。
9. **頁面內記錄器**:用 `vi.stubGlobal` 放假的 `awp`、`document`、`MutationObserver`,直接呼叫 `recordInPage`。

第 6 組是這次讀程式查到的(見「已知限制與發現」第 1 點)。它是既有、有寫在檔頭的行為(`claude-code/status-files.ts:16-20`、`:199-221`),這裡只把它在整條路上的上限釘住,不改它。

驗證:`npx vitest run test/main/nfr1-latency.test.ts` 全過;`npm run typecheck` 通過。

### 任務 4:e2e 實測(R1、R2、R3、R7)

新檔 `test/e2e/nfr1-latency.spec.ts`。從 `./helpers` 只匯入 `makeDirs`、`removeDirs`、`launchStage`、`closeStage`、`windowAt`、`LAUNCH_TIMEOUT_MS`、`WINDOW_TIMEOUT_MS`,不改它。範本是 `test/e2e/status-file.spec.ts`。

常數:

```ts
const SHOWN_TIMEOUT_MS = 20_000; // 狀態這麼久沒出現才算失敗(Q8=A;跟 status-file.spec.ts 相同)
const STARTUP_TIMEOUT_MS = 30_000; // 啟動後三個來源都出現
const SETTLE_MS = 300; // 每筆單獨寫入之前先停這麼久
const BURST_GAP_MS = 20; // 連續兩筆的間隔
const CYCLES = 5; const BURSTS = 5; const NEW_SESSIONS = 3;
const STATUS_SAMPLES = 10; const PROCESS_ENDS = 3;
```

`SETTLE_MS` 為什麼是 300:監看套件同一個檔 50 毫秒內只報一次,我們的補讀在 100 毫秒後;停 300 毫秒,下一筆走的就是單純的「通知 → 讀檔」。

`beforeAll`(每個 worker 一次):

1. `makeDirs()`(不裝角色包:Q7=A 不量角色包)、`makeRecordRoots(home)`。
2. 開 4 個站位行程(`node -e "setInterval(() => {}, 1000)"`,跟 `status-file.spec.ts:66` 相同)。
3. 建 session:Claude Code `nfr1-claude`(配第 1 個 pid,狀態檔 `busy`)、`nfr1-end-1`～`nfr1-end-3`(各配一個 pid,`busy`)、Gemini `nfr1-gemini`、Cursor `nfr1-cursor`。
4. `launchStage` → 等桌面角色視窗 → `app.emit('activate')` 開面板 → 等面板視窗。
5. 在兩個視窗 `page.evaluate(recordInPage, …)`(面板 `true`、桌面角色 `false`)。
6. 等到面板的 StageView 有這 6 個 session、都是 `thinking`,名稱等於各自的 `project`(最多 `STARTUP_TIMEOUT_MS`)。

量一筆的流程 `measure(…)`:

1. 讀兩個視窗目前的紀錄筆數當起點。若面板最後一筆 `view` 已經是要等的狀態,丟錯(量測前提不成立,不是時間問題)。
2. `writtenAt = Date.now()`,緊接著同步寫入。
3. 每 20 毫秒讀一次起點之後的紀錄,直到三個時間點都有:面板 `view`、面板 `rows`、桌面角色 `view`。超過 `SHOWN_TIMEOUT_MS` 就失敗,訊息附上面板最後看到的狀態。
4. 時間都是視窗裡記的,輪詢間隔不影響數字。

測試(不設 `serial`:一個來源失敗,其他來源仍會在新的 worker 量):

| 測試 | 內容 | 筆數 |
|---|---|---|
| Claude Code 的 transcript、Gemini CLI、Cursor(各一個測試) | 5 圈 × 4 步(`tool-start`、`tool-end`、`turn-end`、`prompt`),每步前停 `SETTLE_MS` | single 20 |
| 同上 | 5 次連續寫入:`tool-start`,隔 `BURST_GAP_MS` 寫 `turn-end`,從第二筆起算到 `done`;之後補一筆 `prompt` | burst 5、single 5 |
| 同上 | 同一個專案再開 3 個新 session;另開 1 個新專案(`nfr1-<來源>-new`) | new-session 3、new-project 1 |
| Claude Code 的狀態檔 | `nfr1-claude` 交替寫 `waiting`(雙數次帶 `input needed` → `decision`,單數次不帶 → `approval`)與 `busy`(→ `thinking`)。第 i 筆在上一筆出現後停 `50 + 100 × i` 毫秒再寫,讓寫入時間平均落在每秒輪詢的不同位置 | status 10 |
| 同上 | 依序結束 `nfr1-end-1`～`-3` 的行程(各在上一筆出現後停 150、450、750 毫秒),等 session 離開 | process-end 3 |
| 結果檔 | 讀 `latency.json`:四個來源都在,筆數大於 0,每筆的四個時間都是數字 | — |

每個來源的測試結束時:`resultOf` → 併進 `<outputDir>/nfr1-latency/latency.json`(讀舊檔、換掉該來源、寫回)→ `console.log` 印出 `resultLines`。`outputDir` 是 `test-results/`(已在 `.gitignore:149`;CI 的 e2e 工作一律上傳,`.github/workflows/ci.yml` 最後一步)。

結果檔格式:

```json
{ "schema": 1, "budgetMs": 2000, "platform": "darwin", "arch": "arm64",
  "ci": false, "measuredAt": "<ISO 時間>",
  "sources": { "claude-code-transcript": { "samples": [], "all": {}, "byKind": {}, "withinBudget": true },
               "claude-code-status-file": {}, "gemini": {}, "cursor": {} } }
```

不含路徑、帳號與 session id。

失敗條件只有三種:啟動後 session 沒出現;某一筆的狀態 `SHOWN_TIMEOUT_MS` 內沒出現;量測前提不成立。**不對延遲的數值下斷言**(Q8=A)。

`afterAll`:結束站位行程、`closeStage`、把 run log 複製到 `<outputDir>/nfr1-latency/run-log`、`removeDirs`。

預估時間:三個 transcript 來源各約 12 秒,狀態檔約 13 秒,加啟動與收尾,共約 1 分鐘。

驗證(我能跑的):`npm run typecheck`、`npm run lint`、`npm run depcruise`。
驗證(使用者跑):見測試計畫 T12。

### 任務 5:檢查、產生 CODEMAP(R6、R7、R8)

- `npm run codemap`(`test/helpers/` 的兩個新檔會進 `CODEMAP.md`)。
- `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run`。
- `git status --short` 與 `git diff --name-only`:沒有 `src/`、沒有 `test/e2e/helpers.ts`。

驗證:五條指令都通過;vitest 通過數是 6788 加上這次新增的數量,略過仍是 2。

### 任務 6:量測報告(R5)

`workflow-records/2026-12-24-nfr1-latency/report-v1.md`:

- 測試計畫每一條的結果(沒跑過的寫「待執行」)。
- 結論表:四個來源各一列,有筆數、最小、中位數、最大(面板表格那一列)、是否符合 2 秒;另附兩個視窗收到 StageView 的數字,以及各情況(單獨、連續、新 session、新專案、狀態檔、行程結束)的分項。
- 平台分兩欄:Mac(使用者本機)、Windows(CI)。Windows 一欄先寫「待 CI」;CI 全綠後,跟標 done 同一個 commit 補上(Q9=A)。數字來源:e2e 工作 log 裡 `[nfr1]` 開頭的行,或上傳的 `test-results/nfr1-latency/latency.json`。
- 已知限制分開寫(見下一節)。
- 量到不符合時:只寫數字與原因,不修。

驗證:報告的結論表有四列、每列四個數字都不是空的。

### 任務 7:交付(完成定義)

- 共用筆記 `b10-nfr1-measure.md` 更新:新檔清單、vitest 與 e2e 的新基準數。
- 有要留給之後的項目,加在 `_bmad-output/implementation-artifacts/deferred-work.md` 檔尾(只加不改)。
- `sprint-status.yaml` 的 `epic-2-retro-b10-nfr1`:CI 全綠後才改成 done,只改這一行(由主對話安排)。
- 交出指令:把 `main` 合進這個分支 → 重跑任務 5 的檢查 → commit → `merge --ff-only` → push。

驗證:main 的 CI(Windows 的 check 與 e2e)全綠。

## 對照表

| 規格編號 | 對應任務 |
|---|---|
| R1 可以重複執行 | 2、4 |
| R2 四個來源都有數字 | 1、2、4、6 |
| R3 每筆三個時間 | 1、4 |
| R4 假時鐘證明上限 | 3 |
| R5 報告寫出結論 | 3(第 6 組)、6 |
| R6 不改產品行為 | 5 |
| R7 本機與 CI 通過,不因時間偶發失敗 | 4(不對數值下斷言)、5、7 |
| R8 不改 `test/e2e/helpers.ts` | 2、4、5 |

| 影響檔案清單「要新增」的檔案 | 任務 |
|---|---|
| `test/helpers/synthetic-sessions.ts` | 2 |
| `test/main/nfr1-latency.test.ts` | 3 |
| `test/e2e/nfr1-recorder.ts` → 改成 `test/helpers/nfr1-latency.ts` | 1 |
| `test/e2e/nfr1-latency.spec.ts` | 4 |
| `workflow-records/2026-12-24-nfr1-latency/` | 6 |
| `CODEMAP.md` | 5 |

| 同時發生的情況(規格) | 處理 |
|---|---|
| 連續兩筆寫入 | 任務 3 第 3 組(補讀剛好 100 毫秒);任務 4 的 burst |
| 新的紀錄檔剛建立 | 任務 3 第 2 組;任務 4 的 new-session、new-project |
| 狀態檔寫到一半被讀到 | 任務 3 第 6 組釘住上限。e2e 不刻意製造(要抓準微秒級的時機,做不穩),報告用程式依據說明 |

## 已知限制與發現

1. **狀態檔讀到壞內容時,最壞是 2 秒整。** 讀取端遇到看不懂的檔會立刻重讀一次;還是不懂,這一輪就沿用上一次的內容,下一輪(1 秒後)才看到變化。所以這條路的上限是 2 × 1 秒 = 2 秒,再加處理時間,會略超過 NFR1。發生條件是同一輪內連兩次讀到寫到一半的檔,窗口是微秒級,實務上很少。這次只記錄並釘住上限,不修;要不要處理,報告會列成後續項目給你決定。
2. **紀錄資料夾在桌寵啟動時不存在**(第一次安裝那個 AI 工具):30 秒後才會再找(`RECORDS_FOLDER_RECHECK_MS`)。監看出錯後重建也是 30 秒。這兩種不是「狀態改變」的一般路徑,這次不量,報告會寫明。
3. 量到的「面板改變」是 DOM 改了的時間。真正畫到螢幕再晚不到一格畫面(60Hz 約 17 毫秒)。
4. 量不到 AI 工具自己多晚才寫紀錄(Cursor 一步做完才寫、Gemini 的工具呼叫整批寫),規格已列在「這次不做」。
5. 「行程結束」的起點是送出結束訊號的那一刻,包含作業系統回收行程的時間。
6. e2e 不裝角色包,桌面角色視窗只量「收到新的 StageView」(Q7=A)。

## 風險

- e2e 我不能自己跑。記錄器、比對、統計、假紀錄的格式都先用 vitest 測過,剩下真的 Electron 這一段要等你跑;第一次可能要來回修一兩次。
- Windows 的監看比 Mac 慢。測試不對數值下斷言,只有 20 秒內沒出現才失敗(既有 e2e 用同一個門檻,在 CI 是穩的)。
- e2e 工作多約 1 分鐘(目前 20 分鐘上限內)。

## 測試計畫

| 編號 | 規格編號 | 種類 | 情況 | 步驟或指令 | 預期結果 |
|---|---|---|---|---|---|
| T1 | R4 | 自動 | 三個來源,每一步(工具開始、工具結束、一輪結束、送出提示) | `npx vitest run test/main/nfr1-latency.test.ts` | 監看通知的同一個呼叫內,兩個假視窗都收到新狀態,而且是確定的;假時鐘沒有前進 |
| T2 | R4 | 自動 | 三個來源,執行中出現新的紀錄檔 | 同上 | 同一個呼叫內兩個視窗都有它,狀態 `thinking` |
| T3 | R4 | 自動 | 第二筆紀錄沒有通知 | 同上 | 99 毫秒時還是舊狀態,100 毫秒整變新狀態 |
| T4 | R4 | 自動 | 狀態檔改成 `waiting`,再改回 `busy` | 同上 | 999 毫秒還沒,1000 毫秒整變 `decision`(確定);改回後一輪內回 `thinking` |
| T5 | R4 | 自動 | 行程結束 | 同上 | 1000 毫秒整,兩個視窗都沒有那個 session |
| T6 | R4、R5 | 自動 | 狀態檔連兩次讀到壞內容 | 同上 | 1999 毫秒還沒,2000 毫秒整才出現 |
| T7 | R4 | 自動 | 上限對 2 秒 | 同上 | 補讀 100、輪詢 1000 都小於 2000;壞檔那條路 2000 不超過 2000 |
| T8 | R2、R3 | 自動 | 比對與統計:中位數(單數、偶數筆)、空的、「不在了」、同名第 n 列、超過 2 秒的標記 | 同上 | 固定輸入得到固定輸出 |
| T9 | R3 | 自動 | 頁面內記錄器(假的 `awp`、`document`、`MutationObserver`) | 同上 | 每次 StageView 記一筆;表格有變才記一筆;重複安裝只有一份;不看表格時不裝觀察器 |
| T10 | R2 | 自動 | 假紀錄的格式 | 同上(T1～T3 讀的就是它) | 每一步都得到 `STEP_STATES` 寫的狀態 |
| T11 | R6、R8 | 自動 | 改動範圍 | `git status --short`、`git diff --name-only` | 沒有 `src/`;沒有 `test/e2e/helpers.ts` |
| T12 | R1、R2、R3 | 自動(使用者執行) | 真的 app,四個來源 | `npm --prefix <這個 worktree> run e2e -- test/e2e/nfr1-latency.spec.ts` | `5 passed`;`test-results/nfr1-latency/latency.json` 有四個來源,每個有筆數、最小、中位數、最大,每筆有三個時間 |
| T13 | R7 | 自動 | 本機全套 | `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run` | 全過;vitest 通過數 = 6788 + 新增數,略過 2 |
| T14 | R1、R7 | 自動(使用者執行) | 完整 e2e(交付前;同一個量測第二次執行) | `npm --prefix <這個 worktree> run e2e` | `62 passed`(原本 57 加 5);結果檔再次產生,欄位齊全 |
| T15 | R7 | 自動 | main 的 CI | push 後看 CI | Windows 的 check 與 e2e 全綠;e2e 的 log 有四組 `[nfr1]` 數字 |
| T16 | R5 | 人工核對 | 報告 | 讀 `report-v1.md` 的結論表 | 四個來源各一列,有筆數、最小、中位數、最大、是否符合 2 秒;Cursor 與 Gemini 的限制分開寫 |

### 看成品

沒有。這次畫面不變(規格「做完會看到什麼」),沒有看得到的需求。需要使用者動手的只有 T12 與 T14(各一條指令),以及 Phase 6 讀報告的結論表(T16)。

跑 e2e 時會自己跳出視窗再關掉,期間不要碰鍵盤滑鼠,等出現 `N passed` 再回覆。同一時間這個 worktree 不要開 `npm start` 或預覽。

### 執行約定

- 開發中只跑 `npx vitest run test/main/nfr1-latency.test.ts` 與 `npm run typecheck`。
- 全套(T13)等 T12 跑過、數字看起來合理之後才跑一次。
- 沒跑過的在報告寫「待執行」,不寫通過。
