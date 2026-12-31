# Codex CLI 轉接器(Story 2.5)實作計畫

狀態:草稿   版本:v1   對應規格:`spec-v1.md`
目前階段:使用者 2026-12-24 同意計畫與測試計畫,並說可以開始寫程式;進入 Phase 4。沒有真實樣本(Q5 改走 b),所以標「待樣本核對」的地方一律以 0.180.0 原始碼為準,樣本用合成紀錄。

## 會改什麼(給使用者看的)

- 新增一個資料夾 `src/main/detection/adapters/codex/`,五個檔:哪些檔是紀錄、紀錄怎麼翻成共用事件、讀名稱索引、合併名稱、組起來的轉接器。
- `src/main/main.ts` 多接一個轉接器;`src/shared/sources.ts` 補 Codex 的提問工具與不推測的工具;`src/shared/constants.ts` 加三個常數。
- 新增去識別化腳本與樣本、六個測試檔;改兩個既有測試檔各一處。
- 不動:共用 JSONL 核心、其他三個來源、判斷器與推測規則、畫面、設定檔格式、角色包 API。不加新套件。

最大的風險:真實紀錄跟原始碼讀到的不一樣(工具名稱、被拒絕或中斷時寫了什麼)。對策是讀法寬鬆(不認得的行只算活動),而且樣本到了先核對再寫程式。

## 任務

依相依順序。每個任務做完跑它自己的測試檔與 `npm run typecheck`;全套測試等使用者看過成品才跑。

下面程式片段裡的中文註解只是說明用;實際寫進程式的註解照專案慣例用英文。

### 任務 1:共用合約(`src/shared/`)

改 `src/shared/sources.ts:156` 的 `codex` 能力,與 `:116-117` 的註解:

```ts
codex: capability({
  approval: 'none',
  question: 'none',
  turnEnd: 'exact',
  questionTools: ['request_user_input'],
  noInferTools: ['wait_agent', 'sleep'],
}),
```

註解改成:Codex 的 rollout 不寫批准請求與提問;提問工具 `request_user_input` 的呼叫在使用者回答之前就寫進紀錄,所以開著夠久會推測成提問;`wait_agent` 等子代理、`sleep` 等時間,都不是在等使用者;一輪的結束有寫(`task_complete`、`turn_aborted`)。

在 `src/shared/constants.ts` 的 `STATUS_FILE_MAX_BYTES` 之後加三個常數(各附說明註解):

```ts
/** Codex CLI 的名稱索引多久看一次有沒有變(Story 2.5)。 */
export const CODEX_NAME_INDEX_POLL_MS = 2_000;
/** 名稱索引最多讀最後這麼多位元組;同一個對話以最後一行為準,所以讀尾端就夠。 */
export const CODEX_NAME_INDEX_MAX_BYTES = 4 * 1024 * 1024;
/** 離逾時不到這麼久的 session 不補送名稱,避免剛離場的 session 被一筆名稱事件重新建出來。 */
export const CODEX_NAME_UPDATE_MARGIN_MS = 60_000;
```

改 `test/shared/sources.test.ts:70` 的斷言,跟上面的能力一致。

驗證:`npx vitest run test/shared/sources.test.ts`,全部通過。

### 任務 2:哪些檔是紀錄(`codex/paths.ts`)

新檔 `src/main/detection/adapters/codex/paths.ts`,範本是 `gemini/paths.ts`。根目錄是 `~/.codex/sessions`。

```ts
/** 年、月、日三層資料夾底下才是紀錄檔。 */
export const WATCH_DEPTH = 3;

/** `locate` 的答案:路徑上沒有別的資訊,session 是誰要讀第一行。 */
export interface RolloutFile {
  readonly kind: 'rollout';
}

/** `rollout-` 開頭、`.jsonl` 結尾,中間不是空的。`.jsonl.zst` 不算。 */
export function isRollout(name: string): boolean;

/** `<root>/<4 位數字>/<2 位數字>/<2 位數字>/<isRollout 的檔名>` 才是;其他一律 null。 */
export function rolloutAt(root: string, file: string): RolloutFile | null;

/** 監看規則:根目錄;名稱是 4、2、2 位數字的年、月、日資料夾;最近修改過的紀錄檔。用共用的 `shouldFollow`。 */
export function shouldWatch(
  root: string,
  entry: string,
  stats: WatchedStats | undefined,
  recent: (mtimeMs: number) => boolean,
): boolean;

/** 初次掃描:列出每個年/月/日資料夾裡的紀錄檔,只有一組,標籤 `rollouts`。 */
export function scanRollouts(root: string, list: ListFolder): readonly ScanGroup[];
```

