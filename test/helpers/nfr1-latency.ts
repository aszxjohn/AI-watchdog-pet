/**
 * Measuring NFR1, "a certain state change shows within 2 seconds" (Epic 2
 * retro B10): what the unit tests (test/main/nfr1-latency.test.ts) and the
 * end-to-end measurement (test/e2e/nfr1-latency.spec.ts) share. Pure: no
 * file, no Playwright, no Electron.
 *
 * - recordInPage runs inside a window (Playwright's page.evaluate hands it
 *   over as text, so it uses only globalThis and names nothing else of this
 *   module): with the window's own clock it logs each StageView the window
 *   is given and, in the panel, each change of the session table.
 * - sessionShown, rowShown and firstAt find in such a log when a state
 *   first showed.
 * - spreadOf, resultOf and resultLines turn samples into the numbers the
 *   report quotes; mergeLatencyFile and latencyFileProblems keep and check
 *   the result file.
 *
 * A latency is always a time in the window minus the time taken right
 * before the write, in milliseconds. The two are Date.now() of two
 * processes on one machine (the test's and the window's): should their
 * clocks differ, every latency is off by that much, and a short one may
 * come out below zero. Nothing here fails for that.
 */

/** NFR1: a certain state change shows within this long. */
export const NFR1_BUDGET_MS = 2_000;

/** A session as a window's StageView listed it. */
export interface ViewSession {
  readonly sessionKey: string;
  readonly state: string;
  readonly confidence: string;
  readonly displayName: string | null;
}

/** A row of the panel's session table, as the DOM had it. */
export interface PanelRow {
  /** The 來源 cell's text: the source's display name. */
  readonly source: string;
  /** The 名稱 cell's first text: the session's name. */
  readonly name: string;
  /** The row's `data-state`: the state code. */
  readonly state: string;
}

/** What recordInPage logs, in order; `at` is the window's Date.now(). */
export type RecorderEntry =
  | {
      readonly kind: 'view';
      readonly at: number;
      readonly rev: number;
      readonly sessions: readonly ViewSession[];
    }
  | {
      readonly kind: 'rows';
      readonly at: number;
      readonly rows: readonly PanelRow[];
    };

/**
 * Which row of the session table: the `nth` (from 0) of the rows with this
 * source and name. The table has no session key; its rows go by source,
 * then in the order the sessions were first seen (src/panels/session-rows),
 * so a new session is the last of its source and name.
 */
export interface RowIdentity {
  readonly source: string;
  readonly name: string;
  readonly nth: number;
}

/**
 * Starts recording in the window it runs in, into `globalThis.awpNfr1`
 * (a second call changes nothing): a `view` entry each time the window's
 * StageView subscription is given a state, and, with `withRows`, a `rows`
 * entry each time the rows of `table.session-table` differ from the entry
 * before (first read at once).
 */
export function recordInPage(withRows: boolean): void {
  interface Row {
    source: string;
    name: string;
    state: string;
  }
  interface Session {
    sessionKey: string;
    state: string;
    confidence: string;
    displayName: string | null;
  }
  type Entry =
    | { kind: 'view'; at: number; rev: number; sessions: Session[] }
    | { kind: 'rows'; at: number; rows: Row[] };
  interface PageNode {
    readonly textContent: string | null;
    readonly firstChild?: PageNode | null;
  }
  interface PageRow {
    readonly children: ArrayLike<PageNode>;
    readonly dataset: Record<string, string | undefined>;
  }
  const scope = globalThis as unknown as {
    awpNfr1?: { entries: Entry[] };
    awp: {
      stageView: {
        subscribe(
          listener: (snapshot: {
            rev: number;
            view: { sessions: readonly Session[] };
          }) => void,
        ): () => void;
      };
    };
    document: {
      documentElement: unknown;
      querySelectorAll(selector: string): ArrayLike<PageRow>;
    };
    MutationObserver: new (callback: () => void) => {
      observe(target: unknown, options: Record<string, unknown>): void;
    };
  };
  if (scope.awpNfr1 !== undefined) {
    return;
  }
  const entries: Entry[] = [];
  scope.awpNfr1 = { entries };
  scope.awp.stageView.subscribe((snapshot) => {
    const at = Date.now();
    entries.push({
      kind: 'view',
      at,
      rev: snapshot.rev,
      sessions: snapshot.view.sessions.map(
        ({ sessionKey, state, confidence, displayName }) => ({
          sessionKey,
          state,
          confidence,
          displayName,
        }),
      ),
    });
  });
  if (!withRows) {
    return;
  }
  let last: string | undefined;
  const read = (): void => {
    const at = Date.now();
    const rows = Array.from(
      scope.document.querySelectorAll('table.session-table tbody tr'),
      (row) => ({
        source: row.children[1]?.textContent ?? '',
        name: row.children[2]?.firstChild?.textContent ?? '',
        state: row.dataset.state ?? '',
      }),
    );
    const text = JSON.stringify(rows);
    if (text !== last) {
      last = text;
      entries.push({ kind: 'rows', at, rows });
    }
  };
  new scope.MutationObserver(read).observe(scope.document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-state'],
  });
  read();
}

