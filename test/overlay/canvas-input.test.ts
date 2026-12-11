/**
 * overlay/canvas-input (AD-14, Story 3.6): the drawn actors' hit areas
 * take the mouse; hover requests go to main on `canvas:set-hover`; a
 * right-click on an actor asks main for its menu (Story 4.3); the left
 * button picks an actor up and the canvas keeps the mouse till it goes up
 * (Story 4.4, with a recording grab).
 */
import { describe, expect, it, vi } from 'vitest';
import { createCanvasInput } from '../../src/overlay/canvas-input';
import { hitTest, type HitArea, type Point } from '../../src/overlay/pointer';
import type { SessionKey } from '../../src/shared/detection-events';
import type { IpcResult } from '../../src/shared/ipc';
import type { OverlayApi } from '../../src/shared/preload-api';
import type { Grab } from '../../src/overlay/world/grab';

/** An actor's hitbox × 大小 at its place: x 1380..1440, y 776..886. */
const ONE: HitArea<SessionKey> = {
  key: 'demo:1',
  x: 1380,
  y: 776,
  width: 60,
  height: 110,
};
/** Another one, overlapping ONE's left part: x 1350..1400. */
const TWO: HitArea<SessionKey> = {
  key: 'claude-code:two',
  x: 1350,
  y: 790,
  width: 50,
  height: 96,
};

const INSIDE: Point = { x: 1420, y: 800 };
const ALSO_INSIDE: Point = { x: 1430, y: 880 };
const OUTSIDE: Point = { x: 100, y: 100 };
const OVERLAP: Point = { x: 1390, y: 820 };

const OK: IpcResult<null> = { ok: true, data: null };
const REJECTED: IpcResult<null> = {
  ok: false,
  error: { code: 'sender-rejected', message: 'nope' },
};

/** A fake overlay preload API that records the canvas requests, in order. */
function fakeApi(reply: IpcResult<null> = OK) {
  const calls: unknown[][] = [];
  const api: Pick<OverlayApi, 'canvas'> = {
    canvas: {
      async ready() {
        return OK;
      },
      async setHover(hover) {
        calls.push(['setHover', hover]);
        return reply;
      },
      async contextMenu(sessionKey) {
        calls.push(['contextMenu', sessionKey]);
        return reply;
      },
      async gpu() {
        return OK;
      },
    },
  };
  return { api, calls };
}

/**
 * A grab that records its calls into `calls` (with the canvas requests, so
 * their order shows) and picks up whatever `begin` is given, unless told
 * not to.
 */
function fakeGrab(
  calls: unknown[][],
  options: { picks?: boolean; endThrows?: boolean } = {},
): Pick<Grab, 'begin' | 'move' | 'end'> {
  return {
    begin(sessionKey, point) {
      calls.push(['begin', sessionKey, point]);
      return options.picks ?? true;
    },
    move(point) {
      calls.push(['move', point]);
    },
    end() {
      calls.push(['end']);
      if (options.endThrows === true) {
        throw new Error('putting down failed');
      }
    },
  };
}

function setup(
  options: {
    reply?: IpcResult<null>;
    picks?: boolean;
    endThrows?: boolean;
  } = {},
) {
  const { api, calls } = fakeApi(options.reply);
  const logError = vi.fn<(message: string) => void>();
  const input = createCanvasInput({
    api,
    logError,
    grab: fakeGrab(calls, options),
  });
  return { input, calls, logError };
}

function hover(seq: number, over: boolean) {
  return ['setHover', { seq, over }];
}

/** A mouse event's `button`: left, right. */
const LEFT = 0;
const RIGHT = 2;
/** A mouse event's `buttons`: left down, none down. */
const LEFT_DOWN = 1;
const NONE_DOWN = 0;

/** Picks up the actor under INSIDE (over it first, as main needs). */
function pickUp(t: ReturnType<typeof setup>): void {
  t.input.setAreas([ONE]);
  t.input.onMouseMove(INSIDE, NONE_DOWN);
  expect(t.input.onMouseDown(INSIDE, LEFT)).toBe(true);
}