只有這一種檔會被開啟。`archived_sessions/` 不在根目錄底下,自然不會碰到。

測試 `test/main/detection-codex-paths.test.ts`(新)。驗證:`npx vitest run test/main/detection-codex-paths.test.ts`,全部通過。

### 任務 3:紀錄翻成共用事件(`codex/translate.ts`)

新檔,純函式,規則就是 `spec-v1.md` 的「對照表」。

```ts
export type RolloutKind = 'main' | 'subagent' | 'ignored';

/** 同一個檔的各行之間要記住的事。 */
export interface RolloutState {
  readonly kind: RolloutKind;
  /** 這個檔替誰說話:自己(main)、根對話(subagent);ignored 是 null。 */
  readonly sessionKey: SessionKey | null;
  /** 工作資料夾名稱,取自第一行的 `cwd`(main 才有)。 */
  readonly folder: string | null;
  /** 已送過 `session.start`(main)。 */
  readonly started: boolean;
  /** 最後送出的一輪事件是 `turn.end`(main);用來擋連續兩個。 */
  readonly turnEnded: boolean;
  /** 子代理還開著的工具,舊的在前,最多 OPEN_CALLS_MAX 個(subagent)。 */
  readonly openCalls: readonly string[];
  /** 目前讀到最新的 `timestamp`,epoch ms。 */
  readonly latestTs: number | null;
}

/** 子代理最多記這麼多個開著的工具;超過就丟掉最舊的。 */
export const OPEN_CALLS_MAX = 64;

/** 沒有 `startState` 時的起始狀態;這裡一定有,所以只是填型別用:kind 是 ignored。 */
export const NOT_STARTED: RolloutState;

/** 第一行給的起始狀態;不是可用的 `session_meta`(或還沒寫完)就回 null,先不跟。 */
export function startRollout(first: Fields | null): RolloutState | null;

export function translateRecord(
  record: Fields,
  state: RolloutState,
  context: ReadContext<RolloutFile>,
): RecordTranslation<RolloutState>;

/** main 而且已開始、有資料夾名稱時,回一筆帶資料夾名稱的 `session.meta`;其他回 null。 */
export function currentNameEvent(
  state: RolloutState,
  context: ReadContext<RolloutFile>,
): DetectionEvent | null;
```

`startRollout` 怎麼分類(依序判斷,待樣本核對):

1. `first.type` 不是 `session_meta`、`payload` 不是物件、`payload.id` 不是 1~256 個字的字串 → null。
2. `payload.source` 是物件且有 `internal`,或 `payload.thread_source` 是 `guardian_review`、`memory_consolidation` → ignored。
3. `payload.source` 是物件且有 `subagent`:
   - `subagent` 是 `"review"`,或是物件且有 `thread_spawn` → 找根對話:`payload.session_id`(可用且不等於 `id`),否則 `payload.parent_thread_id`,否則 `source.subagent.thread_spawn.parent_thread_id`。找到 → subagent,`sessionKey` 是 `codex:<根 id>`;找不到 → ignored。
   - 其他 → ignored。
4. 其餘 → main,`sessionKey` 是 `codex:<id>`,`folder` 是 `folderNameOf(payload.cwd)`。

工具事件(main 與 subagent 共用):

```ts
/** 會有對應結果的工具呼叫;值是固定的工具名稱,null 表示用 `payload.name`。 */
const TOOL_CALLS = {
  function_call: null,
  custom_tool_call: null,
  local_shell_call: 'local_shell',
  tool_search_call: 'tool_search',
} as const;

const TOOL_OUTPUTS = [
  'function_call_output',
  'custom_tool_call_output',
  'tool_search_output',
];
```

`call_id` 或工具名稱不是 1~256 個字的字串,就不產生工具事件(那一行只算活動)。`web_search_call`、`image_generation_call` 不在表裡,只算活動。

ignored 的檔:每一行都回「沒有事件、狀態不變」。這樣不會每次變動都重讀第一行,也不會寫一行「第一行不能用」的警告。

測試 `test/main/detection-codex-translate.test.ts`(新)。驗證:`npx vitest run test/main/detection-codex-translate.test.ts`,全部通過。

### 任務 4:讀名稱索引(`codex/session-index.ts`)