/**
 * Whether `entry` is a StageView in which the session is in `state`, read
 * not guessed (`exact`); with `state` null, one that does not list the
 * session.
 */
export function sessionShown(
  entry: RecorderEntry,
  sessionKey: string,
  state: string | null,
): boolean {
  if (entry.kind !== 'view') {
    return false;
  }
  const session = entry.sessions.find((each) => each.sessionKey === sessionKey);
  return state === null
    ? session === undefined
    : session?.state === state && session.confidence === 'exact';
}

/**
 * Whether `entry` is a reading of the table in which `row` is in `state`;
 * with `state` null, one that has no such row.
 */
export function rowShown(
  entry: RecorderEntry,
  row: RowIdentity,
  state: string | null,
): boolean {
  if (entry.kind !== 'rows') {
    return false;
  }
  const found = entry.rows.filter(
    (each) => each.source === row.source && each.name === row.name,
  )[row.nth];
  return state === null ? found === undefined : found?.state === state;
}

/** When the first of `entries` that `shows` was logged; null when none. */
export function firstAt(
  entries: readonly RecorderEntry[],
  shows: (entry: RecorderEntry) => boolean,
): number | null {
  return entries.find(shows)?.at ?? null;
}

/** What is measured: Claude Code counts twice, once per way it is read. */
export const MEASURED_SOURCES = [
  'claude-code-transcript',
  'claude-code-status-file',
  'gemini',
  'cursor',
] as const;

export type MeasuredSource = (typeof MEASURED_SOURCES)[number];

/**
 * How a sample's write came about:
 *
 * - `single`: one record, nothing written for a while before it;
 * - `burst`: the second of two records written right after one another;
 * - `new-session`: a new session's file in a project already followed;
 * - `new-project`: a new session's file in a new project folder;
 * - `status`: Claude Code's status file rewritten;
 * - `process-end`: the process of a Claude Code session ended.
 */
export const SAMPLE_KINDS = [
  'single',
  'burst',
  'new-session',
  'new-project',
  'status',
  'process-end',
] as const;

export type SampleKind = (typeof SAMPLE_KINDS)[number];

/** One measured state change. Times are epoch milliseconds. */
export interface Sample {
  readonly kind: SampleKind;
  /** What was written, in a word or two: `tool-start`, `status waiting`. */
  readonly step: string;
  /** The state waited for; `gone` for a session that leaves. */
  readonly expected: string;
  /** Taken right before the write. */
  readonly writtenAt: number;
  /** The panels window was given a StageView that shows it. */
  readonly panelsViewAt: number;
  /** The overlay window was given one. */
  readonly overlayViewAt: number;
  /** The panel's table row showed it. */
  readonly panelRowAt: number;
}

/** How some latencies spread, in milliseconds. */
export interface Spread {
  readonly count: number;
  readonly min: number;
  readonly median: number;
  readonly max: number;
}

/** The three latencies of some samples. */
export interface Latencies {
  readonly panelsView: Spread;
  readonly overlayView: Spread;
  readonly panelRow: Spread;
}

/** What was measured of one source. */
export interface SourceResult {
  readonly samples: readonly Sample[];
  readonly all: Latencies;
  readonly byKind: Partial<Record<SampleKind, Latencies>>;
  /**
   * No latency of any sample is over NFR1_BUDGET_MS. Recorded for the
   * report; no test passes or fails by it.
   */
  readonly withinBudget: boolean;
}

/**
 * The spread of `values`; null for none. The median of an even count is
 * the mean of the two in the middle.
 */
export function spreadOf(values: readonly number[]): Spread | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    min: sorted[0],
    median:
      sorted.length % 2 === 1
        ? sorted[middle]
        : (sorted[middle - 1] + sorted[middle]) / 2,
    max: sorted[sorted.length - 1],
  };
}

/** The three latencies of `samples`; null for none. */
function latenciesOf(samples: readonly Sample[]): Latencies | null {
  const spread = (until: (sample: Sample) => number): Spread | null =>
    spreadOf(samples.map((sample) => until(sample) - sample.writtenAt));
  const panelsView = spread((sample) => sample.panelsViewAt);
  const overlayView = spread((sample) => sample.overlayViewAt);
  const panelRow = spread((sample) => sample.panelRowAt);
  return panelsView === null || overlayView === null || panelRow === null
    ? null
    : { panelsView, overlayView, panelRow };
}

