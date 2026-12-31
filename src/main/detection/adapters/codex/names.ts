/**
 * main/detection/adapters/codex/names: the display name each Codex CLI
 * session is sent with (Story 2.5). That is the name its thread has in the
 * name index (./session-index) when it has one there, else its working
 * folder's name, which its rollout gives (./translate). No file, clock,
 * timer or log: the times it is handed are the wall clock's, in epoch ms.
 *
 * A rename is written to the name index only, never to the thread's
 * rollout, and the rollout of a thread nobody talks to does not change. So
 * the adapter (./codex) looks at the index on a timer, and hands every look
 * here (poll), along with everything the rollouts give (fromRollouts):
 *
 * - a `session.meta` from a rollout carries the working folder's name. It
 *   is passed on with the name the index had for its thread at the last
 *   poll() instead, when it had one;
 * - at each poll(), a session whose name is no longer the one last sent for
 *   it (it was renamed; or its name was taken away, which leaves it its
 *   folder's) gets a `session.meta` with the name it has now.
 *
 * Any event, a `session.meta` too, starts a session main/detection/sessions
 * does not have: one that expired, sessionExpireMs after its last event. So
 * poll() sends a name only to a session whose last record is less than
 * `expireMs - CODEX_NAME_UPDATE_MARGIN_MS` old, and forgets one whose last
 * record is `expireMs` old. One in between gets its name with its next
 * record. A record is dated as main/detection/sessions dates its event: a
 * replayed one at its own `ts`, or at the time it is handed in when that is
 * earlier; any other at the time it is handed in. A `session.meta` moves no
 * session's last event, so a name sent keeps no session from expiring.
 */
import { CODEX_NAME_UPDATE_MARGIN_MS } from '../../../../shared/constants';
import {
  type AdapterOutput,
  type DetectionEvent,
  type SessionKey,
  splitSessionKey,
} from '../../../../shared/detection-events';
import { commonFields } from '../jsonl/events';

const SOURCE = 'codex';

/** What is remembered of one session. */
interface NamedSession {
  /**
   * Its working folder's name, from its rollout's latest `session.meta`;
   * null while its rollout gave none.
   */
  folder: string | null;
  /** The name last sent for it; null while none was. */
  sent: string | null;
  /** When its latest record was written, or read live: epoch ms. */
  seenAt: number;
}

export interface NameMerge {
  /**
   * What to send for `outputs`, which one read of the rollouts gave at
   * `now`: each `session.meta` with the index's name for its thread, when
   * the index (as the last poll() had it) has one; everything else as it
   * is. Neither `outputs` nor an output in it is changed.
   */
  fromRollouts(outputs: readonly AdapterOutput[], now: number): AdapterOutput[];
  /**
   * What to send for a look at the index at `now`, which gave `names` (by
   * thread id): a `session.meta` (`via: 'log'`, `confidence: 'exact'`,
   * dated `now`) for each session whose name, the index's or else its
   * folder's, is not the one last sent for it and whose last record is
   * less than `expireMs - CODEX_NAME_UPDATE_MARGIN_MS` old. A session whose
   * last record is `expireMs` old or older is forgotten.
   */
  poll(
    names: ReadonlyMap<string, string>,
    now: number,
    expireMs: number,
  ): DetectionEvent[];
}

export function createNameMerge(): NameMerge {
  /** The index's names at the last poll(); none before the first. */
  let index: ReadonlyMap<string, string> = new Map();
  /** Every session a rollout gave an event of, and not forgotten since. */
  const sessions = new Map<SessionKey, NamedSession>();

  /** The name the index has for the session's thread, if it has one. */
  function indexNameOf(sessionKey: SessionKey): string | undefined {
    return index.get(splitSessionKey(sessionKey).nativeId);
  }

  return {
    fromRollouts(outputs, now) {
      return outputs.map((output) => {
        if (output.type === 'sync.ready') {
          return output;
        }
        const at = output.replay === true ? Math.min(output.ts, now) : now;
        let session = sessions.get(output.sessionKey);
        if (session === undefined) {
          session = { folder: null, sent: null, seenAt: at };
          sessions.set(output.sessionKey, session);
        } else {
          session.seenAt = Math.max(session.seenAt, at);
        }
        if (output.type !== 'session.meta') {
          return output;
        }
        session.folder = output.displayName;
        const displayName =
          indexNameOf(output.sessionKey) ?? output.displayName;
        session.sent = displayName;
        return displayName === output.displayName
          ? output
          : { ...output, displayName };
      });
    },

    poll(names, now, expireMs) {
      index = names;
      const events: DetectionEvent[] = [];
      for (const [sessionKey, session] of sessions) {
        const age = now - session.seenAt;
        if (age >= expireMs) {
          sessions.delete(sessionKey);
          continue;
        }
        const displayName = indexNameOf(sessionKey) ?? session.folder;
        if (
          displayName !== null &&
          displayName !== session.sent &&
          age < expireMs - CODEX_NAME_UPDATE_MARGIN_MS
        ) {
          session.sent = displayName;
          events.push({
            type: 'session.meta',
            ...commonFields(SOURCE, sessionKey, false, now),
            displayName,
          });
        }
      }
      return events;
    },
  };
}