新檔,唯讀。只開 `session_index.jsonl` 這一個檔,不開旁邊的 `.lock`。

```ts
export interface SessionIndexRead {
  /** 每個對話 id 最後一筆非空白的名稱。檔案沒變時,回上一次的同一個 Map。 */
  readonly names: ReadonlyMap<string, string>;
  /** 為什麼沒有從檔案讀到名稱:null 是有讀到;`missing` 是檔案不在;其他是錯誤代碼。 */
  readonly problem: string | null;
}

export interface SessionIndexReader {
  /** 現在讀一次。不丟例外。 */
  read(): SessionIndexRead;
}

export function createSessionIndexReader(options: {
  readonly file: string;
  readonly fs?: Pick<TranscriptFs, 'statSync' | 'openSync' | 'readSync' | 'closeSync'>;
}): SessionIndexReader;
```

行為:

- 先 `statSync`。大小與修改時間都跟上次成功讀的一樣,就不開檔,直接回上次的結果。
- 有變才開檔:用共用的 `tailRead`、`readRange`、`splitLines` 讀最後 `CODEX_NAME_INDEX_MAX_BYTES`,每行用 `parseRecordLine`。`id` 是可用的字串時:`thread_name` 經 `displayNameOf` 後有值就記下,是空白就把這個 id 的名稱拿掉(同一個 id 以最後一行為準)。讀不懂的行跳過。沒有結尾換行的最後一行不算。
- 檔案不在(`ENOENT`):沒有名稱,`problem` 是 `missing`。這是還沒改過名的正常狀態。
- 其他失敗(不是檔案、開不了、讀到一半失敗):沿用上一次成功讀到的名稱,`problem` 是錯誤代碼,下次輪詢再試。這樣索引被換掉的瞬間不會讓名稱閃回資料夾名稱。

測試 `test/main/detection-codex-session-index.test.ts`(新)。驗證:`npx vitest run test/main/detection-codex-session-index.test.ts`,全部通過。

### 任務 5:合併名稱(`codex/names.ts`)

新檔。不讀檔、不計時,只記每個 session 的三件事:資料夾名稱、最後送出去的名稱、最後一筆紀錄的時間。

```ts
export interface NameMerge {
  /**
   * 一次 rollout 讀取的產出。每筆 `session.meta` 的名稱,索引有就換成索引的;
   * 其他事件照原樣,並記下這個 session 最後一筆紀錄的時間
   * (重播的用事件的 `ts`,即時的用 `now`)。
   */
  fromRollouts(outputs: readonly AdapterOutput[], now: number): AdapterOutput[];
  /**
   * 每次輪詢呼叫。`names` 是索引現在的名稱。
   * - 離最後一筆紀錄已滿 `expireMs` 的 session:忘掉。
   * - 其餘的,現在該有的名稱(索引的,沒有就資料夾的)跟最後送出去的不同,
   *   而且離最後一筆紀錄不到 `expireMs - CODEX_NAME_UPDATE_MARGIN_MS`:
   *   回一筆 `session.meta`(`via: 'log'`、`confidence: 'exact'`、`ts` 是 `now`)。
   */
  poll(
    names: ReadonlyMap<string, string>,
    now: number,
    expireMs: number,
  ): DetectionEvent[];
}

export function createNameMerge(): NameMerge;
```

為什麼要看時間:任何事件遇到已離場的 session 都會重新建一個(`src/main/detection/sessions.ts:259-290`)。`session.meta` 本身不算活動、不延後逾時(`src/main/detection/reducer.ts:90-95`),所以只要確定 session 還在,補送就安全。差一分鐘內的不送,它下次有紀錄時名稱會跟著那次讀取送出。

對話 id 用共用的 `splitSessionKey` 從 session key 取。

測試 `test/main/detection-codex-names.test.ts`(新)。驗證:`npx vitest run test/main/detection-codex-names.test.ts`,全部通過。

### 任務 6:轉接器(`codex/codex.ts`)

新檔,範本是 `gemini/gemini.ts`(接共用核心)加 `claude-code/claude-code.ts:177-297`(外面包一層、定時讀第二個檔)。

```ts
export interface CodexAdapterOptions {
  /** `~/.codex/sessions`。 */
  readonly root: string;
  /** `~/.codex/session_index.jsonl`。沒給就不讀索引,名稱都是資料夾名稱。 */
  readonly indexFile?: string;
  /** 檔案系統,唯讀(預設 node:fs)。 */
  readonly fs?: TranscriptFs;
  /** 啟動監看(預設 chokidar)。 */
  readonly watch?: WatchTranscripts;
}

export function createCodexAdapter(options: CodexAdapterOptions): DetectionAdapter;
```

