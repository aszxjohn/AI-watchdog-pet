/**
 * What `npm run preview` (scripts/preview.mjs) shows: each pack of
 * AWP_PREVIEW_PACKS in turn, in the production build launched as the
 * end-to-end tests launch it (test/e2e/helpers.ts), with a HOME and userData
 * of its own under AWP_PREVIEW_ROOT, no pack but that one (not even the one
 * the app ships with) and SESSIONS synthetic sessions, whose turns start and
 * end by themselves. The next pack comes once the user quits the app; one
 * line then says whether the pack was on stage and whether it failed, since
 * the run log goes with the folders.
 *
 * It checks nothing: it is a Playwright test only for `_electron` and for
 * loading the TypeScript helpers.
 */
import { test } from '@playwright/test';
import path from 'node:path';
import {
  appendClaudeRecord,
  launchStage,
  makeDirs,
  readRunLog,
  removeDirs,
  writeClaudeSession,
  type SyntheticSession,
  type SyntheticTurn,
} from '../../test/e2e/helpers';

const ROOT = process.env.AWP_PREVIEW_ROOT;
const PACKS = JSON.parse(process.env.AWP_PREVIEW_PACKS ?? '[]') as string[];

/** How many sessions, so how many characters, are on the stage. */
const SESSIONS = 4;

/** How long a session thinks. */
const THINK_MS = 12_000;

/**
 * How long it then rests: done for `doneMs` (5 s, src/shared/settings.ts),
 * waiting for the rest of it.
 */
const REST_MS = 8_000;

const TURN_MS = THINK_MS + REST_MS;

/** How far each session is behind the one before it. */
const STAGGER_MS = TURN_MS / SESSIONS;

/**
 * The last record session `index` should have `ms` after the start. All of
 * them start out thinking (writeClaudeSession's prompt).
 */
function turnAt(index: number, ms: number): SyntheticTurn {
  const sinceRest = ms - (index + 1) * STAGGER_MS;
  return sinceRest >= 0 && sinceRest % TURN_MS < REST_MS ? 'answer' : 'prompt';
}

/** Keeps the turns of `sessions` going until the returned function is called. */
function takeTurns(
  home: string,
  sessions: readonly SyntheticSession[],
): () => void {
  const startedAt = Date.now();
  const last = sessions.map((): SyntheticTurn => 'prompt');
  const timer = setInterval(() => {
    sessions.forEach((session, index) => {
      const turn = turnAt(index, Date.now() - startedAt);
      if (turn !== last[index]) {
        last[index] = turn;
        appendClaudeRecord(home, session, turn);
      }
    });
  }, 250);
  return () => clearInterval(timer);
}

/**
 * Whether the pack was on stage and how often it failed, by the run log in
 * `logs`: only a pack with an actor gets a sandbox.
 */
function outcomeOf(logs: string): string {
  const messages = readRunLog(logs)
    .filter(({ category }) => category === 'packs')
    .map(({ message }) => message);
  const ready = messages.some((text) => text.includes(': sandbox ready ('));
  const failures = messages.filter((text) =>
    text.includes(': sandbox failed ('),
  ).length;
  return `${ready ? '有上台' : '沒有上台'}，執行失敗 ${failures} 次`;
}

PACKS.forEach((file, index) => {
  const title = `第 ${index + 1}/${PACKS.length} 個：${path.basename(file)}`;
  test(title, async () => {
    console.info(`\n${title}`);
    const dirs = makeDirs({ under: ROOT });
    try {
      const sessions = Array.from({ length: SESSIONS }, () =>
        writeClaudeSession(dirs.home),
      );
      const app = await launchStage(dirs, file);
      const closed = new Promise<void>((resolve) => {
        app.once('close', () => resolve());
      });
      const stop = takeTurns(dirs.home, sessions);
      await closed;
      stop();
      console.info(`${title}：${outcomeOf(dirs.logs)}`);
    } finally {
      removeDirs(dirs);
    }
  });
});
