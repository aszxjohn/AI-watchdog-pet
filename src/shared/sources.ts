import { z } from './zod-setup';

/**
 * Detection source codes (AD-5, AD-21): one per AI tool the stage reads, plus
 * `demo`. Each source has exactly one kind of native id, and a session's key
 * is `<source>:<native id>` (see `sessionKeySchema` in detection-events.ts):
 *
 * - `claude-code`: the session UUID, which is the transcript's file name
 *   (`~/.claude/projects/<cwd>/<id>.jsonl`, where `<cwd>` is the working
 *   directory encoded as a folder name: `/Users/me/proj` becomes
 *   `-Users-me-proj`). Subagent transcripts
 *   (`~/.claude/projects/<cwd>/<id>/subagents/*.jsonl`) belong to session
 *   `<id>`; the `sessionId` written inside records is not used. A status
 *   file whose `sessionId` matches no transcript UUID produces no events.
 * - `codex`: the session id in its rollout log
 *   (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 * - `gemini`: the session id in its chat log
 *   (`~/.gemini/tmp/<project>/chats/session-*.jsonl`).
 * - `cursor`: the transcript id
 *   (`~/.cursor/projects/<slug>/agent-transcripts/<id>/<id>.jsonl`).
 * - `copilot`: the session id in Copilot CLI's log (Epic 6).
 * - `demo`: the id the demo adapter gives each of its fake sessions.
 *
 * An adapter merges its probes so each session has one key; a new native id
 * (`/clear`, a new conversation) is a new session.
 */
export const SOURCE_CODES = [
  'claude-code',
  'codex',
  'gemini',
  'cursor',
  'copilot',
  'demo',
] as const;

export const sourceCodeSchema = z.enum(SOURCE_CODES);

export type SourceCode = z.infer<typeof sourceCodeSchema>;

/**
 * How much of a kind of fact a source's records show (AD-4): `exact` when
 * they say so (the session is waiting on the user, the turn ended), `none`
 * when they never do and main/detection/inference has to guess it.
 */
export type CapabilityLevel = 'exact' | 'none';

/** What a source's adapter can and cannot read (AD-4, AD-22). */
export interface SourceCapability {
  /** Whether its records show a tool call waiting for the user's approval. */
  readonly approval: CapabilityLevel;
  /** Whether its records show the AI asking the user a question. */
  readonly question: CapabilityLevel;
  /**
   * Whether its records show that a turn ended. With `none`, its adapter
   * sends `turn.reply` for a reply that may end the turn, and
   * main/detection/inference guesses the `turn.end` (Story 2.6).
   */
  readonly turnEnd: CapabilityLevel;
  /**
   * Tools that ask the user something by design, matched by exact
   * `toolName`. A long-running one is guessed to be a question, not an
   * approval.
   */
  readonly questionTools: readonly string[];
  /**
   * Tools that never wait on the user, matched by exact `toolName`: no
   * approval or question is guessed for them. Two kinds: tools that run
   * long by design (a subagent, a web search), and tools whose end is
   * known only once the source writes its next record (Cursor's `Read`,
   * `Glob`, `Grep`: written once the step is done, then nothing until the
   * model's next step). However long one stays open,
   * main/detection/inference guesses nothing for it: it stays `working`.
   */
  readonly noInferTools: readonly string[];
}

/** A frozen capability; the tool lists default to none. */
function capability({
  approval,
  question,
  turnEnd,
  questionTools = [],
  noInferTools = [],
}: {
  readonly approval: CapabilityLevel;
  readonly question: CapabilityLevel;
  readonly turnEnd: CapabilityLevel;
  readonly questionTools?: readonly string[];
  readonly noInferTools?: readonly string[];
}): SourceCapability {
  return Object.freeze({
    approval,
    question,
    turnEnd,
    questionTools: Object.freeze([...questionTools]),
    noInferTools: Object.freeze([...noInferTools]),
  });
}

