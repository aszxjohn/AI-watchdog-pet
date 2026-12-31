// @ts-check
/**
 * Turns real Codex CLI rollouts, and its name index, into test fixtures by
 * an allowlist (Story 2.5). The repo is public: a fixture keeps a record's
 * structure and nothing a person wrote, ran or read.
 *
 *   node scripts/deidentify-codex.mjs --out <folder> [--index <session_index.jsonl>] <rollout-*.jsonl>...
 *
 * Each input is a thread's rollout
 * (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`), and `--index` is Codex
 * CLI's name index (`~/.codex/session_index.jsonl`). They are only read.
 * The output folder is laid out as Codex CLI's own: a rollout becomes
 * `<folder>/sessions/YYYY/MM/DD/rollout-YYYY-MM-DDTHH-MM-SS-<thread id>.jsonl`,
 * dated (in UTC) by its first line's shifted `timestamp` and named by its
 * thread's renumbered id, and the name index
 * `<folder>/session_index.jsonl`. An output folder in a `.codex` folder is
 * refused: Codex CLI's own folder is never written to.
 *
 * Kept, per line of a rollout (`{timestamp, ordinal, type, payload}`):
 * - `timestamp`, shifted; `ordinal`, when it is a whole number from 0;
 *   `type`, when it is a code;
 * - of the `payload` of a `session_meta`: `id`, `session_id`,
 *   `parent_thread_id` and `forked_from_id`, renumbered; `timestamp`,
 *   shifted; `cwd`, replaced by FIXTURE_CWD; `cli_version`, when it looks
 *   like a version (`0.180.0`); `originator`, `thread_source` and
 *   `history_mode`, when they are codes; and of `source`: a string, when it
 *   is a code; of an object, its `subagent` (a code as it is; of an object,
 *   its `thread_spawn`, with `parent_thread_id` renumbered and `depth` when
 *   that is a whole number from 0, and its `other`, replaced by
 *   FIXTURE_VALUE; anything else becomes FIXTURE_VALUE), its `internal` (a
 *   code as it is, anything else FIXTURE_VALUE) and its `custom` (always
 *   FIXTURE_VALUE);
 * - of the `payload` of an `event_msg`: `type` and `reason`, when they are
 *   codes; `turn_id`, renumbered; `error`, as `{}` when it is an object
 *   (only that there is one);
 * - of the `payload` of a `response_item`: `type`, `role` and `status`,
 *   when they are codes; `call_id`, renumbered (a call and its output keep
 *   matching); `name`, kept when it is one of Codex CLI's own tools
 *   (CODEX_TOOLS) and replaced by FIXTURE_TOOL otherwise (an MCP server's
 *   tool, for one); `namespace`, when it is one of CODEX_NAMESPACES;
 * - of the `payload` of any other line (`turn_context`, `compacted`,
 *   ...): `type`, when it is a code.
 *
 * A `payload` that is no object becomes `{}`.
 *
 * Kept, per line of the name index (`{id, thread_name, updated_at}`), and
 * only for the threads the input rollouts name: `id`, renumbered;
 * `thread_name`, replaced by FIXTURE_TITLE, or '' when it is blank;
 * `updated_at`, shifted.
 *
 * - A code is one of CODEX_CODES, the values Codex CLI itself is known to
 *   write in these fields. Any other value is no code, however much it
 *   looks like one: a client of Codex CLI names itself in `originator`,
 *   for one, and that name is not kept.
 * - Ids are renumbered once for the whole run, so the rollouts and the name
 *   index keep matching: thread ids become fixtureThreadId(0),
 *   fixtureThreadId(1), ... in the order they are first seen (the inputs in
 *   the order given, their lines in order, and in a `session_meta` its
 *   `id`, `session_id`, `parent_thread_id`, `forked_from_id`, then its
 *   `thread_spawn`'s `parent_thread_id`), call ids `call_1`, `call_2`, ...
 *   and turn ids `turn_1`, `turn_2`, ... An id that is not a string, or is
 *   empty, is dropped.
 * - Times are shifted so that the earliest one kept (every rollout line's
 *   `timestamp`, a `session_meta`'s `payload.timestamp`, and the
 *   `updated_at` of the name index lines that are kept) is FIXTURE_ORIGIN;
 *   the gaps between them stay. A time that is there and cannot be read is
 *   kept as `null`, which fixtureProblems() refuses.
 *
 * Everything else is dropped, and lines that are not JSON objects are
 * skipped. Nothing is written unless everything is in order: every file
 * given can be read; every rollout's first line is a `session_meta` with a
 * thread id and a `timestamp` that can be read; every output line passes
 * fixtureProblems(); no two inputs give the same output file; and no output
 * file is there already (none is ever overwritten). Otherwise the script
 * says how many problems of which kind it found (an input by its number,
 * from 1) and exits with 1. So it does when a write fails, after removing
 * the files the run had written (the folders made for them stay). It prints
 * counts and error codes only: never a path, an id, a name or anything else
 * from a record.
 *
 * CODEX_CODES, CODEX_TOOLS and CODEX_NAMESPACES were listed from the source
 * of Codex CLI 0.180.0. They have not been checked against real rollouts
 * yet: a value that is missing from them is dropped or replaced, never
 * kept.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const FIXTURE_ORIGIN = Date.parse('2026-01-01T00:00:00.000Z');
export const FIXTURE_CWD = '/workspace/fixture-project';
export const FIXTURE_TITLE = '範例標題';
export const FIXTURE_TOOL = 'fixture_tool';
/**
 * What stands for a value that is not kept where only its presence
 * matters: a `custom` or `other` source, and a `subagent` or `internal`
 * that is no code.
 */
