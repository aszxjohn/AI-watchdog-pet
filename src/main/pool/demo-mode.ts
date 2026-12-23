/**
 * main/pool's demo mode (FR21 as changed on 2026-11-24): the one place the
 * 示範模式 menu goes through. Demo mode is a tool for pack development:
 * while it is on it has the stage to itself, and the usual stage comes
 * back only once it is off. The two never run at once.
 *
 * - Picking a character (any installed one that fits this stage, in the
 *   pool or not) turns demo mode on if it is off: the stage is cleared
 *   (main/pool's assigner parks every other session's actor), then the
 *   demo session shows 休息中 with that character. Picking one while on
 *   switches to it the same way; picking the same one again reloads it
 *   (a new actor). The pick is remembered (settings' `demoCharacter`).
 * - Picking a state while on shows it on the demo session. While off, it
 *   turns demo mode on with that state and the remembered character; when
 *   that one is not installed (or none was picked yet), `chooseCharacter`
 *   asks for one first, and nothing happens unless one is picked. With no
 *   character installed at all, demo mode runs with none: the session
 *   shows in the panel only (FR24), until a pack is installed (once
 *   watching). Then the first character listed (the remembered one, when
 *   the pack has it) goes on stage at once, in the state shown, without
 *   asking; it is remembered only when none was, so one the user picked is
 *   still there once its pack is back.
 * - 關閉 (stop) ends the preview, then the demo session, then gives the
 *   stage back: the parked sessions come back, each with its character
 *   where it can. The preview goes first because a pack its values made
 *   fail gets its mark cleared at that (main/packs' value-changes.ts), and
 *   is back in the pool by the time the parked sessions look for their
 *   characters.
 * - The character in use leaving (its pack removed or no longer fitting
 *   the stage, or a new version without it) turns demo mode off. A new
 *   version that still has it needs nothing here: the canvas reloads a
 *   pack whose version changed. Reloading a pack installed again at the
 *   same version is not done (to be discussed; see
 *   spec-demo-mode-pick-character.md).
 * - Each switch (clearing, demo session, remembering) runs as one change
 *   through `batch` (main.ts: one StageView batch).
 *
 * The menu shows view(): whether it is on, the state picked last, the
 * character in use (while off, the remembered one when installed) and the
 * characters to pick from, the remembered one first, then by pack id and
 * manifest order. onChange hears each change of it.
 *
 * The character editing page's 在畫面上預覽 (Story 5.3) goes through the
 * same calls (main/pool/demo-ipc.ts), and adds a draft: setDraft keeps the
 * page's unsaved ops in memory, replaced whole by the next one. StageView's
 * `demo` section (`section`) says whether demo mode is on, its state and
 * character, and its `preview`: what saving the draft would make the
 * character in use (worked out by the `preview` option, main/settings'
 * characters' previewOf), only while on and only for a draft of that
 * character, else null. Turning off drops the draft; a draft set while off
 * is kept for when demo mode plays its character. The section is worked
 * out again on each switch (in the switch's batch, so it comes with the
 * actors it changes), each draft, and each change of the settings or the
 * installed packs once watching; its listeners hear only a section that
 * differs.
 *
 * Nothing here is saved but the remembered character; demo mode is off
 * at every start, and the draft is never written anywhere. Log lines carry
 * no character, pack or session key.
 */
import type {
  DemoDraft,
  DemoDraftOp,
  DemoPreviewValues,
} from '../../shared/demo';
import {
  characterKey,
  type CharacterKey,
  characterLabel,
  type StagePack,
} from '../../shared/packs';
import type {
  SettingsPatch,
  SettingsPatchResult,
  SettingsState,
} from '../../shared/settings';
import type {
  StageDemo,
  StageViewDemoSections,
  StageViewPacksSections,
} from '../../shared/stage-view';
import type { StateCode } from '../../shared/states';
import { errorCode, logEvent, type ConsoleLevel } from '../log/run-log';
import type { DemoStage } from './assign';

/** The state demo mode shows right after a character is picked. */
export const DEMO_START_STATE: StateCode = 'idle';

/** One character the 示範模式 menu lists. */
export interface DemoCharacter {
  readonly key: CharacterKey;
  /** What the menu shows: characterLabel, `<character name>（<pack name>）`. */
  readonly label: string;
}

/** What the 示範模式 menu shows. */
export interface DemoModeView {
  readonly on: boolean;
  /** The state picked last; null while off. */
  readonly state: StateCode | null;
  /**
   * While on, the character the demo session plays (null: none installed);
   * while off, the remembered one when it is listed, else null.
   */
  readonly character: CharacterKey | null;
  /** The characters to pick from, the remembered one first. */
  readonly characters: readonly DemoCharacter[];
}

export type DemoModeListener = (view: DemoModeView) => void;

