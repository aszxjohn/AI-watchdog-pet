/**
 * Runtime constants (AD-26). Each one is defined here once; every process
 * imports it from here instead of repeating the literal.
 */
import type { Wander } from './pack-api/fixed-params';

/**
 * The product name as shown to the user: tray tooltip, window title, panel
 * header, error dialogs. (index.html's <title> repeats it as a literal.)
 */
export const PRODUCT_NAME = 'AI Watchdog Pet';

/** Scheme the stage's own pages (overlay, panels) load from once packaged. */
export const APP_SCHEME = 'app';

/** Scheme character pack files load from (main/packs serves it, Story 3.2). */
export const PACK_SCHEME = 'pack';

/**
 * macOS ignores `app.dock.hide()` within about a second of the previous Dock
 * change (Electron known issue), so main/windows waits at least this long
 * after one before hiding the Dock icon.
 */
export const DOCK_HIDE_MIN_INTERVAL_MS = 1100;

/** Name each preload exposes its API under: `window.awp`. */
export const PRELOAD_API_KEY = 'awp';

/**
 * Longest an IPC handler may take before main answers `handler-failed`, so a
 * handler that never settles cannot leave a renderer waiting forever.
 */
export const IPC_HANDLER_TIMEOUT_MS = 10_000;

/**
 * How long main/settings waits, from the first change not yet on disk, before
 * writing settings.json once for every change made in that window.
 */
export const SETTINGS_FLUSH_DEBOUNCE_MS = 500;

/**
 * How long main/pool waits, from the first change not yet on disk, before
 * writing assignments.json once for every change made in that window.
 */
export const POOL_FLUSH_DEBOUNCE_MS = 500;

/**
 * The limits of one `.awpet` import (Story 3.2, chosen by the user on
 * 2026-11-16). main/packs rejects a pack that goes over any of them:
 * - PACK_IMPORT_MAX_TOTAL_BYTES: the sizes of all its files added up,
 *   unpacked (counted again while unpacking: a file that turns out longer
 *   than it says stops the import);
 * - PACK_IMPORT_MAX_FILES: how many files it has (folders not counted);
 * - PACK_IMPORT_MAX_IMAGE_SIDE: the width and the height of each image it
 *   declares, in pixels;
 * - PACK_IMPORT_MAX_TOTAL_PIXELS: width × height of all its declared images
 *   added up.
 */
export const PACK_IMPORT_MAX_TOTAL_BYTES = 64 * 1024 * 1024;

/** See PACK_IMPORT_MAX_TOTAL_BYTES. */
export const PACK_IMPORT_MAX_FILES = 512;

/** See PACK_IMPORT_MAX_TOTAL_BYTES. */
export const PACK_IMPORT_MAX_IMAGE_SIDE = 4096;

/** See PACK_IMPORT_MAX_TOTAL_BYTES. */
export const PACK_IMPORT_MAX_TOTAL_PIXELS = 64_000_000;

/**
 * Most entries a `.awpet` may list, folders included, checked before any
 * entry is read: twice PACK_IMPORT_MAX_FILES leaves room for a folder per
 * file.
 */
export const PACK_IMPORT_MAX_ENTRIES = PACK_IMPORT_MAX_FILES * 2;

/** Longest entry name in a `.awpet`, in characters (root folder included). */
export const PACK_IMPORT_MAX_PATH_LENGTH = 255;

/** Most `/`-separated segments an entry name in a `.awpet` may have. */
export const PACK_IMPORT_MAX_PATH_SEGMENTS = 32;

/**
 * Longest entry name a refused import quotes back (the display layer shows
 * it); a longer one is cut and ends with `…`.
 */
export const PACK_REJECTED_NAME_MAX_LENGTH = 200;

/**
 * Most manifest problems a refused import publishes in StageView's
 * `packImport` section (the 角色包 page shows them all and counts the
 * rest), so a manifest with thousands of problems stays a small message.
 */
export const PACK_IMPORT_REPORTED_ISSUES_MAX = 5;