/** `samples` (at least one) with their latencies, in all and by kind. */
export function resultOf(samples: readonly Sample[]): SourceResult {
  const all = latenciesOf(samples);
  if (all === null) {
    throw new Error('nfr1: no sample to summarize');
  }
  const byKind: Partial<Record<SampleKind, Latencies>> = {};
  for (const kind of SAMPLE_KINDS) {
    const ofKind = latenciesOf(
      samples.filter((sample) => sample.kind === kind),
    );
    if (ofKind !== null) {
      byKind[kind] = ofKind;
    }
  }
  return {
    samples: [...samples],
    all,
    byKind,
    withinBudget:
      Math.max(all.panelsView.max, all.overlayView.max, all.panelRow.max) <=
      NFR1_BUDGET_MS,
  };
}

/** A latency for a line: whole, or with one decimal. */
function ms(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** `min/median/max` of a spread. */
function spreadText({ min, median, max }: Spread): string {
  return `${ms(min)}/${ms(median)}/${ms(max)}`;
}

/**
 * `result` as lines for the test's output, each starting with `[nfr1]`:
 * one for the source in all, then one per kind of sample it has. Latencies
 * read min/median/max, in milliseconds.
 */
export function resultLines(
  source: MeasuredSource,
  result: SourceResult,
): string[] {
  const line = (
    label: string,
    { panelRow, panelsView, overlayView }: Latencies,
  ) =>
    `[nfr1] ${label} n=${panelRow.count}: panel row ${spreadText(panelRow)} ms; StageView in panels ${spreadText(panelsView)} ms, in overlay ${spreadText(overlayView)} ms`;
  const lines = [
    `${line(source, result.all)}; within ${NFR1_BUDGET_MS} ms: ${result.withinBudget ? 'yes' : 'NO'}`,
  ];
  for (const kind of SAMPLE_KINDS) {
    const ofKind = result.byKind[kind];
    if (ofKind !== undefined) {
      lines.push(line(`${source} ${kind}`, ofKind));
    }
  }
  return lines;
}

/** The result file: `test-results/nfr1-latency/latency.json`. */
export interface LatencyFile {
  readonly schema: 1;
  readonly budgetMs: number;
  /** `process.platform` and `process.arch` of the run. */
  readonly platform: string;
  readonly arch: string;
  /** The run was a CI job's. */
  readonly ci: boolean;
  /** When the source measured last was written, ISO 8601. */
  readonly measuredAt: string;
  readonly sources: Partial<Record<MeasuredSource, SourceResult>>;
}

/** Where and when a run measures. */
export type LatencyRun = Pick<
  LatencyFile,
  'platform' | 'arch' | 'ci' | 'measuredAt'
>;

/**
 * The result file with `source`'s result put in: `before`'s other sources
 * are kept when it is a file of the same run's platform, otherwise a new
 * file is begun.
 */
export function mergeLatencyFile(
  before: LatencyFile | null,
  run: LatencyRun,
  source: MeasuredSource,
  result: SourceResult,
): LatencyFile {
  const kept =
    before !== null &&
    before.schema === 1 &&
    before.platform === run.platform &&
    before.arch === run.arch &&
    before.ci === run.ci
      ? before.sources
      : {};
  return {
    schema: 1,
    budgetMs: NFR1_BUDGET_MS,
    ...run,
    sources: { ...kept, [source]: result },
  };
}

const SAMPLE_TIMES = [
  'writtenAt',
  'panelsViewAt',
  'overlayViewAt',
  'panelRowAt',
] as const;

const SPREAD_FIELDS = ['count', 'min', 'median', 'max'] as const;

const LATENCY_FIELDS = ['panelsView', 'overlayView', 'panelRow'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * What is missing from `file`, a parsed result file, one line each; empty
 * when every measured source has samples, each with its four times, and
 * the count, min, median and max of its three latencies.
 */
export function latencyFileProblems(file: unknown): string[] {
  if (!isRecord(file) || !isRecord(file.sources)) {
    return ['the file has no sources'];
  }
  const problems: string[] = [];
  for (const source of MEASURED_SOURCES) {
    const result = file.sources[source];
    if (!isRecord(result)) {
      problems.push(`${source}: not measured`);
      continue;
    }
    const { samples, all } = result;
    if (!Array.isArray(samples) || samples.length === 0) {
      problems.push(`${source}: no samples`);
    } else {
      samples.forEach((sample: unknown, index) => {
        for (const time of SAMPLE_TIMES) {
          if (!isRecord(sample) || !isFiniteNumber(sample[time])) {
            problems.push(`${source}: sample ${index} has no ${time}`);
          }
        }
      });
    }
    for (const latency of LATENCY_FIELDS) {
      const spread = isRecord(all) ? all[latency] : undefined;
      for (const field of SPREAD_FIELDS) {
        if (!isRecord(spread) || !isFiniteNumber(spread[field])) {
          problems.push(`${source}: ${latency} has no ${field}`);
        }
      }
    }
  }
  return problems;
}
