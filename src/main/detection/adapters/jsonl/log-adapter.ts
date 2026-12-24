/**
 * main/detection/adapters/jsonl/log-adapter: the part of an adapter that
 * follows an AI tool's transcripts, JSON Lines files the tool appends
 * records to, under one records folder (Story 2.4; shared since Story
 * 2.6). This file is its life: watching the folder, when to replay and
 * read, and handing what came of it to main/detection. The rest is beside
 * it: what the source hands in as its own (./source), reading a transcript
 * (./reader; which parts: ./read-plan), reading it once more a moment later
 * (./trailing-reads) and the health (./health).
 *
 * Read-only: it writes nothing, runs nothing and connects to nothing.
 *
 * - Start: with no records folder, health `missing` and `sync.ready` at
 *   once. Otherwise the folder (symbolic links resolved) is watched, and
 *   health is `ok` once the watcher started. When its initial scan is
 *   done, the adapter replays every transcript the source's scan found
 *   that was modified within discoveryWindowMs (the last REPLAY_TAIL_BYTES
 *   of each, events marked `replay: true`; group by group, in the scan's
 *   order), then sends `sync.ready`.
 * - While the folder is missing (at start, or removed while running: the
 *   watcher is closed then), the adapter checks for it every
 *   RECORDS_FOLDER_RECHECK_MS; once it is there, it is watched and replayed
 *   as at start (no second `sync.ready`).
 * - Then, each time a transcript changes, it reads what is new in it.
 * - A watcher that reports an error makes the health `degraded`, and may
 *   have gone deaf to part of the folder. It is kept for
 *   RECORDS_FOLDER_RECHECK_MS, then replaced (Epic 2 close-out F5); so is
 *   one that cannot start, or fails in its turn. What was missed is read
 *   each time, before the new watcher starts: it may never be ready
 *   (chokidar's scan that fails for too many open files reports the error,
 *   and then no `ready`). It is read once more when the new one's scan is
 *   done, and health is back then unless that one failed too. How far each
 *   transcript was read is kept, so it is all live, and nothing twice. Only
 *   when the first replay was not done yet is that done instead.
 * - Everything one read produced reaches main/detection in one emit, with
 *   the health when it changed.
 * - It never ends a session itself: it sends no `session.end` of its own
 *   (a session ends when main/detection/sessions expires it, when a
 *   source's translation reads one ending in its records, or when the
 *   source's own adapter around this one knows it did).
 *
 * The log gets codes and counts only, never a path or a record's content.
 */
import nodeFs from 'node:fs';
import path from 'node:path';
import { RECORDS_FOLDER_RECHECK_MS } from '../../../../shared/constants';
import type { AdapterOutput } from '../../../../shared/detection-events';
import type { AdapterHealth } from '../../../../shared/sources';
import { type ConsoleLevel, errorCode } from '../../../log/run-log';
import type { AdapterContext, DetectionAdapter } from '../../adapter';
import { createHealthTracker } from './health';
import { realFolder } from './read';
import { createTranscriptReader } from './reader';
import type { JsonlLogAdapterOptions } from './source';
import { createAdapterLog, createCallSource } from './source-calls';
import { createTrailingReads } from './trailing-reads';
import { createCurrentWatcher, watchWithChokidar } from './watcher';