export const FIXTURE_VALUE = 'fixture';
/**
 * The codes that are kept: what Codex CLI itself writes as a line's `type`,
 * a payload's `type`, `role`, `status` and `reason`, and a `session_meta`'s
 * `originator`, `source`, `thread_source` and `history_mode` (from the
 * source of Codex CLI 0.180.0; not checked against real rollouts yet).
 */
export const CODEX_CODES = [
  // A line's `type`.
  'session_meta',
  'event_msg',
  'response_item',
  'turn_context',
  'compacted',
  // An `event_msg`'s `type`.
  'task_started',
  'turn_started',
  'task_complete',
  'turn_complete',
  'turn_aborted',
  'token_count',
  'user_message',
  'agent_message',
  'agent_reasoning',
  // A `turn_aborted`'s `reason`.
  'interrupted',
  'replaced',
  'review_ended',
  'budget_limited',
  // A `response_item`'s `type`.
  'message',
  'reasoning',
  'function_call',
  'function_call_output',
  'custom_tool_call',
  'custom_tool_call_output',
  'local_shell_call',
  'tool_search_call',
  'tool_search_output',
  'web_search_call',
  'image_generation_call',
  // A `response_item`'s `role` and `status`.
  'user',
  'assistant',
  'developer',
  'system',
  'completed',
  'in_progress',
  'incomplete',
  'failed',
  // A `session_meta`'s `originator`, `source`, `thread_source` and
  // `history_mode`.
  'codex_cli_rs',
  'cli',
  'vscode',
  'exec',
  'mcp',
  'unknown',
  'review',
  'compact',
  'memory_consolidation',
  'guardian_review',
  'subagent',
  'legacy',
  'paginated',
];

/**
 * Codex CLI's own tools, whose names are kept (from the source of Codex CLI
 * 0.180.0; not checked against real rollouts yet).
 */
export const CODEX_TOOLS = [
  'exec_command',
  'write_stdin',
  'shell',
  'shell_command',
  'local_shell',
  'apply_patch',
  'update_plan',
  'view_image',
  'request_user_input',
  'spawn_agent',
  'send_input',
  'wait_agent',
  'close_agent',
  'resume_agent',
  'sleep',
  'tool_search',
];

