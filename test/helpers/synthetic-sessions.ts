/**
 * Synthetic sessions of the AI tools, written here (no real transcript)
 * into a HOME a test owns, as each tool's adapter reads them: Claude Code's
 * transcripts and status files, Gemini CLI's chat logs and Cursor's
 * transcripts. For tests that run the adapters on real files: on a fake
 * clock (test/main/nfr1-latency.test.ts) and in real Electron
 * (test/e2e/nfr1-latency.spec.ts). Node built-ins only, so vitest and
 * Playwright both load it.
 *
 * A session is made with one prompt, then goes step by step. Each step is
 * one line appended in one write, and ends in a state the tool's records
 * say for certain (STEP_STATES):
 *
 * | step         | Claude Code               | Gemini CLI                        | Cursor                        |
 * | ------------ | ------------------------- | --------------------------------- | ----------------------------- |
 * | `prompt`     | a `user` record           | a `user` message                  | a `user` message              |
 * | `tool-start` | a `tool_use` block        | a `gemini` message, still empty   | a `tool_use` part             |
 * | `tool-end`   | its `tool_result`         | that message again, its toolCalls | an `assistant` message, text  |
 * | `turn-end`   | `stop_reason: 'end_turn'` | the `info` of a cancelled request | `turn_ended`, `success`       |
 *
 * Gemini CLI's records do not say when a turn ends, but for a request the
 * user cancels; main/detection guesses the others, which is no certain
 * change.
 *
 * A session's name on the panel is its project's: the last part of a
 * Claude Code record's `cwd`, a Gemini CLI project folder's name, and a
 * Cursor project folder's name (no folder on this machine is named after
 * it, so it stays as it is).
 *
 * Nothing is written into the real home folder: the functions that write
 * throw when handed it.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionKey } from '../../src/shared/detection-events';

/** The sources a synthetic session can be of. */
export type SyntheticSource = 'claude-code' | 'gemini' | 'cursor';

/** What a synthetic session does next (see the module comment). */
export type SyntheticStep = 'prompt' | 'tool-start' | 'tool-end' | 'turn-end';

/** The state each step ends in, read (`exact`), not guessed. */
export const STEP_STATES = Object.freeze({
  prompt: 'thinking',
  'tool-start': 'working',
  'tool-end': 'thinking',
  'turn-end': 'done',
} as const satisfies Record<SyntheticStep, string>);

/** When something is written. */
export interface WriteOptions {
  /**
   * The time the record carries, epoch ms (default: now). Given, the
   * file's modification time is set to it too: a Cursor record carries no
   * time of its own, and a test on a fake clock dates its files by that
   * clock.
   */
  readonly at?: number;
}

/** A synthetic session's record file. */
export interface SyntheticLog {
  readonly source: SyntheticSource;
  /** Its key as main/detection makes it. */
  readonly sessionKey: SessionKey;
  /** The name the panel shows for it: its project's. */
  readonly name: string;
  readonly file: string;
  /**
   * Appends the record of `step`. `tool-end` ends the tool call the last
   * `tool-start` began; it throws when none is open.
   */
  append(step: SyntheticStep, options?: WriteOptions): void;
}

/** The folders the adapters read under a HOME. */
export interface RecordRoots {
  /** `~/.claude/projects`. */
  readonly claudeProjects: string;
  /** `~/.claude/sessions`. */
  readonly claudeSessions: string;
  /** `~/.gemini/tmp`. */
  readonly geminiTmp: string;
  /** `~/.cursor/projects`. */
  readonly cursorProjects: string;
}

/** Where the adapters read under `home` (nothing is made). */
export function recordRootsOf(home: string): RecordRoots {
  return {
    claudeProjects: path.join(home, '.claude', 'projects'),
    claudeSessions: path.join(home, '.claude', 'sessions'),
    geminiTmp: path.join(home, '.gemini', 'tmp'),
    cursorProjects: path.join(home, '.cursor', 'projects'),
  };
}

/**
 * Throws when `home` is the real home folder, where the AI tools keep
 * their real records: synthetic ones go into a HOME a test made.
 */
function refuseRealHome(home: string): void {
  if (path.relative(os.homedir(), home) === '') {
    throw new Error('synthetic session: not in the real home folder');
  }
}