/**
 * Most entries settings.json keeps in `packEnabled` (one per pack whose
 * 上場 differs from the default, Story 3.3). A patch that would add one
 * more fails and changes nothing; a file with more is a bad field.
 */
export const PACK_ENABLED_MAX_ENTRIES = 1024;

/**
 * Most entries settings.json keeps in `fixedOverrides` (one per character
 * with a fixed parameter that differs from its default, Story 3.3). A
 * patch that would add one more fails and changes nothing; a file with
 * more is a bad field.
 */
export const FIXED_OVERRIDES_MAX_ENTRIES = 4096;

/**
 * Most entries settings.json keeps in `paramOverrides` (one per character
 * with a pack parameter the user changed, Story 5.2), as many as
 * FIXED_OVERRIDES_MAX_ENTRIES. A patch that would add one more fails and
 * changes nothing; a file with more is a bad field.
 */
export const PARAM_OVERRIDES_MAX_ENTRIES = 4096;

/** Run log files whose hour started longer ago than this are deleted. */
export const RUN_LOG_RETENTION_MS = 24 * 60 * 60 * 1000;

/** Longest run log line, in UTF-16 code units; longer content is cut. */
export const RUN_LOG_MAX_LINE_LENGTH = 4000;

/**
 * main/windows rebuilds the canvas window when its renderer goes away, and
 * reloads its page when it cannot draw (Story 3.6), but at most this many
 * times, all together, within CANVAS_REBUILD_WINDOW_MS; one more in that
 * window stops them all (the app keeps running, without a canvas or with
 * the canvas as it is).
 */
export const CANVAS_REBUILD_LIMIT = 3;

/**
 * The sliding window CANVAS_REBUILD_LIMIT counts in. Every recovery of the
 * canvas counts (Story 3.6): a window rebuilt after its renderer went away,
 * and a page reloaded because its WebGL context was not restored in time
 * (CANVAS_CONTEXT_RESTORE_MS) or it still did not respond
 * CANVAS_UNRESPONSIVE_RELOAD_MS after Chromium found it unresponsive.
 */
export const CANVAS_REBUILD_WINDOW_MS = 60_000;

/**
 * How long main/windows waits, from the overlay saying its canvas lost its
 * WebGL context, for it to say the context is back (Story 3.6); then it
 * reloads the canvas page. PixiJS keeps the lost context restorable, and
 * the GPU process coming back usually restores it within a second or two.
 */
export const CANVAS_CONTEXT_RESTORE_MS = 5_000;

/**
 * How long main/windows waits, once Chromium has found the canvas page
 * unresponsive (Electron's `unresponsive`, which comes only after
 * Chromium's own hang detection), for it to respond again (`responsive`)
 * before it reloads the page in a new renderer (Story 3.6). So the page has
 * stopped responding for longer than this by then. Click-through is back
 * on as soon as `unresponsive` comes.
 */
export const CANVAS_UNRESPONSIVE_RELOAD_MS = 10_000;

/**
 * How much of a transcript an adapter replays when it starts reading a file
 * that was already there (at start, a resumed session, a file that got
 * smaller): only its last REPLAY_TAIL_BYTES (Story 2.4). The first, partial
 * line of that tail is skipped.
 */
export const REPLAY_TAIL_BYTES = 2 * 1024 * 1024;

/**
 * An adapter that skips this many unreadable record lines in a row reports
 * its health as `degraded`; the next readable record makes it `ok` again.
 */
export const BAD_LINE_STREAK_DEGRADED = 20;

/**
 * While an AI tool's records folder is missing (not there at start, or
 * removed while running), its adapter checks for it this often; once it is
 * there again, the adapter watches it and replays it as at start. A file
 * watcher does not report a removed folder coming back.
 *
 * Also how long after its watcher failed (reported an error, or could not
 * start) an adapter starts a new one in its place, again and again until
 * one works.
 */
export const RECORDS_FOLDER_RECHECK_MS = 30_000;

