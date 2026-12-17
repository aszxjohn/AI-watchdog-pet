/**
 * main/detection/adapters/jsonl/subagents: for the sources whose subagents
 * write transcripts of their own, next to their session's (shared since the
 * Epic 2 cleanup, B7): the initial scan in two groups, sessions then
 * subagents (so a subagent's session has been read when the subagent's turn
 * comes), and the gate that skips a subagent's transcript until its session
 * has started in a transcript read. Where the transcripts are below a
 * project's folder is each source's own.
 */
import path from 'node:path';
import type { SessionKey } from '../../../../shared/detection-events';
import type { ListFolder, ReadGate, ScanGroup } from './source';

/** A file or folder in a listed folder. */
export interface Entry {
  readonly name: string;
  readonly fullPath: string;
}

/** What a listed folder holds (neither has its symbolic links). */
export interface FolderEntries {
  readonly files: readonly Entry[];
  readonly folders: readonly Entry[];
}

/** The transcripts below one project's folder. */
export interface ProjectTranscripts {
  readonly sessions: readonly string[];
  readonly subagents: readonly string[];
}

function entriesOf(list: ListFolder, dir: string): FolderEntries {
  const files: Entry[] = [];
  const folders: Entry[] = [];
  for (const entry of list(dir)) {
    const found = { name: entry.name, fullPath: path.join(dir, entry.name) };
    if (entry.isFile()) {
      files.push(found);
    } else if (entry.isDirectory()) {
      folders.push(found);
    }
  }
  return { files, folders };
}

/** The paths of the `files` whose name `isTranscript` accepts. */
export function transcriptsIn(
  { files }: FolderEntries,
  isTranscript: (name: string) => boolean,
): string[] {
  return files
    .filter(({ name }) => isTranscript(name))
    .map(({ fullPath }) => fullPath);
}

/**
 * Every transcript under `root`, which holds one folder per project:
 * sessions' first, then subagents'. `inProject` finds those of one project;
 * it lists a folder with `open`, which never throws.
 */
export function scanProjects(
  root: string,
  list: ListFolder,
  inProject: (
    project: Entry,
    open: (dir: string) => FolderEntries,
  ) => ProjectTranscripts,
): readonly ScanGroup[] {
  const open = (dir: string) => entriesOf(list, dir);
  const projects = open(root).folders.map((project) =>
    inProject(project, open),
  );
  return [
    { label: 'sessions', files: projects.flatMap(({ sessions }) => sessions) },
    {
      label: 'subagents',
      files: projects.flatMap(({ subagents }) => subagents),
    },
  ];
}

/**
 * Lets a subagent's transcript through once its parent session has started
 * in a transcript read (or the subagent's is followed already); every other
 * transcript always.
 *
 * - `parentOf`: the parent session of transcript `where`; null when it is
 *   not a subagent's.
 * - `startedBy`: the session that a read of `where`, which left it in
 *   `state`, shows started; null when none.
 */
export function createSubagentGate<Where, State>(
  parentOf: (where: Where) => SessionKey | null,
  startedBy: (where: Where, state: State) => SessionKey | null,
): ReadGate<Where, State> {
  const started = new Set<SessionKey>();
  return {
    allows(where, tracked) {
      const parent = parentOf(where);
      return parent === null || tracked || started.has(parent);
    },
    read(where, state) {
      const session = startedBy(where, state);
      if (session !== null) {
        started.add(session);
      }
    },
    reset() {
      started.clear();
    },
  };
}