交給共用核心的設定:

```ts
const started = new Set<SessionKey>(); // 已在讀過的檔裡開始的主對話

createJsonlLogAdapter<RolloutFile, RolloutState>({
  source: 'codex',
  logPrefix: 'codex',
  root,
  rootName: 'sessions folder',
  fs,
  watch,
  watchDepth: WATCH_DEPTH,
  locate: rolloutAt,
  follow: shouldWatch,
  scan: scanRollouts,
  initialState: NOT_STARTED,
  startState: (first) => startRollout(first),
  translate: (record, state, context) => {
    const translated = translateRecord(record, state, context);
    const held =
      state.kind === 'subagent' &&
      (state.sessionKey === null || !started.has(state.sessionKey));
    return held ? { state: translated.state, events: [] } : translated;
  },
  nameEvent: currentNameEvent,
  gate: {
    allows: () => true,
    read: (_where, state) => {
      if (state.kind === 'main' && state.started && state.sessionKey !== null) {
        started.add(state.sessionKey);
      }
    },
    reset: () => {
      started.clear();
    },
  },
});
```

子代理不用共用的 `createSubagentGate`:那個閘門在開檔前決定,只拿得到路徑,而 Codex 要讀第一行才知道是不是子代理。改成檔照跟,根對話還沒開始之前把它的事件丟掉。資料夾消失再回來時,核心會呼叫 `gate.reset()`,`started` 跟著清空。

外面那一層(有 `indexFile` 才包):

- `start(context)`:先讀一次索引(此時還沒有 session,不送任何東西),排下一次輪詢,再啟動裡面的轉接器。裡面的 `emit` 換成:`context.emit(names.fromRollouts(outputs, context.wallNow()), health)`。
- 每 `CODEX_NAME_INDEX_POLL_MS` 一次:讀索引,呼叫 `names.poll(read.names, context.wallNow(), context.timings().sessionExpireMs)`,有事件才 `context.emit(事件)`。空的不送(空的 `emit` 會讓每個 session 重新評估一次,沒有必要)。
- `read.problem` 跟上次不同時寫一行 log:`reading the name index`(info)、`no name index; names are the working folders'`(info)、`the name index cannot be read (<代碼>); keeping the names read before`(warn)。只寫代碼,不寫路徑與內容。
- 輪詢的函式包一層 try/catch,失敗寫 `a name index read failed (<代碼>)`(error),下一次照常。
- `stop()`:取消計時器、丟掉 context、停掉裡面的轉接器。之後不再送任何東西。
- 健康:照裡面的轉接器,原樣轉送。名稱索引讀不到不改健康。理由:它只影響顯示名稱,退回資料夾名稱仍可用,檔案不在更是正常狀態;失敗有 log、每次輪詢都會重試。

測試 `test/main/detection-codex.test.ts`(新),接真的 `createDetection`、假的監看器與假時鐘,範本是 `test/main/detection-gemini.test.ts`。驗證:`npx vitest run test/main/detection-codex.test.ts`,全部通過。

### 任務 7:接進主程式(`src/main/main.ts`)

- `:99` 之後加一行 `import { createCodexAdapter } from './detection/adapters/codex/codex';`(照字母順序,排在 claude-code 與 cursor 之間)。
- 轉接器陣列在 `createClaudeCodeAdapter({...})` 之後、`createGeminiAdapter` 之前插入(順序跟 `SOURCE_CODES` 一致,也是健康列的順序):

```ts
createCodexAdapter({
  root: path.join(os.homedir(), '.codex', 'sessions'),
  indexFile: path.join(os.homedir(), '.codex', 'session_index.jsonl'),
}),
```

- 註解 `:11-14`、`:72`、`:294`、`:565` 補上 Codex CLI(讀 `~/.codex/sessions` 與 `~/.codex/session_index.jsonl`)。

改 `test/main/windows-main.test.ts`:

- 在 `:680` gemini 的 mock 之前加 codex 的 mock,記錄 `createCodexAdapter root=~/.codex/sessions indexFile=~/.codex/session_index.jsonl`(只比對路徑最後兩段),回 `{ fake: 'codex-adapter' }`。
- `:1031-1034` 的啟動順序:在 `createClaudeCodeAdapter …` 之後加上面那一行;`createDetection … adapters=[…]` 在 claude-code 之後加 `{"fake":"codex-adapter"}`。