describe('I/O matrix', () => {
  it('滑鼠: moving onto an actor turns click-through off (over: true), moving within it sends nothing, moving off turns it back on', () => {
    const { input, calls } = setup();
    input.setAreas([ONE]);

    input.onMouseMove(OUTSIDE);
    expect(calls).toStrictEqual([]);
    input.onMouseMove(INSIDE);
    expect(calls).toStrictEqual([hover(1, true)]);
    input.onMouseMove(ALSO_INSIDE);
    expect(calls).toStrictEqual([hover(1, true)]);
    input.onMouseMove(OUTSIDE);
    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
  });

  it('滑鼠: two actors overlap: the one drawn on top (last) is the one under the cursor; moving from one onto the other sends nothing', () => {
    const { input, calls } = setup();
    input.setAreas([ONE, TWO]);

    expect(hitTest(OVERLAP, [ONE, TWO])?.key).toBe(TWO.key);
    expect(hitTest(OVERLAP, [TWO, ONE])?.key).toBe(ONE.key);
    input.onMouseMove(OVERLAP);
    expect(calls).toStrictEqual([hover(1, true)]);
    input.onMouseMove(INSIDE);
    input.onMouseMove({ x: 1360, y: 880 });
    expect(calls).toStrictEqual([hover(1, true)]);
  });

  it('滑鼠: 右鍵 on an actor asks main for its menu (canvas:context-menu, the actor on top), says to preventDefault, and leaves click-through as it is (no menu opens yet)', () => {
    const { input, calls } = setup();
    input.setAreas([ONE, TWO]);
    input.onMouseMove(OVERLAP);

    expect(input.onContextMenu(OVERLAP)).toBe(true);
    expect(input.onContextMenu(INSIDE)).toBe(true);

    expect(calls).toStrictEqual([
      hover(1, true),
      ['contextMenu', TWO.key],
      ['contextMenu', ONE.key],
    ]);
  });

  it('滑鼠: 右鍵 anywhere else asks for nothing and says not to preventDefault', () => {
    const { input, calls } = setup();
    input.setAreas([ONE]);
    input.onMouseMove(OUTSIDE);

    expect(input.onContextMenu(OUTSIDE)).toBe(false);
    expect(calls).toStrictEqual([]);
  });

  it('加入與移出: the actor under a still cursor leaves: over: false with the next seq, and nothing takes the mouse there any more', () => {
    const { input, calls } = setup();
    input.setAreas([ONE]);
    input.onMouseMove(INSIDE);

    input.setAreas([]);

    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
    input.onMouseMove(ALSO_INSIDE);
    expect(input.onContextMenu(INSIDE)).toBe(false);
    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
  });

  it('示範方塊: nothing takes the mouse before the first drawn frame (no square, no demo-only area)', () => {
    const { input, calls } = setup();

    for (const point of [OUTSIDE, INSIDE, ALSO_INSIDE]) {
      input.onMouseMove(point);
      expect(input.onContextMenu(point)).toBe(false);
    }
    input.onMouseLeave();

    expect(calls).toStrictEqual([]);
  });
});

