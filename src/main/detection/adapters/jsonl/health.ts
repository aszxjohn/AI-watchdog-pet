/**
 * main/detection/adapters/jsonl/health: the health of an adapter that
 * follows transcripts, and what it is made of. `missing` while there is no
 * records folder; otherwise `degraded` while the last
 * BAD_LINE_STREAK_DEGRADED lines read (across transcripts) were all bad, or
 * once the watcher failed to start or reported an error; otherwise `ok`.
 * Bad lines are skipped and counted, never thrown on; the next good record
 * ends the streak.
 *
 * A watcher that failed may have gone deaf, so it is never taken to work
 * again by itself: only a later one is, once its initial scan is done and
 * it reported no error until then (Epic 2 close-out F5).
 *
 * It only keeps the health: ./log-adapter reports it to main/detection.
 */
import { BAD_LINE_STREAK_DEGRADED } from '../../../../shared/constants';
import type { AdapterHealth } from '../../../../shared/sources';
import type { AdapterLog } from './source-calls';

export interface HealthTracker {
  /** The health now. */
  current(): AdapterHealth;
  /**
   * There is no records folder. A watcher failure from before is over: the
   * folder is watched as at start once it is back.
   */
  rootMissing(): void;
  /** The records folder is there. */
  rootFound(): void;
  /** A new watcher is about to start. */
  watchStarting(): void;
  /**
   * The watcher failed to start, or reported an error. Whether that is
   * news: false while no watcher has worked since the last failure (and the
   * folder was there).
   */
  watchFailed(): boolean;
  /**
   * The watcher's initial scan is done. Whether watching works again: an
   * earlier one failed, this one did not.
   */
  watchReady(): boolean;
  /** A line was read that is not a usable record. */
  badLine(): void;
  /** A record was read and translated. */
  goodRecord(): void;
}

export function createHealthTracker(log: AdapterLog): HealthTracker {
  let missing = false;
  /** A watcher failed, and none has worked since. */
  let watcherFailed = false;
  /** The current watcher failed. */
  let currentFailed = false;
  let badStreak = 0;
  return {
    current() {
      if (missing) {
        return 'missing';
      }
      return watcherFailed || badStreak >= BAD_LINE_STREAK_DEGRADED
        ? 'degraded'
        : 'ok';
    },
    rootMissing() {
      missing = true;
      watcherFailed = false;
    },
    rootFound() {
      missing = false;
    },
    watchStarting() {
      currentFailed = false;
    },
    watchFailed() {
      const news = !watcherFailed;
      watcherFailed = true;
      currentFailed = true;
      return news;
    },
    watchReady() {
      const recovered = watcherFailed && !currentFailed;
      if (recovered) {
        watcherFailed = false;
      }
      return recovered;
    },
    badLine() {
      badStreak += 1;
      if (badStreak === BAD_LINE_STREAK_DEGRADED) {
        log(
          `${BAD_LINE_STREAK_DEGRADED} unreadable lines in a row; health degraded`,
          'warn',
        );
      }
    },
    goodRecord() {
      if (badStreak >= BAD_LINE_STREAK_DEGRADED) {
        log('read a record again after the unreadable lines');
      }
      badStreak = 0;
    },
  };
}