export function createJsonlLogAdapter<Where extends object, State>(
  options: JsonlLogAdapterOptions<Where, State>,
): DetectionAdapter {
  const {
    source,
    logPrefix,
    root,
    rootName,
    fs = nodeFs,
    watch = watchWithChokidar,
    watchDepth,
    follow,
  } = options;
  let context: AdapterContext | undefined;
  /** The records folder with symbolic links resolved, once watched. */
  let watchedRoot = root;
  let recheck: { readonly handle: unknown } | undefined;
  let stopped = false;
  /** `sync.ready` was sent (once per run). */
  let synced = false;
  /** The folder's initial scan and replay are done. */
  let replayed = false;
  /** The health main/detection last heard. */
  let reported: AdapterHealth | undefined;

  const log = createAdapterLog(logPrefix);
  const callSource = createCallSource(log);
  const health = createHealthTracker(log);
  const reader = createTranscriptReader(options, {
    fs,
    root: () => watchedRoot,
    recent,
    health,
    deliver,
    log,
    callSource,
  });
  const trailing = createTrailingReads(
    guarded('a trailing read', (file) => {
      reader.read(file, 'change');
    }),
  );
  const watcher = createCurrentWatcher(watch, (error) => {
    log(`closing the watcher failed (${errorCode(error)})`, 'warn');
  });

  /** Hands `outputs` and any health change to main/detection, once. */
  function deliver(outputs: readonly AdapterOutput[]): void {
    if (context === undefined || stopped) {
      return;
    }
    const now = health.current();
    const healthChanged = now !== reported;
    if (outputs.length === 0 && !healthChanged) {
      return;
    }
    reported = now;
    context.emit(outputs, healthChanged ? now : undefined);
  }

  /** Whether a file modified at `mtimeMs` is within the discovery window. */
  function recent(mtimeMs: number): boolean {
    if (context === undefined) {
      return false;
    }
    return context.wallNow() - mtimeMs <= context.timings().discoveryWindowMs;
  }

  /** Sends `sync.ready`, once per run. */
  function sync(): void {
    if (!synced) {
      synced = true;
      deliver([{ type: 'sync.ready', source }]);
    }
  }

  /**
   * The scan and replay of the folder, then `sync.ready`; once that was
   * done, reads what changed while no watcher told of it.
   */
  function readFolder(): void {
    if (stopped || context === undefined) {
      return;
    }
    if (replayed) {
      for (const file of reader.scanChanged()) {
        reader.read(file, 'change');
      }
      return;
    }
    replayed = true;
    const groups = reader.scanRecent();
    let count = 0;
    for (const { files } of groups) {
      for (const file of files) {
        if (!reader.follows(file)) {
          reader.read(file, 'initial-replay');
          if (reader.follows(file)) {
            count += 1;
          }
        }
      }
    }
    const counts = [
      groups.map(({ label, files }) => `${files.length} ${label}`).join(', '),
      `${reader.existedCount()} transcripts in all`,
    ]
      .filter((part) => part !== '')
      .join('; ');
    log(
      `replayed ${count} transcripts modified within the discovery window (${counts})${synced ? '' : '; sync.ready'}`,
    );
    sync();
  }

  /**
   * `run` as a callback of the watcher or a timer, which it must not throw
   * into; nothing runs once stopped.
   */
  function guarded<A extends unknown[]>(
    what: string,
    run: (...args: A) => void,
  ): (...args: A) => void {
    return (...args) => {
      if (stopped) {
        return;
      }
      try {
        run(...args);
      } catch (error) {
        log(`${what} failed (${errorCode(error)})`, 'error');
      }
    };
  }

  /**
   * Forgets every transcript (the folder is gone or another one, or the
   * adapter stops): what is found next is replayed as at start.
   */
  function forgetAll(): void {
    trailing.cancelAll();
    reader.forgetAll();
    replayed = false;
  }

  /**
   * Begins again after RECORDS_FOLDER_RECHECK_MS: for a folder missing, or a
   * watcher that failed. One timer for both; one already set is kept.
   */
  function armRecheck(): void {
    if (stopped || context === undefined || recheck !== undefined) {
      return;
    }
    recheck = {
      handle: context.setTimer(
        guarded(`checking for the ${rootName}`, () => {
          recheck = undefined;
          begin();
        }),
        RECORDS_FOLDER_RECHECK_MS,
      ),
    };
  }

  /**
   * The watcher failed to start, or reported an error: health degraded, and
   * a new one is started later. Logged once until one works.
   */
  function watchFailed(message: string, level: ConsoleLevel): void {
    if (health.watchFailed()) {
      log(message, level);
    }
    armRecheck();
  }

  /** There is no records folder: health missing, and checks again later. */
  function reportMissing(): void {
    if (health.current() !== 'missing' || !synced) {
      log(
        `no ${rootName}; health missing, checking for it again later`,
        'warn',
      );
    }
    health.rootMissing();
    sync();
    deliver([]);
    armRecheck();
  }

  /**
   * Watches the records folder if it is there, in place of the watcher so
   * far (and reads it once the new one's scan is done, and before that when
   * the one so far failed); otherwise reports it missing and checks again
   * later.
   */
  function begin(): void {
    if (stopped || context === undefined) {
      return;
    }
    const real = realFolder(fs, root);
    if (real === null) {
      // A watcher that failed may not have told.
      watcher.close();
      forgetAll();
      reportMissing();
      return;
    }
    const again = synced;
    /** A watcher failed: not at start, nor for a folder that was missing. */
    const replacing = health.current() === 'degraded';
    health.rootFound();
    if (replayed && real !== watchedRoot) {
      // A symbolic link that leads elsewhere now: another folder.
      forgetAll();
    }
    watchedRoot = real;
    trailing.cancelAll();
    if (replacing) {
      // Now: the new watcher may never be ready.
      guarded('reading what was missed', readFolder)();
    }
    health.watchStarting();
    const changed = guarded('reading a change', (file: string) => {
      if (replayed && context !== undefined) {
        reader.read(file, 'change');
        trailing.arm(context, file);
      }
    });
    try {
      watcher.replace(
        real,
        {
          depth: watchDepth,
          follow: (entry, stats) =>
            callSource(
              'follow',
              () => follow(real, entry, stats, recent),
              false,
              'not following that path',
            ),
        },
        {
          ready: guarded('the initial replay', () => {
            if (health.watchReady()) {
              log(`watching the ${rootName} works again`);
            }
            readFolder();
            deliver([]);
          }),
          added: changed,
          changed,
          removed: guarded('forgetting a transcript', (file) => {
            reader.forget(file);
          }),
          folderRemoved: guarded(`the ${rootName} going away`, (dir) => {
            if (path.relative(real, dir) !== '') {
              return;
            }
            watcher.close();
            health.rootMissing();
            forgetAll();
            log(`the ${rootName} went away; health missing`, 'warn');
            deliver([]);
            armRecheck();
          }),
          failed: guarded('a watcher error', (error) => {
            watchFailed(
              `watcher error (${errorCode(error)}); health degraded, watching anew later`,
              'warn',
            );
            deliver([]);
          }),
        },
      );
    } catch (error) {
      // Without a watcher, only what is there now can be read: degraded.
      watchFailed(
        `cannot watch the ${rootName} (${errorCode(error)}); health degraded, reading it without updates and trying again later`,
        'error',
      );
      if (!replacing) {
        // (When replacing one, it was read just now.)
        readFolder();
      }
      deliver([]);
      return;
    }
    if (!replacing) {
      log(
        again
          ? `the ${rootName} is there again; watching it`
          : `started; watching the ${rootName}`,
      );
    }
    deliver([]);
  }

  return {
    source,

    start(adapterContext) {
      if (context !== undefined || stopped) {
        return;
      }
      context = adapterContext;
      begin();
    },

    stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      if (recheck !== undefined) {
        context?.clearTimer(recheck.handle);
        recheck = undefined;
      }
      forgetAll();
      watcher.close();
      log('stopped');
    },
  };
}