/** The namespaces of Codex CLI's own tools, which are kept (as CODEX_TOOLS). */
export const CODEX_NAMESPACES = ['multi_agent_v1', 'clock'];

/** The N-th thread id given out (N from 0). */
export function fixtureThreadId(/** @type {number} */ n) {
  return `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`;
}

/**
 * Which file a line is from: a rollout or the name index.
 * @typedef {'rollout' | 'index'} FixtureKind
 */

const SESSION_META = 'session_meta';
const EVENT_MSG = 'event_msg';
const RESPONSE_ITEM = 'response_item';
/** The `session_meta` fields that hold a thread id, in renumbering order. */
const THREAD_ID_KEYS = [
  'id',
  'session_id',
  'parent_thread_id',
  'forked_from_id',
];
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[a-z]{1,10}(?:\.\d{1,5})?)?$/;
const THREAD_ID = /^00000000-0000-4000-8000-\d{12}$/;
const CALL_ID = /^call_[1-9]\d*$/;
const TURN_ID = /^turn_[1-9]\d*$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
/** A path in a home folder, as JSON text holds it (`\` doubled or not). */
const HOME_PATH = /\/Users\/|\/home\/|[A-Za-z]:(\\\\|\\|\/)Users/i;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isCode(value) {
  return typeof value === 'string' && CODEX_CODES.includes(value);
}

/**
 * Whether `value` can be an id: a string that is not empty.
 * @param {unknown} value
 * @returns {value is string}
 */
function isId(value) {
  return typeof value === 'string' && value !== '';
}

/**
 * Whether `value` is a whole number from 0 (an `ordinal`, a `depth`).
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * `value`, a time, in epoch ms; NaN when it cannot be read as one.
 * @param {unknown} value
 */
function timeOf(value) {
  return typeof value === 'string' ? Date.parse(value) : Number.NaN;
}

/**
 * Renumbering for one run: thread, call and turn ids, and the time shift
 * that makes `earliestMs` FIXTURE_ORIGIN.
 */
export function createRenumbering(/** @type {number} */ earliestMs) {
  /** @type {Map<string, string>} */
  const threads = new Map();
  /** @type {Map<string, string>} */
  const calls = new Map();
  /** @type {Map<string, string>} */
  const turns = new Map();
  /**
   * @param {Map<string, string>} map
   * @param {string} value
   * @param {(n: number) => string} make
   */
  const renumber = (map, value, make) => {
    let mapped = map.get(value);
    if (mapped === undefined) {
      mapped = make(map.size);
      map.set(value, mapped);
    }
    return mapped;
  };
  return {
    shiftMs: FIXTURE_ORIGIN - earliestMs,
    /** @param {string} value */
    threadId: (value) => renumber(threads, value, fixtureThreadId),
    /**
     * Whether thread id `value` was renumbered already.
     * @param {string} value
     */
    hasThread: (value) => threads.has(value),
    /** @param {string} value */
    callId: (value) => renumber(calls, value, (n) => `call_${n + 1}`),
    /** @param {string} value */
    turnId: (value) => renumber(turns, value, (n) => `turn_${n + 1}`),
  };
}

/** @typedef {ReturnType<typeof createRenumbering>} Renumbering */

/**
 * `value`, a time, shifted, as an ISO string; null when it cannot be read
 * as one (fixtureProblems() refuses that).
 * @param {unknown} value
 * @param {Renumbering} renumber
 */