Story 6.1 也會改這個陣列的結尾與同一行期待值。合併時兩邊都留。

驗證:`npx vitest run test/main/windows-main.test.ts`,全部通過。

### 任務 8:去識別化腳本與樣本

新檔 `scripts/deidentify-codex.mjs`,範本是 `scripts/deidentify-gemini.mjs`,白名單制:

```
node scripts/deidentify-codex.mjs --out <輸出的 .codex 資料夾> [--index <session_index.jsonl>] <rollout-*.jsonl>...
```

- 輸出 `<out>/sessions/2026/01/01/rollout-2026-01-01T00-00-00-<樣本 id>.jsonl`;有 `--index` 時另外輸出 `<out>/session_index.jsonl`,只留輸入的那些對話。
- 每行只留:`timestamp`(平移,最早的一筆變成 `2026-01-01T00:00:00.000Z`,間隔不變)、`ordinal`(數字)、`type`(代碼)、`payload` 裡白名單上的欄位。
- `session_meta` 留:`id`、`session_id`、`parent_thread_id`、`forked_from_id`(都重新編號)、`timestamp`(平移)、`cwd`(換成固定的 `/workspace/fixture-project`)、`cli_version`(要像版本號)、`originator`、`thread_source`、`history_mode`(都要像代碼)、`source`(字串代碼;物件只留 `subagent`/`internal`/`custom` 的結構,`parent_thread_id` 重新編號、`depth` 留數字,`custom` 與 `other` 的值換成 `fixture`)。`base_instructions`、`git`、`agent_*`、`model_provider` 等全部丟掉。
- `event_msg` 留:`type`、`turn_id`(重新編號)、`reason`(代碼);`error` 只留有沒有(有就是 `{}`)。
- `response_item` 留:`type`、`call_id`(重新編號)、`role`、`status`(代碼)、`name`(在 Codex 自己的工具清單上才留,其他換成 `fixture_tool`)、`namespace`(在清單上才留)。訊息內容、參數、輸出全部丟掉。
- 其他種類的行:`payload` 只留 `type`(是代碼時),其餘丟掉。
- 索引的每行留:`id`(重新編號)、`thread_name`(非空白換成 `範例標題`,空白留空字串)、`updated_at`(平移)。
- 寫檔前每一行都要通過 `fixtureProblems()`;有一行不過就什麼都不寫。腳本只印數量,不印讀到的路徑與內容。

樣本放 `test/fixtures/codex/`。來源:使用者做完精簡版之後的真實紀錄(一般的一輪、等批准、改名)。真實紀錄沒有的情境(被拒絕、Esc 中斷、提問、子代理、一輪失敗)不放進這個資料夾,改用測試檔裡手寫的紀錄測。如果最後走 Q5 的 b(沒有真實紀錄),這個資料夾放手寫的紀錄,檔頭測試與 `report` 都標明「不是真實紀錄」,驗收條件第 3 條記為未達成。

Codex 自己的工具清單(腳本用,待樣本核對):`exec_command`、`write_stdin`、`shell`、`shell_command`、`local_shell`、`apply_patch`、`update_plan`、`view_image`、`request_user_input`、`spawn_agent`、`send_input`、`wait_agent`、`close_agent`、`resume_agent`、`sleep`、`tool_search`;命名空間 `multi_agent_v1`、`clock`。

測試 `test/main/detection-codex-fixtures.test.ts`(新),範本是 `test/main/detection-gemini-fixtures.test.ts`:樣本只含白名單內容、沒有家目錄路徑;腳本會丟掉或替換其他內容;整個轉接器(含真的 chokidar)跑在樣本的複本上,前後每個檔的大小、修改時間、雜湊都不變,而且只開過 `rollout-*.jsonl` 與 `session_index.jsonl`,都是唯讀開啟。

驗證:`npx vitest run test/main/detection-codex-fixtures.test.ts`,全部通過。

### 任務 9:文件