describe('I/O matrix', () => {
  it('捏起來: the left button down on an actor picks up the one on top under the cursor (begin with its session key and the cursor) and says to preventDefault; each move then drags it, with no hover request', () => {
    const t = setup();
    t.input.setAreas([ONE, TWO]);
    t.input.onMouseMove(OVERLAP, NONE_DOWN);

    expect(t.input.onMouseDown(OVERLAP, LEFT)).toBe(true);
    t.input.onMouseMove(INSIDE, LEFT_DOWN);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', TWO.key, OVERLAP],
      ['move', INSIDE],
    ]);
  });

  it('拖出 hitbox: held, the cursor off the actor, the actor moving or leaving the areas, and the cursor leaving the window send no over: false; the canvas keeps the mouse', () => {
    const t = setup();
    pickUp(t);

    t.input.onMouseMove(OUTSIDE, LEFT_DOWN);
    t.input.setAreas([{ ...ONE, x: 0 }]);
    t.input.setAreas([]);
    t.input.onMouseLeave();
    t.input.onMouseMove(OUTSIDE);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', OUTSIDE],
      ['move', OUTSIDE],
    ]);
  });

  it('放開: the left button up puts the actor down where it went up (move there, then end); click-through is decided again there: over: false off the actor, nothing on it', () => {
    const off = setup();
    pickUp(off);
    off.input.onMouseMove(OUTSIDE, LEFT_DOWN);

    off.input.onMouseUp(OUTSIDE, LEFT);

    expect(off.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', OUTSIDE],
      ['move', OUTSIDE],
      ['end'],
      hover(2, false),
    ]);

    const on = setup();
    pickUp(on);
    on.input.onMouseMove(ALSO_INSIDE, LEFT_DOWN);
    on.input.onMouseUp(ALSO_INSIDE, LEFT);

    expect(on.calls.slice(-2)).toStrictEqual([['move', ALSO_INSIDE], ['end']]);
    expect(on.calls).not.toContainEqual(hover(2, false));
  });

  it('放開: after it, moves are hover steps again and a click off the actor picks nothing up (it goes through)', () => {
    const t = setup();
    pickUp(t);
    t.input.onMouseUp(INSIDE, LEFT);

    t.input.onMouseMove(OUTSIDE, NONE_DOWN);
    expect(t.input.onMouseDown(OUTSIDE, LEFT)).toBe(false);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', INSIDE],
      ['end'],
      hover(2, false),
    ]);
  });

  it('只點一下: down and up without a move: begin, then end where it went up; click-through as it was', () => {
    const t = setup();
    pickUp(t);

    t.input.onMouseUp(INSIDE, LEFT);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', INSIDE],
      ['end'],
    ]);
  });

  it('漏掉放開: held, a move with the left button no longer down puts it down there and decides click-through there; so does the left button down again, before picking up anew', () => {
    const moved = setup();
    pickUp(moved);

    moved.input.onMouseMove(OUTSIDE, NONE_DOWN);
    moved.input.onMouseUp(OUTSIDE, LEFT);

    expect(moved.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', OUTSIDE],
      ['end'],
      hover(2, false),
    ]);

    const pressed = setup();
    pickUp(pressed);

    expect(pressed.input.onMouseDown(ALSO_INSIDE, LEFT)).toBe(true);
    expect(pressed.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', ALSO_INSIDE],
      ['end'],
      ['begin', ONE.key, ALSO_INSIDE],
    ]);
  });

  it('捏住時離場: the held actor gone from the areas sends nothing till the button goes up; then over: false, with the cursor over nothing', () => {
    const t = setup();
    pickUp(t);

    t.input.setAreas([]);
    expect(t.calls).toStrictEqual([hover(1, true), ['begin', ONE.key, INSIDE]]);

    t.input.onMouseUp(INSIDE, LEFT);
    expect(t.calls.slice(-3)).toStrictEqual([
      ['move', INSIDE],
      ['end'],
      hover(2, false),
    ]);
  });

  it('捏住時右鍵: a right-click mid-drag asks for no menu, says to preventDefault and leaves the drag as it is', () => {
    const t = setup();
    pickUp(t);

    expect(t.input.onMouseDown(INSIDE, RIGHT)).toBe(false);
    expect(t.input.onContextMenu(INSIDE)).toBe(true);
    t.input.onMouseUp(INSIDE, RIGHT);
    t.input.onMouseMove(ALSO_INSIDE, LEFT_DOWN);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      ['move', ALSO_INSIDE],
    ]);
  });

  it('暫停中: with nothing drawn nothing takes the mouse: the left button picks nothing up and is not preventDefault-ed', () => {
    const t = setup();
    t.input.setAreas([]);

    t.input.onMouseMove(INSIDE, NONE_DOWN);
    expect(t.input.onMouseDown(INSIDE, LEFT)).toBe(false);
    t.input.onMouseUp(INSIDE, LEFT);

    expect(t.calls).toStrictEqual([]);
  });
});