export interface DemoModeOptions {
  /** main/detection: shows a state on the demo session; null ends it. */
  readonly detection: { setDemo(state: StateCode | null): void };
  /** main/pool's assigner: who has the stage. */
  readonly assigner: { setDemo(demo: DemoStage | null): void };
  /** main/settings: the remembered character. */
  readonly settings: {
    get(): SettingsState;
    patch(patch: SettingsPatch): SettingsPatchResult;
    onChange(listener: (state: SettingsState) => void): () => void;
  };
  /** main/packs' store: the installed packs. */
  readonly packs: {
    get(): StageViewPacksSections;
    onChange(listener: (sections: StageViewPacksSections) => void): () => void;
  };
  /**
   * Asks the user for one of `characters` (the remembered one is not among
   * them); calls `pick` with the one picked, never when none is.
   */
  readonly chooseCharacter: (
    characters: readonly DemoCharacter[],
    pick: (key: CharacterKey) => void,
  ) => void;
  /** Runs `run` as one change (default: runs it). */
  readonly batch?: (run: () => void) => void;
  /**
   * main/settings' characters' previewOf (Story 5.3): what saving `ops`
   * would make character `key`, or null when it is not installed. Left
   * out, `demo.preview` is always null.
   */
  readonly preview?: (
    key: CharacterKey,
    ops: readonly DemoDraftOp[],
  ) => DemoPreviewValues | null;
}

export type DemoSectionListener = (sections: StageViewDemoSections) => void;

export interface DemoMode {
  view(): DemoModeView;
  /** Hears each change of view(). Returns an unsubscribe. */
  onChange(listener: DemoModeListener): () => void;
  /** Shows `key` from 休息中, turning demo mode on if it is off. */
  pickCharacter(key: CharacterKey): void;
  /** Shows `state`, turning demo mode on if it is off (see above). */
  pickState(state: StateCode): void;
  /** Turns demo mode off; nothing when it is off. */
  stop(): void;
  /**
   * Keeps the character editing page's draft (Story 5.3), or none (null),
   * in memory only, in place of the one before, whether demo mode is on or
   * not; `section` shows it while demo mode plays its character. Turning
   * off drops it.
   */
  setDraft(draft: DemoDraft | null): void;
  /**
   * StageView's `demo` section (Story 5.3), as a StageView source: get()
   * and onChange(), which hears only a section that differs.
   */
  readonly section: {
    get(): StageViewDemoSections;
    onChange(listener: DemoSectionListener): () => void;
  };
  /**
   * Starts following the installed packs and settings. main.ts calls it
   * once StageView exists, so StageView hears such a change first. Only
   * the first call does anything.
   */
  watch(): void;
}

