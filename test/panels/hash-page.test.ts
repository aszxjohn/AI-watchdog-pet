import { describe, expect, it, vi } from 'vitest';
import {
  currentHashTarget,
  followHashTarget,
  type HashTarget,
} from '../../src/panels/hash-page';
import type { PanelTarget } from '../../src/shared/panels';

/** A stand-in for `window`: a fragment and its hashchange listeners. */
function fakeWindow(hash: string) {
  const listeners = new Set<() => void>();
  const target: HashTarget = {
    location: { hash },
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };
  return {
    target,
    listeners,
    /** Changes the fragment and fires hashchange, as the browser does. */
    navigate(next: string) {
      (target.location as { hash: string }).hash = next;
      for (const listener of Array.from(listeners)) {
        listener();
      }
    },
  };
}

describe('currentHashTarget', () => {
  it.each([
    ['#/sessions', { page: 'sessions' }],
    ['#/packs', { page: 'packs' }],
    ['#/settings', { page: 'settings' }],
    ['#/character', { page: 'character' }],
    [
      '#/character/sample-pack/unit-a',
      { page: 'character', character: 'sample-pack/unit-a' },
    ],
    ['', { page: 'sessions' }],
    ['#/editor', { page: 'sessions' }],
    ['#packs', { page: 'sessions' }],
    ['#/character/not a key', { page: 'sessions' }],
  ] as const)('%j -> %j', (hash, expected) => {
    expect(currentHashTarget(fakeWindow(hash).target)).toStrictEqual(expected);
  });
});

describe('followHashTarget', () => {
  it('reports the initial target at once', () => {
    const win = fakeWindow('#/packs');
    const onTarget = vi.fn<(next: PanelTarget) => void>();
    followHashTarget(win.target, onTarget);
    expect(onTarget.mock.calls).toStrictEqual([[{ page: 'packs' }]]);
  });

  it('reports the target after each hashchange, the character included', () => {
    const win = fakeWindow('#/sessions');
    const onTarget = vi.fn<(next: PanelTarget) => void>();
    followHashTarget(win.target, onTarget);
    win.navigate('#/character/sample-pack/unit-b');
    win.navigate('#/packs');
    expect(onTarget.mock.calls).toStrictEqual([
      [{ page: 'sessions' }],
      [{ page: 'character', character: 'sample-pack/unit-b' }],
      [{ page: 'packs' }],
    ]);
  });

  it('falls back to sessions for an unknown fragment', () => {
    const win = fakeWindow('#/packs');
    const onTarget = vi.fn<(next: PanelTarget) => void>();
    followHashTarget(win.target, onTarget);
    win.navigate('#/no-such-page');
    expect(onTarget).toHaveBeenLastCalledWith({ page: 'sessions' });
  });

  it('stops listening once cleaned up', () => {
    const win = fakeWindow('#/sessions');
    const onTarget = vi.fn<(next: PanelTarget) => void>();
    const stop = followHashTarget(win.target, onTarget);
    expect(win.listeners.size).toBe(1);
    stop();
    expect(win.listeners.size).toBe(0);
    win.navigate('#/packs');
    expect(onTarget).toHaveBeenCalledOnce();
  });
});