function shifted(value, renumber) {
  const date = new Date(timeOf(value) + renumber.shiftMs);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * A `session_meta`'s `source.subagent`, by the allowlist.
 * @param {unknown} subagent
 * @param {Renumbering} renumber
 */
function deidentifySubagent(subagent, renumber) {
  if (isCode(subagent)) {
    return subagent;
  }
  if (!isObject(subagent)) {
    return FIXTURE_VALUE;
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  if (subagent.thread_spawn !== undefined) {
    const spawn = isObject(subagent.thread_spawn) ? subagent.thread_spawn : {};
    /** @type {Record<string, unknown>} */
    const kept = {};
    if (isId(spawn.parent_thread_id)) {
      kept.parent_thread_id = renumber.threadId(spawn.parent_thread_id);
    }
    if (isCount(spawn.depth)) {
      kept.depth = spawn.depth;
    }
    out.thread_spawn = kept;
  }
  if (subagent.other !== undefined) {
    out.other = FIXTURE_VALUE;
  }
  return out;
}

/**
 * A `session_meta`'s `source`, by the allowlist; undefined when nothing of
 * it is kept.
 * @param {unknown} source
 * @param {Renumbering} renumber
 */
function deidentifySource(source, renumber) {
  if (typeof source === 'string') {
    return isCode(source) ? source : undefined;
  }
  if (!isObject(source)) {
    return undefined;
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  if (source.subagent !== undefined) {
    out.subagent = deidentifySubagent(source.subagent, renumber);
  }
  if (source.internal !== undefined) {
    out.internal = isCode(source.internal) ? source.internal : FIXTURE_VALUE;
  }
  if (source.custom !== undefined) {
    out.custom = FIXTURE_VALUE;
  }
  return out;
}

/**
 * The `payload` of a `session_meta`, by the allowlist.
 * @param {Record<string, unknown>} payload
 * @param {Renumbering} renumber
 */
function deidentifyMeta(payload, renumber) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of THREAD_ID_KEYS) {
    const value = payload[key];
    if (isId(value)) {
      out[key] = renumber.threadId(value);
    }
  }
  if (payload.timestamp !== undefined) {
    out.timestamp = shifted(payload.timestamp, renumber);
  }
  if (typeof payload.cwd === 'string') {
    out.cwd = FIXTURE_CWD;
  }
  if (isCode(payload.originator)) {
    out.originator = payload.originator;
  }
  if (
    typeof payload.cli_version === 'string' &&
    VERSION.test(payload.cli_version)
  ) {
    out.cli_version = payload.cli_version;
  }
  const source = deidentifySource(payload.source, renumber);
  if (source !== undefined) {
    out.source = source;
  }
  if (isCode(payload.thread_source)) {
    out.thread_source = payload.thread_source;
  }
  if (isCode(payload.history_mode)) {
    out.history_mode = payload.history_mode;
  }
  return out;
}

/**
 * The `payload` of an `event_msg`, by the allowlist.
 * @param {Record<string, unknown>} payload
 * @param {Renumbering} renumber
 */
function deidentifyEvent(payload, renumber) {
  /** @type {Record<string, unknown>} */
  const out = {};
  if (isCode(payload.type)) {
    out.type = payload.type;
  }
  if (isId(payload.turn_id)) {
    out.turn_id = renumber.turnId(payload.turn_id);
  }
  if (isCode(payload.reason)) {
    out.reason = payload.reason;
  }
  if (isObject(payload.error)) {
    out.error = {};
  }
  return out;
}

/**
 * The `payload` of a `response_item`, by the allowlist.
 * @param {Record<string, unknown>} payload
 * @param {Renumbering} renumber
 */
function deidentifyItem(payload, renumber) {
  /** @type {Record<string, unknown>} */
  const out = {};
  if (isCode(payload.type)) {
    out.type = payload.type;
  }
  if (isCode(payload.role)) {
    out.role = payload.role;
  }
  if (isCode(payload.status)) {
    out.status = payload.status;
  }
  if (isId(payload.name)) {
    out.name = CODEX_TOOLS.includes(payload.name) ? payload.name : FIXTURE_TOOL;
  }
  if (
    typeof payload.namespace === 'string' &&
    CODEX_NAMESPACES.includes(payload.namespace)
  ) {
    out.namespace = payload.namespace;
  }
  if (isId(payload.call_id)) {
    out.call_id = renumber.callId(payload.call_id);
  }
  return out;
}

/**
 * One line of a rollout, by the allowlist (see the module comment).
 * @param {Record<string, unknown>} record
 * @param {Renumbering} renumber
 */
export function deidentifyRecord(record, renumber) {
  /** @type {Record<string, unknown>} */
  const out = {};
  if (record.timestamp !== undefined) {
    out.timestamp = shifted(record.timestamp, renumber);
  }
  if (isCount(record.ordinal)) {
    out.ordinal = record.ordinal;
  }
  const type = isCode(record.type) ? record.type : undefined;
  if (type !== undefined) {
    out.type = type;
  }
  const payload = isObject(record.payload) ? record.payload : {};
  if (type === SESSION_META) {
    out.payload = deidentifyMeta(payload, renumber);
  } else if (type === EVENT_MSG) {
    out.payload = deidentifyEvent(payload, renumber);
  } else if (type === RESPONSE_ITEM) {
    out.payload = deidentifyItem(payload, renumber);
  } else {
    out.payload = isCode(payload.type) ? { type: payload.type } : {};
  }
  return out;
}

/**
 * One line of the name index, by the allowlist (see the module comment).
 * @param {Record<string, unknown>} record
 * @param {Renumbering} renumber
 */
export function deidentifyIndexRecord(record, renumber) {
  /** @type {Record<string, unknown>} */
  const out = {};
  if (isId(record.id)) {
    out.id = renumber.threadId(record.id);
  }
  if (typeof record.thread_name === 'string') {
    out.thread_name = record.thread_name.trim() === '' ? '' : FIXTURE_TITLE;
  }
  if (record.updated_at !== undefined) {
    out.updated_at = shifted(record.updated_at, renumber);
  }
  return out;
}

/**
 * Whether a field's value is allowed; `at` is the field's path. False, or
 * the problems in it when it has fields of its own.
 * @typedef {(value: unknown, at: string) => boolean | string[]} Rule
 */

/**
 * What in `fields`, whose path ends in `at` ('' for a line itself), breaks
 * `rules`: `field <path>` for a field no rule names, `value of <path>` for
 * a value its rule refuses. Paths only, never a value.
 * @param {Record<string, unknown>} fields
 * @param {Record<string, Rule>} rules
 * @param {string} at
 * @returns {string[]}
 */
function fieldProblems(fields, rules, at) {
  /** @type {string[]} */
  const problems = [];
  for (const [key, value] of Object.entries(fields)) {
    const where = `${at}${key}`;
    const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
    const found = rule === undefined ? [`field ${where}`] : rule(value, where);
    if (found === false) {
      problems.push(`value of ${where}`);
    } else if (found !== true) {
      problems.push(...found);
    }
  }
  return problems;
}

/**
 * The rule of a field that is an object whose own fields follow `rules`.
 * @param {Record<string, Rule>} rules
 * @returns {Rule}
 */
function objectOf(rules) {
  return (value, at) =>
    isObject(value) ? fieldProblems(value, rules, `${at}.`) : false;
}

/**
 * The rule of a field that is a code, or else as `rule` says.
 * @param {Rule} rule
 * @returns {Rule}
 */
function codeOr(rule) {
  return (value, at) => isCode(value) || rule(value, at);
}

/**
 * The rule of a field that is a code, or FIXTURE_VALUE standing for what
 * was no code.
 * @type {Rule}
 */
const isCodeOrFixtureValue = (value) =>
  isCode(value) || value === FIXTURE_VALUE;

/** @type {Rule} */
const isIso = (value) => typeof value === 'string' && ISO.test(value);
/** @type {Rule} */
const isThreadId = (value) =>
  typeof value === 'string' && THREAD_ID.test(value);
/** @type {Rule} */
const isFixtureValue = (value) => value === FIXTURE_VALUE;

/** @type {Record<string, Rule>} */
const SUBAGENT_RULES = {
  thread_spawn: objectOf({ parent_thread_id: isThreadId, depth: isCount }),
  other: isFixtureValue,
};

/** @type {Record<string, Rule>} */
const SOURCE_RULES = {
  subagent: (value, at) =>
    isCodeOrFixtureValue(value, at) || objectOf(SUBAGENT_RULES)(value, at),
  internal: isCodeOrFixtureValue,
  custom: isFixtureValue,
};

/** @type {Record<string, Rule>} */
const META_RULES = {
  id: isThreadId,
  session_id: isThreadId,
  parent_thread_id: isThreadId,
  forked_from_id: isThreadId,
  timestamp: isIso,
  cwd: (value) => value === FIXTURE_CWD,
  cli_version: (value) => typeof value === 'string' && VERSION.test(value),
  originator: isCode,
  thread_source: isCode,
  history_mode: isCode,
  source: codeOr(objectOf(SOURCE_RULES)),
};

/** @type {Record<string, Rule>} */
const EVENT_RULES = {
  type: isCode,
  turn_id: (value) => typeof value === 'string' && TURN_ID.test(value),
  reason: isCode,
  error: (value) => isObject(value) && Object.keys(value).length === 0,
};

/** @type {Record<string, Rule>} */
const ITEM_RULES = {
  type: isCode,
  call_id: (value) => typeof value === 'string' && CALL_ID.test(value),
  role: isCode,
  status: isCode,
  name: (value) =>
    value === FIXTURE_TOOL ||
    (typeof value === 'string' && CODEX_TOOLS.includes(value)),
  namespace: (value) =>
    typeof value === 'string' && CODEX_NAMESPACES.includes(value),
};

/** @type {Record<string, Rule>} */
const OTHER_RULES = { type: isCode };

/** @type {Record<string, Rule>} */
const INDEX_RULES = {
  id: isThreadId,
  thread_name: (value) => value === '' || value === FIXTURE_TITLE,
  updated_at: isIso,
};

/**
 * The rules of the `payload` of a rollout line whose `type` is `type`.
 * @param {unknown} type
 */
function payloadRules(type) {
  if (type === SESSION_META) {
    return META_RULES;
  }
  if (type === EVENT_MSG) {
    return EVENT_RULES;
  }
  return type === RESPONSE_ITEM ? ITEM_RULES : OTHER_RULES;
}

/**
 * What in a fixture's line breaks the allowlist; empty when nothing does.
 * `kind` tells which file the line is from: a rollout (the default) or the
 * name index. Strings are checked by value too: only codes, fixture ids,
 * shifted times, Codex CLI's own tool names and the fixed values may
 * appear, and nothing that looks like a path in a home folder. A problem
 * names the field's path, never its value.
 * @param {unknown} record
 * @param {FixtureKind} [kind]
 * @returns {string[]}
 */
export function fixtureProblems(record, kind = 'rollout') {
  if (!isObject(record)) {
    return ['not an object'];
  }
  const problems =
    kind === 'index'
      ? fieldProblems(record, INDEX_RULES, '')
      : fieldProblems(
          record,
          {
            timestamp: isIso,
            ordinal: isCount,
            type: isCode,
            payload: objectOf(payloadRules(record.type)),
          },
          '',
        );
  if (HOME_PATH.test(JSON.stringify(record))) {
    problems.push('a home-folder path');
  }
  return problems;
}

/**
 * The JSON objects on the lines of `text`, how many lines were not one, and
 * whether the first line that is not blank was one.
 * @param {string} text
 */
function parseLines(text) {
  /** @type {Record<string, unknown>[]} */
  const records = [];
  let bad = 0;
  let firstIsRecord = false;
  for (const line of text.split('\n')) {
    if (line.trim() === '') {
      continue;
    }
    /** @type {unknown} */
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      value = undefined;
    }
    if (isObject(value)) {
      firstIsRecord ||= records.length === 0 && bad === 0;
      records.push(value);
    } else {
      bad += 1;
    }
  }
  return { records, bad, firstIsRecord };
}