- `_bmad-output/planning-artifacts/architecture/architecture-gundam-pet-2026-11-02/ARCHITECTURE-SPINE.md:103` 的 `codex` 列:抓不到的改成「批准、提問(推測);自動產生的標題(正本在 SQLite,索引只有明確改名的)」。錯誤拿掉,因為 `task_complete` 有寫。
- `CODEMAP.md`:`npm run codemap` 重新產生。
- `_bmad-output/implementation-artifacts/deferred-work.md` 檔尾加新項目:沒取樣的情境要等真實紀錄核對;不讀 SQLite 的標題;`.jsonl.zst` 與 `archived_sessions/` 不讀;`CODEX_HOME` 不支援;第一行超過 1 MiB 的檔不會被跟。
- `_bmad-output/implementation-artifacts/sprint-status.yaml:52`:等 `main` 的 CI 全綠,由主對話安排,只改這一行。

驗證:`npm run codemap:check` 通過;`git diff --stat` 只有這張單列出的檔。

## 對照表

| 規格編號 | 對應任務 |
|---|---|
| R1 讀 rollout、判斷狀態 | 2、3、6、7 |
| R2 顯示名稱 | 3、4、5、6 |
| R3 能力表與推測 | 1 |
| R4 出錯了只在紀錄有寫時 | 3 |
| R5 完全唯讀 | 2、4、6、8 |
| R6 樣本與快照測試 | 8 |
| R7 壞行、degraded、missing | 6(沿用共用核心)、8 |
| R8 子代理算在根對話 | 3、6 |
| R9 其他來源不變 | 1、7(只加 Codex 的區塊)、全套測試 |

影響檔案清單裡「要改」的檔案都在上面的任務裡:`codex/`(2~6)、`main.ts`(7)、`sources.ts` 與 `constants.ts`(1)、腳本與樣本(8)、新測試檔(2~6、8)、`windows-main.test.ts`(7)、`sources.test.ts`(1)、AD-4、`CODEMAP.md`、`deferred-work.md`、`sprint-status.yaml`(9)。

### 同時發生的情況

| 情況 | 怎麼處理 |
|---|---|
| 剛開、還沒送出第一句話 | 沒有紀錄檔,不出現。不用處理 |
| 等批准、提問 | 任務 1 的能力表,加上既有的推測規則 |
| 同一個對話有兩個檔 | 任務 3:session 用第一行的 `id`,兩個檔對到同一個 |
| 子代理 | 任務 3(分類與翻譯)、任務 6(根對話開始前不送) |
| resume 舊對話 | 任務 2:年、月、日資料夾都跟,舊檔一有變動就被當成新出現的檔補讀(共用核心的既有行為) |
| `.zst` 被解回 `.jsonl` | 同上,新出現的檔 |
| 名稱索引被整檔換掉 | 任務 4:大小或修改時間變了就整檔重讀;讀失敗沿用上一次 |
| `/new`、`/clear`、關掉 Codex | 沒有結束訊號,照逾時離開。不用處理 |
| 資料夾消失再回來 | 共用核心重掃;任務 6 的 `gate.reset()` 清掉 `started` |
| Story 6.1 同時改共用檔 | 任務 1、7 只加 Codex 的區塊;交付前先合 `main` |

## 測試計畫

既有測試能擴充的只有兩個(`sources.test.ts`、`windows-main.test.ts`);其他都是新模組,比照 Gemini 開新檔。

