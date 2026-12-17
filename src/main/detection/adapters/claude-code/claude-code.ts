/**
 * main/detection/adapters/claude-code: the Claude Code adapter, transcript
 * half (Story 2.4). It reads the transcripts under Claude Code's projects
 * folder (`~/.claude/projects`, injected as `root`) and translates their
 * records into shared events (./translate). Status files are the second
 * half of the story; until then approvals and questions are guessed
 * (SOURCE_CAPABILITIES).
 *
 * Following the transcripts (replay at start, reading changes, watching,
 * health, the folder going away and coming back) is the shared JSON Lines
 * adapter's (../jsonl/log-adapter; Story 2.6). What is Claude Code's own
 * is here:
 *
 * - which files are transcripts and which session each belongs to, and
 *   which paths the watcher follows (./paths);
 * - the initial scan: every session's transcript, then every subagent's
 *   (replayed after the sessions, so a subagent's session has been read);
 * - the translation of a record, and the display name sent again after a
 *   read of a session's own transcript (./translate);
 * - a subagent's records count only once its session's own transcript has
 *   been read; until then they are skipped (../jsonl/subagents).
 *
 * Read-only: it opens only the transcripts ./paths names, to read. The log
 * gets codes and counts only, never a path or a record's content.
 */
import { makeSessionKey } from '../../../../shared/detection-events';
import type { DetectionAdapter } from '../../adapter';
import { createJsonlLogAdapter } from '../jsonl/log-adapter';
import type { TranscriptFs } from '../jsonl/read';
import type { ListFolder, ScanGroup } from '../jsonl/source';
import {
  createSubagentGate,
  scanProjects,
  transcriptsIn,
} from '../jsonl/subagents';
import type { WatchTranscripts } from '../jsonl/watcher';
import {
  isSessionFolder,
  isSessionTranscript,
  isSubagentTranscript,
  shouldWatch,
  subagentsFolder,
  transcriptAt,
  WATCH_DEPTH,
} from './paths';
import {
  currentNameEvent,
  NEW_TRANSCRIPT,
  type Transcript,
  type TranscriptState,
  translateRecord,
} from './translate';

const SOURCE = 'claude-code';

export interface ClaudeCodeAdapterOptions {
  /** Claude Code's projects folder: `~/.claude/projects`. */
  readonly root: string;
  /** The file system, read-only (default node:fs). */
  readonly fs?: TranscriptFs;
  /** Starts the watcher (default chokidar). */
  readonly watch?: WatchTranscripts;
}

/** What transcript `file` under `root` is; null when it is none. */
function locate(root: string, file: string): Transcript | null {
  const where = transcriptAt(root, file);
  if (where === null) {
    return null;
  }
  const sessionKey = makeSessionKey(SOURCE, where.sessionId);
  return sessionKey === null ? null : { kind: where.kind, sessionKey };
}

/**
 * Every transcript under the projects folder `root`: sessions' first, then
 * subagents'.
 */
function scan(root: string, list: ListFolder): readonly ScanGroup[] {
  return scanProjects(root, list, (project, open) => {
    const entries = open(project.fullPath);
    return {
      sessions: transcriptsIn(entries, isSessionTranscript),
      subagents: entries.folders
        .filter(({ name }) => isSessionFolder(name))
        .flatMap(({ fullPath }) =>
          transcriptsIn(open(subagentsFolder(fullPath)), isSubagentTranscript),
        ),
    };
  });
}

export function createClaudeCodeAdapter({
  root,
  fs,
  watch,
}: ClaudeCodeAdapterOptions): DetectionAdapter {
  return createJsonlLogAdapter<Transcript, TranscriptState>({
    source: SOURCE,
    logPrefix: SOURCE,
    root,
    rootName: 'projects folder',
    fs,
    watch,
    watchDepth: WATCH_DEPTH,
    locate,
    follow: shouldWatch,
    scan,
    initialState: NEW_TRANSCRIPT,
    translate: translateRecord,
    nameEvent: currentNameEvent,
    gate: createSubagentGate(
      ({ kind, sessionKey }) => (kind === 'subagent' ? sessionKey : null),
      ({ kind, sessionKey }, { started }) =>
        kind === 'main' && started ? sessionKey : null,
    ),
  });
}