/** @typedef {ReturnType<typeof parseLines>} ParsedLines */

/**
 * Whether a rollout starts as one must: its first line is a `session_meta`
 * with a thread id and a `timestamp` that can be read.
 * @param {ParsedLines} log
 */
function startsWithMeta({ records, firstIsRecord }) {
  const first = records[0];
  return (
    firstIsRecord &&
    first !== undefined &&
    first.type === SESSION_META &&
    isObject(first.payload) &&
    isId(first.payload.id) &&
    Number.isFinite(timeOf(first.timestamp))
  );
}

/**
 * The earliest of the times `values` that can be read, epoch ms; Infinity
 * when none can.
 * @param {Iterable<unknown>} values
 */
function earliestOf(values) {
  let earliest = Number.POSITIVE_INFINITY;
  for (const value of values) {
    const ms = timeOf(value);
    if (Number.isFinite(ms) && ms < earliest) {
      earliest = ms;
    }
  }
  return earliest;
}

/**
 * The times a rollout's `records` hold: every line's `timestamp`, and a
 * `session_meta`'s `payload.timestamp`.
 * @param {Record<string, unknown>[]} records
 */
function* rolloutTimes(records) {
  for (const record of records) {
    yield record.timestamp;
    if (record.type === SESSION_META && isObject(record.payload)) {
      yield record.payload.timestamp;
    }
  }
}