describe('createCanvasInput', () => {
  it('the left button off every actor, the right button, or the left with Control (a right-click on macOS, its menu as before) picks nothing up', () => {
    const t = setup();
    t.input.setAreas([ONE]);
    t.input.onMouseMove(INSIDE, NONE_DOWN);

    expect(t.input.onMouseDown(OUTSIDE, LEFT)).toBe(false);
    expect(t.input.onMouseDown(INSIDE, RIGHT)).toBe(false);
    expect(t.input.onMouseDown(INSIDE, LEFT, true)).toBe(false);
    expect(t.input.onContextMenu(INSIDE)).toBe(true);

    expect(t.calls).toStrictEqual([hover(1, true), ['contextMenu', ONE.key]]);
  });

  it('an actor grab does not pick up (not placed) is not held: no preventDefault, and moves are hover steps as ever', () => {
    const t = setup({ picks: false });
    t.input.setAreas([ONE]);
    t.input.onMouseMove(INSIDE, NONE_DOWN);

    expect(t.input.onMouseDown(INSIDE, LEFT)).toBe(false);
    t.input.onMouseMove(OUTSIDE, LEFT_DOWN);

    expect(t.calls).toStrictEqual([
      hover(1, true),
      ['begin', ONE.key, INSIDE],
      hover(2, false),
    ]);
  });

  it('putting down throws: click-through is still decided again and nothing stays held', () => {
    const t = setup({ endThrows: true });
    pickUp(t);

    expect(() => t.input.onMouseUp(OUTSIDE, LEFT)).toThrow(
      'putting down failed',
    );
    t.input.onMouseMove(INSIDE, NONE_DOWN);

    expect(t.calls.slice(-4)).toStrictEqual([
      ['move', OUTSIDE],
      ['end'],
      hover(2, false),
      hover(3, true),
    ]);
  });

  it('without a grab the left button picks nothing up', () => {
    const { api, calls } = fakeApi();
    const input = createCanvasInput({ api });
    input.setAreas([ONE]);
    input.onMouseMove(INSIDE);

    expect(input.onMouseDown(INSIDE, LEFT)).toBe(false);
    input.onMouseMove(OUTSIDE, LEFT_DOWN);

    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
  });

  it('游標離開視窗 while over sends over: false', () => {
    const { input, calls } = setup();
    input.setAreas([ONE]);
    input.onMouseMove(INSIDE);

    input.onMouseLeave();

    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
  });

  it('an area appearing under the last position seen waits for the next move', () => {
    const { input, calls } = setup();
    input.onMouseMove(INSIDE);

    input.setAreas([ONE]);
    expect(calls).toStrictEqual([]);

    input.onMouseMove(ALSO_INSIDE);
    expect(calls).toStrictEqual([hover(1, true)]);
  });

  it('the same areas again (every display frame) change nothing; a moved area is followed', () => {
    const { input, calls } = setup();
    input.setAreas([ONE]);
    input.onMouseMove(INSIDE);
    input.setAreas([{ ...ONE }]);
    expect(calls).toStrictEqual([hover(1, true)]);

    input.setAreas([{ ...ONE, x: 0 }]);
    expect(calls).toStrictEqual([hover(1, true), hover(2, false)]);
  });

  it('logs a rejected request', async () => {
    const { input, logError } = setup({ reply: REJECTED });
    input.setAreas([ONE]);

    input.onMouseMove(INSIDE);
    input.onContextMenu(INSIDE);
    input.onMouseMove(OUTSIDE);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(logError.mock.calls).toStrictEqual([
      ['[overlay] canvas:set-hover: sender-rejected: nope'],
      ['[overlay] canvas:context-menu: sender-rejected: nope'],
      ['[overlay] canvas:set-hover: sender-rejected: nope'],
    ]);
  });

  it('without a preload API it sends nothing but still says to preventDefault on an actor', () => {
    const input = createCanvasInput({ api: undefined });
    input.setAreas([ONE]);

    expect(() => {
      input.onMouseMove(INSIDE);
      input.onMouseLeave();
    }).not.toThrow();
    expect(input.onContextMenu(INSIDE)).toBe(true);
  });
});