function log(message: string, level: ConsoleLevel = 'info'): void {
  logEvent('pool', message, level);
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The characters demo mode can show: those of the installed packs that fit
 * this stage, in or out of the pool, `remembered` first, then by pack id
 * and manifest order.
 */
export function demoCharactersOf(
  installed: readonly StagePack[],
  remembered: CharacterKey | null,
): DemoCharacter[] {
  const all = [...installed]
    .sort((a, b) => compareIds(a.id, b.id))
    .filter((pack) => pack.compatibility.compatible)
    .flatMap((pack) =>
      pack.characters.map(
        (character): DemoCharacter => ({
          key: characterKey(pack.id, character.id),
          label: characterLabel(character.name, pack.name),
        }),
      ),
    );
  const first = all.find((character) => character.key === remembered);
  return first === undefined
    ? all
    : [first, ...all.filter((character) => character !== first)];
}

function sameView(a: DemoModeView, b: DemoModeView): boolean {
  return (
    a.on === b.on &&
    a.state === b.state &&
    a.character === b.character &&
    a.characters.length === b.characters.length &&
    a.characters.every((character, index) => {
      const other = b.characters[index];
      return (
        other !== undefined &&
        other.key === character.key &&
        other.label === character.label
      );
    })
  );
}

export function createDemoMode({
  detection,
  assigner,
  settings,
  packs,
  chooseCharacter,
  batch = (run) => {
    run();
  },
  preview,
}: DemoModeOptions): DemoMode {
  let on = false;
  let state: StateCode | null = null;
  /** The character in use while on; null: none installed. */
  let inUse: CharacterKey | null = null;
  /** The editing page's draft (Story 5.3); memory only. */
  let draft: DemoDraft | null = null;
  let watching = false;
  const listeners = new Set<DemoModeListener>();
  const sectionListeners = new Set<DemoSectionListener>();

  function remembered(): CharacterKey | null {
    return settings.get().values.demoCharacter;
  }

  function characters(): DemoCharacter[] {
    return demoCharactersOf(packs.get().packs.installed, remembered());
  }

  function isListed(key: CharacterKey | null): key is CharacterKey {
    return (
      key !== null && characters().some((character) => character.key === key)
    );
  }

  function current(): DemoModeView {
    const listed = characters();
    const kept = remembered();
    return {
      on,
      state,
      character: on
        ? inUse
        : listed.some((character) => character.key === kept)
          ? kept
          : null,
      characters: listed,
    };
  }

  /**
   * What saving the draft would make the character in use: only while on
   * and for a draft of that character; null when `preview` is left out,
   * answers null or throws (one line).
   */
  function previewNow(): StageDemo['preview'] {
    if (
      !on ||
      inUse === null ||
      draft === null ||
      draft.characterKey !== inUse ||
      preview === undefined
    ) {
      return null;
    }
    let values: DemoPreviewValues | null;
    try {
      values = preview(inUse, draft.ops);
    } catch (error) {
      log(`working out the demo preview failed (${errorCode(error)})`, 'error');
      return null;
    }
    return values === null
      ? null
      : { characterKey: inUse, fixed: values.fixed, params: values.params };
  }

  function currentSection(): StageViewDemoSections {
    return {
      demo: {
        on,
        state: on ? state : null,
        character: on ? inUse : null,
        preview: previewNow(),
      },
    };
  }

  let last = current();
  let lastSection = currentSection();
  let comparedSection = JSON.stringify(lastSection);

  /** Works the `demo` section out again; tells its listeners when it changed. */
  function publishSection(): void {
    const next = currentSection();
    const text = JSON.stringify(next);
    if (text === comparedSection) {
      return;
    }
    comparedSection = text;
    lastSection = next;
    // A Set's iteration skips a listener removed meanwhile, as notify()'s.
    for (const listener of sectionListeners) {
      try {
        listener(next);
      } catch (error) {
        log(`a demo section listener failed (${errorCode(error)})`, 'error');
      }
    }
  }

  function notify(): void {
    publishSection();
    const next = current();
    if (sameView(next, last)) {
      return;
    }
    last = next;
    for (const listener of listeners) {
      try {
        listener(next);
      } catch (error) {
        log(`a demo mode listener failed (${errorCode(error)})`, 'error');
      }
    }
  }

  function remember(key: CharacterKey): void {
    const { rev, values } = settings.get();
    if (values.demoCharacter === key) {
      return;
    }
    try {
      settings.patch({
        baseRev: rev,
        ops: [{ op: 'set', field: 'demoCharacter', value: key }],
      });
    } catch (error) {
      log(
        `remembering the demo character failed (${errorCode(error)})`,
        'error',
      );
    }
  }

  /**
   * Clears the stage for `key` (null: no character), shows `next` on the
   * demo session and, unless `keep` is false, remembers `key`, as one
   * change.
   */
  function show(key: CharacterKey | null, next: StateCode, keep = true): void {
    const starting = !on;
    // Set first: remembering is a settings change, whose listeners (this
    // one's included) may read view() before the batch ends.
    on = true;
    state = next;
    inUse = key;
    batch(() => {
      assigner.setDemo({ characterKey: key });
      detection.setDemo(next);
      if (key !== null && keep) {
        remember(key);
      }
      publishSection();
    });
    log(
      starting
        ? `demo mode on (${key === null ? 'no character installed' : 'a character picked'})`
        : 'demo mode: a character picked',
    );
    notify();
  }

  function turnOff(reason?: string): void {
    if (!on) {
      return;
    }
    on = false;
    state = null;
    inUse = null;
    draft = null;
    batch(() => {
      // First: see 關閉 in the module comment.
      publishSection();
      detection.setDemo(null);
      assigner.setDemo(null);
    });
    log(reason === undefined ? 'demo mode off' : `demo mode off: ${reason}`);
    notify();
  }

  return {
    view: () => last,

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    pickCharacter(key) {
      if (!isListed(key)) {
        log('demo mode: the character picked is not installed', 'warn');
        return;
      }
      show(key, DEMO_START_STATE);
    },

    pickState(next) {
      if (on) {
        state = next;
        batch(() => {
          detection.setDemo(next);
          publishSection();
        });
        notify();
        return;
      }
      const kept = remembered();
      if (isListed(kept)) {
        show(kept, next);
        return;
      }
      const listed = characters();
      if (listed.length === 0) {
        show(null, next);
        return;
      }
      log('demo mode: asking which character to show');
      chooseCharacter(listed, (key) => {
        if (!isListed(key)) {
          log('demo mode: the character picked is not installed', 'warn');
          return;
        }
        show(key, next);
      });
    },

    stop() {
      turnOff();
    },

    setDraft(next) {
      draft = next;
      publishSection();
    },

    section: {
      get: () => lastSection,
      onChange(listener) {
        sectionListeners.add(listener);
        return () => {
          sectionListeners.delete(listener);
        };
      },
    },

    watch() {
      if (watching) {
        return;
      }
      watching = true;
      packs.onChange(() => {
        if (on && inUse !== null && !isListed(inUse)) {
          turnOff('its character is no longer installed');
          return;
        }
        if (on && inUse === null) {
          // On with no character: is there one to show now?
          const [first] = characters();
          if (first !== undefined) {
            show(first.key, state ?? DEMO_START_STATE, remembered() === null);
            return;
          }
        }
        notify();
      });
      settings.onChange(() => {
        notify();
      });
    },
  };
}