/**
 * Where the rollout whose de-identified first line is `first` goes, below
 * the output folder: its day's folder and its name, both from that line's
 * `timestamp` (UTC), the name also from its thread id.
 * @param {Record<string, unknown>} first
 */
function rolloutPathOf(first) {
  const at = String(first.timestamp);
  const id = isObject(first.payload) ? String(first.payload.id) : '';
  const [year, month, day] = [at.slice(0, 4), at.slice(5, 7), at.slice(8, 10)];
  const time = at.slice(11, 19).replaceAll(':', '-');
  return path.join(
    'sessions',
    year,
    month,
    day,
    `rollout-${year}-${month}-${day}T${time}-${id}.jsonl`,
  );
}

/**
 * An error's code (`ENOENT`), else its name; never its message, which may
 * hold a path.
 * @param {unknown} error
 */
function codeOf(error) {
  if (isObject(error) && typeof error.code === 'string') {
    return error.code;
  }
  return error instanceof Error ? error.name : typeof error;
}

const USAGE =
  'usage: node scripts/deidentify-codex.mjs --out <folder> [--index <session_index.jsonl>] <rollout-*.jsonl>...';

/**
 * The output folder, the name index and the rollouts `argv` names; null
 * when it is not as USAGE says.
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {{ out?: string; index?: string }} */
  const named = {};
  /** @type {string[]} */
  const inputs = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--out' || arg === '--index') {
      const key = arg === '--out' ? 'out' : 'index';
      const value = argv[i + 1];
      if (value === undefined || named[key] !== undefined) {
        return null;
      }
      named[key] = value;
      i += 1;
    } else if (arg.startsWith('--')) {
      return null;
    } else {
      inputs.push(arg);
    }
  }
  const { out, index } = named;
  return out === undefined || inputs.length === 0
    ? null
    : { out, index, inputs };
}

