/**
 * main/packs (Epic 4 and 5 retro S5): a pack whose characters' values
 * changed has its sandbox failures and mark cleared, and only that pack.
 * The store is a real one in a temp folder; the `characters` and `demo`
 * sections are stand-ins. The whole way, from the panel's channels to the
 * actors, is in settings-patch-batch.test.ts.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPacks } from '../../src/main/packs/store';
import { watchPackValues } from '../../src/main/packs/value-changes';
import {
  effectiveFixed,
  scaleDefault,
  wanderDefault,
} from '../../src/shared/params';
import type { PackIndexEntry } from '../../src/shared/packs';
import type { StageCharacter } from '../../src/shared/stage-view';

let dir: string;
let info: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-value-changes-'));
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

function entry(id: string): PackIndexEntry {
  return {
    id,
    name: '範例包',
    version: '1.0.0',
    apiVersion: '1.0',
    characters: [{ id: 'one', name: '探針一', height: 110 }],
    servedPaths: ['entry.js'],
  };
}

/** A character with the default fixed parameters and one parameter, `bob`. */
function character(bob: number): StageCharacter {
  return {
    params: { bob },
    fixed: effectiveFixed(undefined, undefined),
    scaleDefault: scaleDefault(undefined),
    wanderDefault: wanderDefault(undefined),
  } as StageCharacter;
}

/**
 * The packs `alpha` and `beta`, each with one character, followed; `save`
 * changes one's saved `bob`. `heard` counts the store's changes since.
 */
function follow() {
  const store = loadPacks({ dir });
  store.save([entry('alpha'), entry('beta')]);
  let section = {
    characters: { 'alpha/one': character(2), 'beta/one': character(2) },
  };
  let changed = () => {};
  watchPackValues({
    characters: {
      get: () => section,
      onChange(listener) {
        changed = listener;
        return () => {};
      },
    },
    demo: {
      get: () => ({
        demo: { on: false, state: null, character: null, preview: null },
      }),
      onChange: () => () => {},
    },
    store,
  });
  let heard = 0;
  store.onChange(() => {
    heard += 1;
  });
  info.mockClear();
  return {
    store,
    heard: () => heard,
    save(key: 'alpha/one' | 'beta/one', bob: number) {
      section = {
        characters: { ...section.characters, [key]: character(bob) },
      };
      changed();
    },
  };
}

function lines(): string[] {
  return info.mock.calls.map((call: unknown[]) => String(call[0]));
}

describe('I/O matrix', () => {
  it('S5 別的包: a value of alpha’s changes: its mark and count go, with one line that names no value; beta stays marked and its count goes on', () => {
    const { store, heard, save } = follow();
    for (const id of ['alpha', 'beta']) {
      for (let n = 0; n < 4; n += 1) {
        store.countFailure(id, '1.0.0');
      }
      store.markFailed(id, '1.0.0', 'worker-error');
    }
    expect(heard()).toBe(2);

    save('alpha/one', 7.5);

    expect(
      store.get().packs.installed.map((pack) => [pack.id, pack.runtimeFailed]),
    ).toStrictEqual([
      ['alpha', undefined],
      ['beta', 'worker-error'],
    ]);
    expect(heard()).toBe(3);
    expect(lines()).toStrictEqual([
      '[packs] pack alpha: a value of its characters changed; its 4 sandbox failures of version 1.0.0 this run and its failed mark are cleared',
    ]);
    expect(store.countFailure('alpha', '1.0.0')).toBe(1);
    expect(store.countFailure('beta', '1.0.0')).toBe(5);
  });

  it('S5 換值、存檔: failures not marked yet are cleared without telling the listeners; a pack with none is left alone, no line', () => {
    const { store, heard, save } = follow();
    store.countFailure('alpha', '1.0.0');
    store.countFailure('alpha', '1.0.0');

    save('alpha/one', 3);
    save('beta/one', 3);

    expect(store.countFailure('alpha', '1.0.0')).toBe(1);
    expect(heard()).toBe(0);
    expect(lines()).toStrictEqual([
      '[packs] pack alpha: a value of its characters changed; its 2 sandbox failures of version 1.0.0 this run are cleared',
    ]);
  });
});