/**
 * How long after one read of Claude Code's status files the next one is
 * (Story 2.4): a change shows within 2 seconds (NFR1), and a process that
 * is gone is noticed as fast.
 */
export const STATUS_FILE_POLL_MS = 1_000;

/**
 * The largest status file read; a larger one counts as unreadable. A real
 * one is under 1 KiB.
 */
export const STATUS_FILE_MAX_BYTES = 64 * 1024;

/**
 * How long after one look at Codex CLI's name index (`session_index.jsonl`,
 * where a renamed session's name is written) the next one is (Story 2.5):
 * the index is read again only when its size or modification time changed,
 * and a new name shows within this long.
 */
export const CODEX_NAME_INDEX_POLL_MS = 2_000;

/**
 * The most of Codex CLI's name index that is read: its last
 * CODEX_NAME_INDEX_MAX_BYTES (Story 2.5). The last line written for a
 * session holds its name, so the end of the index is enough for every
 * session renamed since that much was written; one renamed longer ago is
 * named after its working folder.
 */
export const CODEX_NAME_INDEX_MAX_BYTES = 4 * 1024 * 1024;

/**
 * A Codex CLI session closer than this to expiring is not sent a name that
 * changed in the name index (Story 2.5): any event for a session that has
 * just left would create it again.
 */
export const CODEX_NAME_UPDATE_MARGIN_MS = 60_000;

/**
 * For a source whose records never show a turn end (`turnEnd: 'none'` in
 * its capability), main/detection/inference guesses the turn ended once
 * this long has passed since the session's last event, after a `turn.reply`
 * with no tool call or request open (Story 2.6). A constant, not a setting:
 * the user chose it, and it is not offered for adjustment.
 */
export const TURN_END_INFER_MS = 10_000;

/**
 * For a source whose session id is in a transcript's first line (Gemini
 * CLI's header, Codex CLI's `session_meta`), its adapter reads at most this
 * much of a transcript's start to find that line before it follows the
 * file (Story 2.6, Story 2.5). A first line not complete within it is not
 * a header: the file is not followed, and tried again at its next change.
 */
export const FIRST_LINE_MAX_BYTES = 1024 * 1024;

/**
 * chokidar reports at most one `change` of a path per 50 ms: a write that
 * lands within 50 ms of the last change it reported is dropped, and would
 * be read only at the file's next write (Story 2.6: Gemini CLI rewrites a
 * message with its tool calls ~20 ms after writing it). So after every
 * read caused by a change, an adapter reads that file once more this long
 * later (above chokidar's 50 ms); a later change of the file moves that
 * read later again.
 */
export const TRAILING_READ_MS = 100;

/**
 * The `pack://` host the stage serves its own documents from (Story 3.5):
 * `pack://_stage/…`. Never a pack id, since an id cannot start with `_`.
 */
export const PACK_STAGE_HOST = '_stage';

/**
 * The sandbox document (Story 3.5, AD-7): its file name next to main.cjs in
 * the build (the main build writes it there, with SES and the Worker
 * bootstrap inlined) and its path under `pack://_stage/`.
 */
export const SANDBOX_DOCUMENT_FILE = 'sandbox.html';

/**
 * The file the same build writes next to SANDBOX_DOCUMENT_FILE: the
 * document's Content-Security-Policy, which carries the hash of its inline
 * script, as `{ "csp": …, "sha256": … }`.
 */
export const SANDBOX_CSP_FILE = 'sandbox-csp.json';

/**
 * The character pack the app ships with (Story 3.10): its `.awpet` next to
 * main.cjs in the build (the main build zips resources/default-pack/ into
 * it). main installs it once, at the first start.
 */
export const DEFAULT_PACK_FILE = 'default-pack.awpet';

/**
 * How long a pack's sandbox stays after its last actor left the stage
 * (Story 3.5): an actor of the pack coming back within it keeps the
 * sandbox; otherwise the overlay removes the sandbox's iframe.
 */
export const SANDBOX_IDLE_MS = 30_000;