/**
 * Makes the four record folders under `home`. An adapter whose folder is
 * not there when it starts looks for it again only every
 * RECORDS_FOLDER_RECHECK_MS, so they are made before the app starts.
 */
export function makeRecordRoots(home: string): RecordRoots {
  refuseRealHome(home);
  const roots = recordRootsOf(home);
  for (const folder of Object.values(roots)) {
    fs.mkdirSync(folder, { recursive: true });
  }
  return roots;
}

/** A project's name: also a folder's, and a Cursor slug. */
const PROJECT = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** When `options` dates a write, epoch ms. */
function timeOf(options: WriteOptions | undefined): number {
  return options?.at ?? Date.now();
}

/** Sets `file`'s modification time when `options` gives a time. */
function stamp(file: string, options: WriteOptions | undefined): void {
  if (options?.at !== undefined) {
    const when = new Date(options.at);
    fs.utimesSync(file, when, when);
  }
}

/** `records` as JSON Lines. */
function linesOf(records: readonly unknown[]): string {
  return records.map((record) => `${JSON.stringify(record)}\n`).join('');
}

/** What a source's records are, step by step. */
interface Recorder {
  /** The lines a new file starts with: a first prompt, at `at`. */
  first(at: number): unknown[];
  /** The record of `step`, at `at`. */
  next(step: SyntheticStep, at: number): unknown;
}

function noToolOpen(): Error {
  return new Error('synthetic session: tool-end with no tool call open');
}

/** Claude Code's transcript records for session `sessionId` in `cwd`. */
function claudeRecorder(sessionId: string, cwd: string): Recorder {
  let openTool: string | null = null;
  const record = (
    type: 'user' | 'assistant',
    at: number,
    message: Record<string, unknown>,
  ) => ({
    type,
    uuid: randomUUID(),
    sessionId,
    cwd,
    timestamp: new Date(at).toISOString(),
    message: { role: type, ...message },
  });
  const next = (step: SyntheticStep, at: number): unknown => {
    switch (step) {
      case 'prompt':
        return record('user', at, { content: 'synthetic prompt' });
      case 'tool-start':
        openTool = randomUUID();
        return record('assistant', at, {
          content: [
            { type: 'tool_use', id: openTool, name: 'Bash', input: {} },
          ],
          stop_reason: 'tool_use',
        });
      case 'tool-end': {
        if (openTool === null) {
          throw noToolOpen();
        }
        const toolUseId = openTool;
        openTool = null;
        return record('user', at, {
          content: [
            { type: 'tool_result', tool_use_id: toolUseId, content: 'done' },
          ],
        });
      }
      case 'turn-end':
        openTool = null;
        return record('assistant', at, {
          content: [{ type: 'text', text: 'synthetic answer' }],
          stop_reason: 'end_turn',
        });
    }
  };
  return { first: (at) => [next('prompt', at)], next };
}

/** Gemini CLI's chat log records for session `sessionId`. */
function geminiRecorder(sessionId: string): Recorder {
  /** The `gemini` message whose tool calls are not written yet. */
  let openMessage: { id: string; timestamp: string } | null = null;
  let calls = 0;
  const next = (step: SyntheticStep, at: number): unknown => {
    const timestamp = new Date(at).toISOString();
    switch (step) {
      case 'prompt':
        return {
          type: 'user',
          id: randomUUID(),
          timestamp,
          content: [{ text: 'synthetic prompt' }],
        };
      case 'tool-start':
        openMessage = { id: randomUUID(), timestamp };
        return { type: 'gemini', ...openMessage, content: '' };
      case 'tool-end': {
        if (openMessage === null) {
          throw noToolOpen();
        }
        // The message again, as it was written first; only its tool calls
        // carry the later time.
        const message = openMessage;
        openMessage = null;
        calls += 1;
        return {
          type: 'gemini',
          ...message,
          content: '',
          toolCalls: [
            {
              id: `synthetic_call_${calls}`,
              name: 'run_shell_command',
              status: 'success',
              timestamp,
            },
          ],
        };
      }
      case 'turn-end':
        openMessage = null;
        return {
          type: 'info',
          id: randomUUID(),
          timestamp,
          content: 'Request cancelled.',
        };
    }
  };
  return {
    first(at) {
      const started = new Date(at).toISOString();
      return [
        {
          sessionId,
          projectHash: '0'.repeat(64),
          startTime: started,
          lastUpdated: started,
          kind: 'main',
        },
        next('prompt', at),
      ];
    },
    next,
  };
}