| 編號 | 規格編號 | 種類 | 情況 | 步驟或指令 | 預期結果 |
|---|---|---|---|---|---|
| T1 | R3 | 自動 | 能力表 | `npx vitest run test/shared/sources.test.ts` | `codex` 是 approval、question `none`,turnEnd `exact`,提問工具 `request_user_input`,不推測 `wait_agent`、`sleep`;其他來源的斷言不變 |
| T2 | R1、R5 | 自動 | 哪些路徑是紀錄 | `npx vitest run test/main/detection-codex-paths.test.ts` | `2026/12/24/rollout-x.jsonl` 是;`.jsonl.zst`、少一層、多一層、`rollout-.jsonl`、資料夾名稱不是數字、根目錄以外的路徑都不是;年月日資料夾會被跟,其他資料夾不跟;舊檔不跟、最近改過的才跟;Windows 的 BigInt 修改時間不丟例外;掃描只回紀錄檔 |
| T3 | R1 | 自動 | 主對話一輪 | `npx vitest run test/main/detection-codex-translate.test.ts` | 第一筆先 `session.start` 再 `session.meta`(資料夾名稱);`task_started` → `turn.start`;`function_call` → `tool.start`(id 與名稱);`function_call_output` → `tool.end`;`task_complete` → `turn.end`;`message`、`reasoning`、`turn_context`、`token_count` → 各一筆 `activity` |
| T4 | R1 | 自動 | 其他工具種類與別名 | 同上 | `custom_tool_call`、`local_shell_call`(名稱 `local_shell`)、`tool_search_call`(名稱 `tool_search`)與各自的結果成對;`turn_started`、`turn_complete` 跟正名一樣;`web_search_call`、`image_generation_call` 只給 `activity` |
| T5 | R1 | 自動 | 中斷與連續結束 | 同上 | `turn_aborted` → `turn.end`;緊接著的 `task_complete` 不再送第二個;中間有 `turn.start` 或 `tool.start` 之後又會送 |
| T6 | R4 | 自動 | 錯誤 | 同上 | `task_complete`、`turn_aborted` 帶 `error` 物件時先 `error` 再 `turn.end`;`error` 是 null、字串或沒有時不送 `error`;其他任何行都不送 `error` |
| T7 | R1 | 自動 | 不合法的輸入 | 同上 | `call_id` 或 `name` 不是字串、是空字串、超過 256 個字:不送工具事件,只送 `activity`;`payload` 不是物件:`activity`;沒有 `timestamp` 的行用同檔最新的時間,再沒有用檔案修改時間;重播的事件帶 `replay: true` |
| T8 | R1、R8 | 自動 | 第一行的分類 | 同上 | 規格對照表的每一列各一個案例,包含 `{"custom": …}` 算主對話、`session_id` 等於自己時改用 `parent_thread_id`、找不到根對話時 ignored;第一行不是 `session_meta`、`id` 不可用、傳入 null:回 null |
| T9 | R8 | 自動 | 子代理的行 | 同上 | 工具事件帶根對話的 key;其他行是 `activity`;它的 `task_started`、`task_complete`、`error` 不變成一輪事件或錯誤;`task_complete`、`turn_aborted` 時替還開著的工具各送一個 `tool.end`;開著的工具超過 `OPEN_CALLS_MAX` 時丟最舊的;ignored 的檔每一行都沒有事件 |
| T10 | R2、R5 | 自動 | 名稱索引 | `npx vitest run test/main/detection-codex-session-index.test.ts` | 同一個 id 取最後一行;後面出現空白名稱就拿掉;名稱去頭尾空白、超過 256 個字截斷;壞行與沒有換行的最後一行跳過;檔案沒變不開檔(計數開檔次數);大小或修改時間變了重讀;檔案不在回空的與 `missing`;開檔失敗沿用上次的名稱並回錯誤代碼,下次成功後恢復;超過 `CODEX_NAME_INDEX_MAX_BYTES` 只讀尾端、第一個不完整的行跳過;只用唯讀旗標開檔,不開 `.lock` |
| T11 | R2 | 自動 | 合併名稱 | `npx vitest run test/main/detection-codex-names.test.ts` | `session.meta` 的名稱換成索引的;索引沒有就維持資料夾名稱;索引改了 → `poll` 回一筆新名稱,再 `poll` 不重複;索引的名稱被拿掉 → 回資料夾名稱;離最後一筆紀錄超過 `expireMs - 60 秒` 的不送;滿 `expireMs` 的忘掉,之後再有紀錄會重新記;重播的事件用它自己的 `ts` 算時間(測資的 `ts` 不等於當下);`sync.ready` 原樣通過 |
| T12 | R1、R3 | 自動 | 整條流程到狀態 | `npx vitest run test/main/detection-codex.test.ts` | 接真的 `createDetection`:寫入一輪的紀錄,session 依序是 思考中 → 工作中 → 思考中 → 做完了 → 等你回覆;`function_call` 開著滿 `approvalInferMs` → 要你批准(推測);`request_user_input` → 要你決定(推測);`wait_agent`、`sleep` 開再久都是工作中;結果寫入後回到思考中 |
| T13 | R1 | 自動 | 啟動時重播 | 同上 | 2 小時內改過的檔會重播,更舊的不會;重播的 session 在 `sync.ready` 之後才出現;十分鐘前結束的一輪重播出來是休息中,不是做完了;超過 2 MiB 的檔只重播尾端,但 session 仍來自第一行 |
| T14 | R1 | 自動 | 第一行還沒寫完、不能用 | 同上 | 第一行沒有換行:不跟,補上換行後的下一次變動開始跟;第一行不是 `session_meta`:不跟,只寫一次警告;ignored 的檔不出現 session,也不寫警告 |
| T15 | R8 | 自動 | 子代理與根對話的先後 | 同上 | 根對話先讀:子代理的工具讓根對話變工作中,開著 10 秒推測成要你批准;子代理先讀(根對話還沒出現):不出現任何 session,根對話出現後子代理新寫的行才算;不會多出第二個 session |
| T16 | R2 | 自動 | 名稱與輪詢 | 同上 | 有索引名稱時顯示它;沒有時顯示資料夾名稱;索引加一行,過一個輪詢間隔後名稱更新,狀態不變;已離場的 session 不會因為索引改了而重新出現(`list()` 仍是空的);沒給 `indexFile` 時不設計時器 |
| T17 | R7 | 自動 | 壞行、健康、資料夾不在 | 同上 | 壞行跳過,好行照讀;連續 `BAD_LINE_STREAK_DEGRADED` 行讀不懂 → `degraded`,下一筆好的 → `ok`;沒有 `sessions` 資料夾 → `missing` 而且馬上 `sync.ready`;過 `RECORDS_FOLDER_RECHECK_MS` 資料夾出現 → `ok` 並補讀;資料夾消失再回來後,子代理要等根對話重新出現才算(RP-03) |
| T18 | R2、R7 | 自動 | 索引讀取失敗與停止 | 同上 | 索引讀取丟例外:寫一行 log(只有代碼)、健康不變、下一次輪詢照常;`stop()` 之後推進時鐘,不再有任何 `emit`、沒有新的計時器(RP-02);log 裡沒有路徑、名稱與紀錄內容 |
| T19 | R1、R9 | 自動 | 主程式接線 | `npx vitest run test/main/windows-main.test.ts` | 啟動順序多一行 `createCodexAdapter root=~/.codex/sessions indexFile=~/.codex/session_index.jsonl`,轉接器陣列是 claude-code、codex、gemini、cursor |
| T20 | R6 | 自動 | 樣本與腳本 | `npx vitest run test/main/detection-codex-fixtures.test.ts` | 樣本每一行都通過 `fixtureProblems()`;沒有家目錄路徑;腳本把訊息內容、參數、輸出、系統提示、`git`、真實路徑都丟掉或換掉,id 重新編號後前後對得起來,時間平移後間隔不變;有一行不合白名單就不寫任何檔 |
| T21 | R5、R6 | 自動 | 唯讀(NFR2)與真的監看器 | 同上 | 整個轉接器用真的 chokidar 跑在樣本的複本上:前後每個檔的大小、修改時間、雜湊完全相同;開過的檔只有 `rollout-*.jsonl` 與 `session_index.jsonl`,旗標都是 `'r'`;同步之後追加一行會讀到;晚建立的日期資料夾裡的新檔會讀到(RP-22) |
| T22 | R9 | 自動 | 全套 | `npm run typecheck`、`npm run lint`、`npm run depcruise`、`npm run codemap:check`、`npx vitest run` | 全部通過;vitest 的通過數是 6788 加上新測試,略過仍是 2 |
| T23 | R9 | 自動(使用者執行) | e2e | `npm run e2e`(會跳視窗,跑的時候不要碰鍵盤滑鼠) | `57 passed` |
| T24 | R1、R7 | 看成品 | session 出現與狀態 | 1. `npm start` 2. 開「管理 session」 3. 在 Codex 送一句話 | 幾秒內多一列 Codex CLI 的 session,狀態依序是思考中或工作中、做完了、等你回覆;健康列有「Codex CLI」而且是正常 |
| T25 | R2 | 看成品 | 名稱 | 1. 在 Codex 輸入 `/rename 新名字` 2. 看「管理 session」 | 約 2 秒內那一列的名稱變成「新名字」;改名前顯示的是資料夾名稱 |
| T26 | R3 | 看成品 | 推測的批准 | 1. 請 Codex 執行需要批准的指令 2. 跳出批准後先不按,等 10 秒 3. 看「管理 session」與桌面角色 | 顯示「要你批准」並標「推測」;同意之後回到工作中或思考中 |

T24~T26 需要已登入的 Codex。沒有登入的話只能看到健康列「Codex CLI:找不到」,報告會照實寫「沒有實際看過」。

`review-patterns.md` 裡同模組出過、這次有對應測試的:RP-02(T18)、RP-03(T17)、RP-06(T17、T18)、RP-07(T18)、RP-13(T11、T13、T15)、RP-16(T11、T16 用「換不出就會退回資料夾名稱」的值)、RP-22(T21)、RP-25(任務 1、7、9 一併改註解與文件)。

## 結果

寫在 Phase 4 的 `report-v1.md`,不寫在這裡。