/**
 * Most messages one pack's sandbox may send the stage in each
 * PACK_MESSAGE_RATE_WINDOW_MS (Story 3.5); the overlay drops the rest.
 */
export const PACK_MESSAGE_RATE_LIMIT = 120;

/** The window PACK_MESSAGE_RATE_LIMIT counts in. */
export const PACK_MESSAGE_RATE_WINDOW_MS = 1_000;

/**
 * Largest message one pack's sandbox may send the stage, in bytes of its
 * JSON form (Story 3.5); the overlay drops a larger one whole.
 */
export const PACK_MESSAGE_MAX_BYTES = 64 * 1024;

/**
 * Most `stage.log` lines one pack may write in each
 * STAGE_LOG_RATE_WINDOW_MS (Story 3.5); the overlay drops the rest.
 */
export const STAGE_LOG_RATE_LIMIT = 20;

/** The window STAGE_LOG_RATE_LIMIT counts in. */
export const STAGE_LOG_RATE_WINDOW_MS = 10_000;

/**
 * Longest `stage.log` text, in UTF-16 code units: the sandbox and the
 * overlay cut a longer one (ending it with `…`) before it reaches the run
 * log.
 */
export const STAGE_LOG_MAX_LENGTH = 1_000;

/**
 * The overlay logs dropped pack messages at most once per pack and reason
 * in this long (Story 3.5); the next line counts the ones dropped since.
 */
export const PACK_DROP_LOG_INTERVAL_MS = 10_000;

/**
 * Most entries the Worker bootstrap's removal report may list (Story 3.5):
 * the API list and the intrinsics list together, with room to grow.
 */
export const SANDBOX_REMOVALS_MAX = 32;

/**
 * Most `stage.*` calls a pack Worker keeps while the overlay's port has not
 * arrived yet (Story 3.5); later ones are dropped there. The bootstrap's
 * own reports are always kept.
 */
export const SANDBOX_OUTBOX_MAX = 256;

/**
 * Longest a pack's sandbox may take, from adding its iframe, to report
 * `sandbox.ready` or `sandbox.failed` (Story 3.5); then the overlay
 * removes the iframe as failed (`boot-timeout`): a document that did not
 * load or run, or a factory that never returns.
 */
export const SANDBOX_BOOT_TIMEOUT_MS = 10_000;

/**
 * How many times a second overlay/world ticks (Story 3.6, AD-11): each
 * tick sends every pack with an actor on stage its messages and, unless
 * its previous `frame` is still unanswered, one `frame`. Paused while the
 * system sleeps or the screen is locked.
 */
export const TICK_HZ = 30;

/**
 * How often pack-host sends a ready sandbox `sandbox.ping` (Story 3.9), in
 * the world ticks it handles that sandbox (one second at TICK_HZ). The
 * Worker bootstrap answers each with `sandbox.pong`, outside the pack's
 * Compartment: a Worker stuck in the pack's code answers none.
 */
export const HEARTBEAT_TICKS = 30;

/**
 * How many world ticks pack-host handles a ready sandbox in with no
 * `sandbox.pong` before it fails it as `heartbeat-timeout` (Story 3.9):
 * five seconds at TICK_HZ. Only the ticks it handles that sandbox in
 * count: none while the system sleeps, the screen is locked or the
 * canvas's WebGL context is lost (no tick at all), nor while the pack's
 * look has not come.
 */
export const HEARTBEAT_TIMEOUT_TICKS = 150;

/**
 * How long a ready sandbox may go with no valid `draw` (an empty one
 * counts) before pack-host fails it as `draw-timeout` (Story 3.9). Counted
 * in the world ticks pack-host handles that sandbox in while the pack has
 * an own actor, each TICK_HZ-th of a second (so 300 ticks), never by the
 * wall clock. A `draw` dropped (over a limit, not valid) and a `frame`
 * answered with `sandbox.no-draw` or not at all are not valid draws.
 */
export const DRAW_TIMEOUT_MS = 10_000;