/**
 * Each source's capability, from AD-4's table of what is known to be
 * unreadable. A `none` here is what main/detection/inference guesses at.
 * Every source but `gemini` writes when a turn ends.
 *
 * - `claude-code`: neither from its transcripts, which never say that a tool
 *   call waits for approval or that the AI waits for an answer. A session's
 *   status file does: while it can be read, its adapter makes both exact for
 *   that session (DetectionAdapter's capabilityOf). This entry is for a
 *   session without one. Its question tools are the two that
 *   wait on the user by design: `AskUserQuestion` asks a question,
 *   `ExitPlanMode` asks the user to accept a plan. Its no-guess tools run
 *   long by design: subagents (`Agent`, `Task`), workflows, web searches,
 *   monitors, background task output and scheduled wake-ups (the
 *   prototype's list, without `WebFetch`: its first fetch from a domain
 *   asks for approval, so a long one is guessed at like any other tool).
 * - `codex`: neither is written to its rollouts, which never hold an
 *   approval request or a question. The call of `request_user_input`, its
 *   question tool, is written before the user answers, so one open long
 *   enough is guessed to be a question. Its no-guess tools wait, but not on
 *   the user: `wait_agent` on a subagent, `sleep` on the clock. Its turn
 *   ends are written (`task_complete`, `turn_aborted`) (Story 2.5).
 * - `gemini`: neither is written to its chat log: `ask_user`, its question
 *   tool, is written only once the user has answered. Tool calls are
 *   written only once their whole batch has finished (so its adapter sees
 *   a call after the fact), and no turn end is written at all: the turn is
 *   guessed to end TURN_END_INFER_MS after a reply with nothing newer
 *   (Story 2.6).
 * - `cursor`: neither is written to its agent transcripts: a record is
 *   written per step, once the step is done, and the answer to
 *   `AskQuestion`, its question tool, is never written (the next record is
 *   the model's). Its turn ends are written (`turn_ended`). Its no-guess
 *   tools are the ones that ask for no approval and are often followed by
 *   more than approvalInferMs of the model's work before the next record:
 *   reading and searching (`Read`, `Glob`, `Grep`, `SearchConversations`,
 *   `GetMcpTools`, `WebSearch`), `UpdateCurrentStep` and subagents
 *   (`Task`). The others (`Shell`, `StrReplace`, `Write`, `CallMcpTool`,
 *   `WebFetch`, ...) may ask for approval and are guessed at (Story 2.7).
 * - `copilot`: questions are not written. Question tools come with its
 *   adapter (Epic 6).
 * - `demo`: the demo adapter emits every request itself.
 */
export const SOURCE_CAPABILITIES: Readonly<
  Record<SourceCode, SourceCapability>
> = Object.freeze({
  'claude-code': capability({
    approval: 'none',
    question: 'none',
    turnEnd: 'exact',
    questionTools: ['AskUserQuestion', 'ExitPlanMode'],
    noInferTools: [
      'Agent',
      'Task',
      'Workflow',
      'WebSearch',
      'Monitor',
      'TaskOutput',
      'ScheduleWakeup',
    ],
  }),
  codex: capability({
    approval: 'none',
    question: 'none',
    turnEnd: 'exact',
    questionTools: ['request_user_input'],
    noInferTools: ['wait_agent', 'sleep'],
  }),
  gemini: capability({
    approval: 'none',
    question: 'none',
    turnEnd: 'none',
    questionTools: ['ask_user'],
  }),
  cursor: capability({
    approval: 'none',
    question: 'none',
    turnEnd: 'exact',
    questionTools: ['AskQuestion'],
    noInferTools: [
      'Read',
      'Glob',
      'Grep',
      'SearchConversations',
      'GetMcpTools',
      'WebSearch',
      'UpdateCurrentStep',
      'Task',
    ],
  }),
  copilot: capability({
    approval: 'exact',
    question: 'none',
    turnEnd: 'exact',
  }),
  demo: capability({ approval: 'exact', question: 'exact', turnEnd: 'exact' }),
});

/**
 * Display names of the sources, defined only here. Code compares source
 * codes; these strings are for the display layer only.
 */
export const SOURCE_DISPLAY_NAMES: Readonly<Record<SourceCode, string>> =
  Object.freeze({
    'claude-code': 'Claude Code',
    codex: 'Codex CLI',
    gemini: 'Gemini CLI',
    cursor: 'Cursor',
    copilot: 'Copilot CLI',
    demo: '示範',
  });

/**
 * What demo mode (the `demo` source's adapter) is called wherever the user
 * turns it on: the tray menu and the panel's hint.
 */
export const DEMO_MODE_LABEL = '示範模式';

/**
 * How a running adapter is doing (AD-21), published by main/detection in
 * StageView's `adapters` section:
 *
 * - `ok`: it reads what it should;
 * - `degraded`: it runs but reads less than it should (records it cannot
 *   parse, a status file it cannot use), and fills in what it can;
 * - `missing`: the AI tool's records are not where they should be.
 */
export const ADAPTER_HEALTH_CODES = ['ok', 'degraded', 'missing'] as const;

export const adapterHealthSchema = z.enum(ADAPTER_HEALTH_CODES);

export type AdapterHealth = z.infer<typeof adapterHealthSchema>;

/** Chinese display names of the health codes, defined only here. */
export const ADAPTER_HEALTH_DISPLAY_NAMES: Readonly<
  Record<AdapterHealth, string>
> = Object.freeze({
  ok: '正常',
  degraded: '部分可用',
  missing: '找不到',
});