/** Cursor's transcript records (they carry no id and no time). */
function cursorRecorder(): Recorder {
  let toolOpen = false;
  const message = (
    role: 'user' | 'assistant',
    content: readonly unknown[],
  ) => ({
    role,
    message: { content },
  });
  const next = (step: SyntheticStep): unknown => {
    switch (step) {
      case 'prompt':
        return message('user', [{ type: 'text', text: 'synthetic prompt' }]);
      case 'tool-start':
        toolOpen = true;
        return message('assistant', [
          { type: 'text', text: 'synthetic step' },
          { type: 'tool_use', name: 'Shell', input: {} },
        ]);
      case 'tool-end':
        if (!toolOpen) {
          throw noToolOpen();
        }
        toolOpen = false;
        return message('assistant', [
          { type: 'text', text: 'synthetic step done' },
        ]);
      case 'turn-end':
        toolOpen = false;
        return { type: 'turn_ended', status: 'success' };
    }
  };
  return { first: () => [next('prompt')], next };
}

/**
 * Makes a new session of `source` in project `project` (letters, digits
 * and `-`) under `home`: its record file, with one prompt, so it is
 * `thinking`. The project's folder is made when it is not there.
 */
export function createSyntheticLog(
  home: string,
  source: SyntheticSource,
  project: string,
  options?: WriteOptions,
): SyntheticLog {
  if (!PROJECT.test(project)) {
    throw new Error('synthetic session: a project is letters, digits and -');
  }
  refuseRealHome(home);
  const roots = recordRootsOf(home);
  const sessionId = randomUUID();
  const at = timeOf(options);
  let file: string;
  let recorder: Recorder;
  switch (source) {
    case 'claude-code':
      file = path.join(
        roots.claudeProjects,
        `-${project}`,
        `${sessionId}.jsonl`,
      );
      recorder = claudeRecorder(sessionId, path.join(home, project));
      break;
    case 'gemini': {
      // As Gemini CLI names them: the start, to the minute, and the id's
      // first part.
      const minute = new Date(at).toISOString().slice(0, 16).replace(':', '-');
      file = path.join(
        roots.geminiTmp,
        project,
        'chats',
        `session-${minute}-${sessionId.slice(0, 8)}.jsonl`,
      );
      recorder = geminiRecorder(sessionId);
      break;
    }
    case 'cursor':
      file = path.join(
        roots.cursorProjects,
        project,
        'agent-transcripts',
        sessionId,
        `${sessionId}.jsonl`,
      );
      recorder = cursorRecorder();
      break;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, linesOf(recorder.first(at)));
  stamp(file, options);
  return {
    source,
    sessionKey: `${source}:${sessionId}`,
    name: project,
    file,
    append(step, appendOptions) {
      const record = recorder.next(step, timeOf(appendOptions));
      fs.appendFileSync(file, linesOf([record]));
      stamp(file, appendOptions);
    },
  };
}

/** What a Claude Code status file says of its session. */
export interface SyntheticStatus {
  readonly status: 'busy' | 'idle' | 'waiting';
  /** Why it is `waiting`, in Claude Code's words. */
  readonly waitingFor?: string;
}

/**
 * Writes `<home>/.claude/sessions/<pid>.json`, the status file process
 * `pid` would keep for the Claude Code session `sessionKey`, updated at
 * the write's time.
 */
export function writeStatusFile(
  home: string,
  sessionKey: SessionKey,
  pid: number,
  status: SyntheticStatus,
  options?: WriteOptions,
): void {
  const prefix = 'claude-code:';
  if (!sessionKey.startsWith(prefix)) {
    throw new Error('synthetic session: only Claude Code has status files');
  }
  refuseRealHome(home);
  const { claudeSessions } = recordRootsOf(home);
  fs.mkdirSync(claudeSessions, { recursive: true });
  const file = path.join(claudeSessions, `${pid}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify({
      pid,
      sessionId: sessionKey.slice(prefix.length),
      ...status,
      statusUpdatedAt: timeOf(options),
    }),
  );
  stamp(file, options);
}