/** DRAW_TIMEOUT_MS in world ticks (TICK_HZ a second): what pack-host counts. */
export const DRAW_TIMEOUT_TICKS = Math.ceil((DRAW_TIMEOUT_MS * TICK_HZ) / 1000);

/**
 * How many times main/packs lets the overlay rebuild a failed sandbox of
 * one pack at one version in a run (Story 3.9): each of the first this
 * many failures is answered with a rebuild, the next ones with none, and
 * the first of those marks the version failed (StagePack `runtimeFailed`).
 * Counted in memory only; importing the pack again (any version),
 * removing it, or a change of one of its characters' values counts from 0.
 */
export const PACK_RESTART_LIMIT = 3;

/**
 * Largest `draw` a pack may send, in bytes of its JSON form (Story 3.6).
 * The Worker bootstrap measures what the pack's `frame` returned before it
 * posts it, and answers `sandbox.no-draw` instead of a larger one; the
 * overlay measures again, before parsing the message, and drops a larger
 * one whole.
 */
export const DRAW_MAX_BYTES = 64 * 1024;

/**
 * Most draw commands one `draw` may hold, all its actors together (Story
 * 3.6), counted like DRAW_MAX_BYTES: by the Worker bootstrap before it
 * posts the draw, and again by the overlay before parsing it.
 */
export const DRAW_MAX_COMMANDS = 256;

/**
 * Most particle emitters one `draw` may start or keep, all its actors
 * together (Story 3.6): each `particles` command is one. The overlay
 * counts them once the `draw` is valid and drops a `draw` with more whole
 * (`too-many-emitters`).
 */
export const PARTICLE_EMITTERS_MAX = 16;

/**
 * Most particles one emitter has alive at once (Story 3.6): a full emitter
 * stops emitting until some of its particles have run out; its `draw` is
 * not dropped.
 */
export const PARTICLES_PER_EMITTER_MAX = 64;

/**
 * The longest step of the particles, in ms (Story 3.6): a display frame
 * further from the last one (after a pause or a stall) moves them by this
 * much only, so no burst of particles comes out at once.
 */
export const PARTICLE_STEP_MAX_MS = 100;

/**
 * Largest width or height of a `bitmap` command's image, in pixels (Story
 * 3.6's last part): `stage.canvas` makes canvases of 1 to this many pixels
 * a side, and the overlay drops a `draw` whole when one of its bitmaps is
 * larger (`bitmap-too-large`).
 */
export const BITMAP_MAX_SIDE = 512;

/**
 * Most bitmaps one actor may send in one second (Story 3.6's last part):
 * the overlay keeps, per pack and actor, when it took each over a sliding
 * window of one second (by when it received each `draw`), and drops a
 * `draw` whole when one more would be over this (`too-many-bitmaps`). At
 * most one a `draw`, and at most one `draw` a tick (TICK_HZ, 30 a
 * second); the 6 more leave room for jitter: when the stage stalls, the
 * answers come bunched up (a late tick is followed at once by the next on
 * its grid), so a pack drawing a bitmap every tick stays within it. This
 * holds because each pack has at most one `frame` in flight and the world
 * never sends the ticks it missed: in any one second about 32 answers
 * come at most. Should frames ever queue up instead, work this out again.
 */
export const BITMAP_MAX_PER_SECOND = TICK_HZ + 6;

/**
 * Most events one pack's next `frame` carries (Story 3.6): while its
 * frames go unanswered the events wait, and only the latest this many are
 * kept.
 */
export const FRAME_EVENTS_MAX = 256;

/**
 * How fast a wandering character walks (Story 4.1), by its `wander.speed`:
 * DIP a second at 大小 1, times its 大小.
 */
export const WANDER_SPEED_DIP_PER_SECOND: Readonly<
  Record<Wander['speed'], number>
> = Object.freeze({ slow: 50, medium: 100, fast: 200 });

/**
 * How fast an actor that stays put walks straight back to where it stood
 * once a move ends or stops (Story 4.12): DIP a second at 大小 1, times
 * its 大小.
 */