/**
 * `count` of `things`, for a count line.
 * @param {number} count
 * @param {string} things
 */
function counted(count, things) {
  return count > 0 ? `, ${count} ${things}` : '';
}

/** @param {string[]} argv */
function main(argv) {
  const args = parseArgs(argv);
  if (args === null) {
    console.error(USAGE);
    return 2;
  }
  const { out, index, inputs } = args;
  if (path.resolve(out).split(path.sep).includes('.codex')) {
    console.error('the output folder is in a .codex folder; nothing written');
    return 1;
  }

  /** @type {ParsedLines[]} */
  const logs = [];
  /** @type {ParsedLines | undefined} */
  let indexLog;
  let unreadable = 0;
  /**
   * @param {string} file
   * @param {string} what
   */
  const read = (file, what) => {
    try {
      return parseLines(readFileSync(file, 'utf8'));
    } catch (error) {
      unreadable += 1;
      console.error(`${what}: ${codeOf(error)}`);
      return undefined;
    }
  };
  inputs.forEach((file, n) => {
    const log = read(file, `input ${n + 1}`);
    if (log !== undefined) {
      logs.push(log);
    }
  });
  if (index !== undefined) {
    indexLog = read(index, 'name index');
  }
  if (unreadable > 0) {
    console.error(`${unreadable} files unreadable; nothing written`);
    return 1;
  }

  let unusable = 0;
  logs.forEach((log, n) => {
    if (!startsWithMeta(log)) {
      unusable += 1;
      console.error(
        `input ${n + 1}: its first line is not a session_meta with a thread id and a timestamp`,
      );
    }
  });
  if (unusable > 0) {
    console.error(`${unusable} inputs unusable; nothing written`);
    return 1;
  }

  // A first pass, for the thread ids alone: they tell which name index
  // lines are kept, and those lines' times count for the earliest one,
  // which the pass that writes needs from its start.
  const named = createRenumbering(FIXTURE_ORIGIN);
  for (const { records } of logs) {
    for (const record of records) {
      deidentifyRecord(record, named);
    }
  }
  const indexRecords = (indexLog?.records ?? []).filter(
    (record) => isId(record.id) && named.hasThread(record.id),
  );
  // Every rollout has a time that can be read: its first line's.
  const renumber = createRenumbering(
    Math.min(
      ...logs.map(({ records }) => earliestOf(rolloutTimes(records))),
      earliestOf(indexRecords.map((record) => record.updated_at)),
    ),
  );

  /** @type {{ file: string; kind: FixtureKind; lines: string[] }[]} */
  const outputs = logs.map(({ records }) => {
    const kept = records.map((record) => deidentifyRecord(record, renumber));
    return {
      file: path.join(out, rolloutPathOf(kept[0] ?? {})),
      kind: 'rollout',
      lines: kept.map((record) => JSON.stringify(record)),
    };
  });
  if (indexLog !== undefined) {
    outputs.push({
      file: path.join(out, 'session_index.jsonl'),
      kind: 'index',
      lines: indexRecords.map((record) =>
        JSON.stringify(deidentifyIndexRecord(record, renumber)),
      ),
    });
  }

  /**
   * How many problems of each kind.
   * @type {Map<string, number>}
   */
  const problems = new Map();
  const problem = (/** @type {string} */ what) => {
    problems.set(what, (problems.get(what) ?? 0) + 1);
  };
  /** @type {Set<string>} */
  const files = new Set();
  for (const { file, kind, lines } of outputs) {
    if (files.has(file)) {
      problem('two inputs give the same output file');
    }
    files.add(file);
    if (existsSync(file)) {
      problem('an output file is there already');
    }
    for (const line of lines) {
      for (const found of fixtureProblems(JSON.parse(line), kind)) {
        problem(`allowlist: ${found}`);
      }
    }
  }
  if (problems.size > 0) {
    let total = 0;
    for (const [what, count] of problems) {
      total += count;
      console.error(`${count} x ${what}`);
    }
    console.error(`${total} problems; nothing written`);
    return 1;
  }

  /** @type {string[]} */
  const written = [];
  try {
    for (const { file, lines } of outputs) {
      mkdirSync(path.dirname(file), { recursive: true });
      // `wx`: never over a file that is there.
      writeFileSync(file, lines.map((line) => `${line}\n`).join(''), {
        flag: 'wx',
      });
      written.push(file);
    }
  } catch (error) {
    for (const file of written) {
      rmSync(file, { force: true });
    }
    console.error(`cannot write (${codeOf(error)}); nothing written`);
    return 1;
  }

  const records = logs.reduce((sum, log) => sum + log.records.length, 0);
  const bad = logs.reduce((sum, log) => sum + log.bad, 0);
  console.log(
    `rollouts: ${logs.length} read, ${records} records${counted(bad, 'bad lines skipped')}`,
  );
  if (indexLog !== undefined) {
    console.log(
      `name index: ${indexLog.records.length} records read, ${indexRecords.length} kept${counted(indexLog.bad, 'bad lines skipped')}`,
    );
  }
  console.log(`files written: ${written.length}`);
  return 0;
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exitCode = main(process.argv.slice(2));
}