export const MOVE_RETURN_SPEED_DIP_PER_SECOND = 300;

/**
 * How long a wandering character stands between two walks (Story 4.1), by
 * its `wander.activity`: a time between `min` and `max` ms, drawn afresh
 * for each stop. The busier, the shorter.
 */
export const WANDER_PAUSE_MS: Readonly<
  Record<Wander['activity'], Readonly<{ min: number; max: number }>>
> = Object.freeze({
  low: Object.freeze({ min: 12_000, max: 24_000 }),
  medium: Object.freeze({ min: 5000, max: 10_000 }),
  high: Object.freeze({ min: 1500, max: 4000 }),
});

/**
 * How far one walk goes (Story 4.1): between `min` and `max` times the
 * character's height (its `hitbox` height times its 大小), drawn afresh for
 * each walk.
 */
export const WANDER_STEP_HEIGHTS: Readonly<{ min: number; max: number }> =
  Object.freeze({ min: 1.5, max: 4 });

/**
 * The chance that a walk is a preferred one (Story 4.1): it heads for the
 * character's `wander.areas`, weighing each candidate point by how close it
 * is to the nearest of them. Every other walk weighs every direction the
 * same, so the character still goes everywhere now and then.
 */
export const WANDER_PREFERRED_CHANCE = 0.7;

/**
 * How many directions, evenly spread around the circle, a walk picks its
 * next point from (Story 4.1): one candidate each, those that would put the
 * hitbox outside the wander area dropped.
 */
export const WANDER_DIRECTIONS = 16;

/**
 * Personal space (Story 4.1): a candidate point within about this many of
 * the character's heights (its `hitbox` height times its 大小) of another
 * character, where it stands or where it is heading, counts for much less.
 */
export const WANDER_PERSONAL_SPACE_HEIGHTS = 2;

/**
 * How fast what `stage.fire` fires flies when its manifest projectile names
 * no `speed`, or it has none (Story 4.6): base pixels a second, times the
 * 大小 of the actor that fires it. The range a manifest may name is the pack
 * API's (PROJECTILE_SPEED_MIN, PROJECTILE_SPEED_MAX).
 */
export const PROJECTILE_SPEED_DEFAULT = 600;

/**
 * How far it flies when its manifest projectile names no `range`, or it has
 * none (Story 4.6): base pixels, times the 大小 of the actor that fires it
 * (PROJECTILE_RANGE_MIN, PROJECTILE_RANGE_MAX).
 */
export const PROJECTILE_RANGE_DEFAULT = 2000;

/**
 * Most `stage.fire` calls one actor may make in PROJECTILE_FIRE_WINDOW_MS
 * (Story 4.6): a sliding window by when pack-host received each; one more
 * is dropped (`fire-rate-limited`).
 */
export const PROJECTILE_FIRE_LIMIT = 5;

/** See PROJECTILE_FIRE_LIMIT. */
export const PROJECTILE_FIRE_WINDOW_MS = 1000;

/**
 * Most `stage.interact` calls one actor may make in INTERACT_WINDOW_MS
 * (Story 4.11): a sliding window by when pack-host received each, counting
 * every call passed on, whatever targets it reached; one more is dropped
 * whole (`interact-rate-limited`).
 */
export const INTERACT_LIMIT = 1;

/** See INTERACT_LIMIT. */
export const INTERACT_WINDOW_MS = 2000;

/**
 * Most projectiles of one actor in flight at once (Story 4.6): one more is
 * not fired, so slow ones do not pile up.
 */
export const PROJECTILES_IN_FLIGHT_MAX = 20;

/**
 * How far past the canvas's edge a projectile's centre may be, in DIP,
 * before the world removes it (Story 4.6). An image at most about twice that
 * long (× 大小) is out of sight by then; a longer one, which a pack may
 * have, goes while part of it still shows.
 */
export const PROJECTILE_EXIT_MARGIN = 100;
