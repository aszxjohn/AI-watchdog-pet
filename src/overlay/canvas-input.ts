/**
 * overlay/canvas-input (AD-14): the canvas's mouse handling, with the
 * preload API passed in: no DOM and no PixiJS types here, so it is
 * unit-tested under Node. main.ts forwards the DOM events (their client
 * coordinates are world coordinates) and the areas each drawn frame takes
 * the mouse over.
 *
 * - What takes the mouse is what the renderer last drew (Story 3.6): one
 *   area per drawn actor, its manifest `hitbox` times its 大小 at its
 *   place on screen, named by its session key, the one drawn on top last
 *   (renderer/scene.ts). Nothing takes the mouse before the first drawn
 *   frame, so no invisible region blocks clicks.
 * - Mouse moves and the cursor leaving the window go to pointer.ts, and
 *   each request it gives goes to main on `canvas:set-hover`. So does the
 *   `over: false` when the areas change under a still cursor that is no
 *   longer over one (the actor left, moved or stopped being drawn).
 * - A right-click on an actor goes to main on `canvas:context-menu`, named
 *   by the session key of the actor under the cursor (the one on top);
 *   onContextMenu says whether it was on one, to be preventDefault-ed.
 *   main pops that character's menu up on the canvas window (Story 4.3,
 *   main/windows/menu.ts); nothing here changes for it: the cursor was
 *   over the actor, so the canvas takes the mouse already, and once the
 *   menu closes, the next mouse move or change of areas decides
 *   click-through as ever. Its 暫停 empties the areas (nothing is drawn),
 *   which sends `over: false` if the canvas took the mouse.
 * - The left button down on an actor picks it up (Story 4.4,
 *   world/grab.ts: `begin` with the session key of the actor on top under
 *   the cursor); onMouseDown says whether it did, to be preventDefault-ed.
 *   Held, each mouse move drags it (`move`) and the button up puts it down
 *   (`move` to where it went up, then `end`). A move with the left button
 *   no longer down (its release missed: the screen locked, ...) puts it
 *   down there the same way, as does the left button down again. While
 *   the button is held nothing is decided about click-through: moves, the
 *   cursor leaving and changed areas send main nothing (the areas are
 *   still kept), so the canvas keeps the mouse even with the cursor off
 *   the actor (held back at the edge of the area); on release pointer.ts
 *   decides again with the cursor where it went up, as for a move there.
 *   The held actor leaving the stage (grab.ts ends the drag) changes
 *   nothing of that: the button is still down till it goes up. A
 *   right-click while held opens no menu and leaves the drag as it is
 *   (onContextMenu still says to preventDefault). A left press with
 *   Control is not a pick-up: macOS takes it as a right-click, whose
 *   context menu follows, as before. With nothing drawn (暫停) nothing
 *   takes the mouse, so a left click goes through. pointer.ts itself is
 *   not changed: holding only skips it for a while.
 */
import type { SessionKey } from '../shared/detection-events';
import type { IpcError, IpcResult } from '../shared/ipc';
import type { OverlayApi } from '../shared/preload-api';
import {
  areasChanged,
  hitTest,
  POINTER_START,
  pointerLeft,
  pointerMoved,
  type HitArea,
  type Point,
  type PointerStep,
} from './pointer';
import type { Grab } from './world/grab';

/** A mouse event's `button` for the left (main) button. */
const LEFT_BUTTON = 0;

/** The bit of a mouse event's `buttons` for the left (main) button. */
const LEFT_BUTTON_BIT = 1;

export interface CanvasInputOptions {
  /** `window.awp`; undefined when the preload did not load. */
  readonly api: Pick<OverlayApi, 'canvas'> | undefined;
  readonly logError?: (message: string) => void;
  /**
   * Picking an actor up (Story 4.4, world/grab.ts); without it the left
   * button picks nothing up.
   */
  readonly grab?: Pick<Grab, 'begin' | 'move' | 'end'>;
}

export interface CanvasInput {
  /** What takes the mouse now: the actors last drawn, top last. */
  setAreas(areas: readonly HitArea<SessionKey>[]): void;
  /**
   * The cursor moved to `point` (client coordinates), with `buttons` (the
   * event's bitmask) down; left out, the buttons are taken as they were.
   */
  onMouseMove(point: Point, buttons?: number): void;
  /** The cursor left the window. */
  onMouseLeave(): void;
  /**
   * A mouse button (the event's `button`) went down at `point`, Control
   * held or not. Returns whether it picked an actor up, which is then to be
   * preventDefault-ed.
   */
  onMouseDown(point: Point, button: number, ctrlKey?: boolean): boolean;
  /** A mouse button (the event's `button`) went up at `point`. */
  onMouseUp(point: Point, button: number): void;
  /**
   * A right-click at `point`. Returns whether it was on what takes the
   * mouse, which is then to be preventDefault-ed.
   */
  onContextMenu(point: Point): boolean;
}

/** Whether two lists of areas are the same, area by area. */
function sameAreas(
  a: readonly HitArea<SessionKey>[],
  b: readonly HitArea<SessionKey>[],
): boolean {
  return (
    a.length === b.length &&
    a.every((area, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        area.key === other.key &&
        area.x === other.x &&
        area.y === other.y &&
        area.width === other.width &&
        area.height === other.height
      );
    })
  );
}

export function createCanvasInput({
  api,
  logError = console.error,
  grab,
}: CanvasInputOptions): CanvasInput {
  /** What takes the mouse: the actors last drawn. */
  let areas: readonly HitArea<SessionKey>[] = [];
  let pointer = POINTER_START;
  /** Whether the left button is down since it picked an actor up. */
  let holding = false;

  function logFailure(channel: string, result: IpcResult<null>): void {
    if (!result.ok) {
      const error: IpcError = result.error;
      logError(`[overlay] ${channel}: ${error.code}: ${error.message}`);
    }
  }

  /** Keeps a pointer step's state and sends main its request, if any. */
  function apply(step: PointerStep): void {
    pointer = step.state;
    if (step.request === null || api === undefined) {
      return;
    }
    void api.canvas.setHover(step.request).then((result) => {
      logFailure('canvas:set-hover', result);
    });
  }

  /**
   * The left button is up at `point`: the held actor (if still there) is
   * put down there, and click-through decided again as for a move there,
   * even if putting it down throws.
   */
  function release(point: Point): void {
    holding = false;
    try {
      grab?.move(point);
      grab?.end();
    } finally {
      apply(pointerMoved(pointer, point, areas));
    }
  }

  return {
    setAreas(next) {
      if (sameAreas(next, areas)) {
        return;
      }
      areas = [...next];
      if (!holding) {
        apply(areasChanged(pointer, areas));
      }
    },

    onMouseMove(point, buttons) {
      if (!holding) {
        apply(pointerMoved(pointer, point, areas));
      } else if (buttons !== undefined && (buttons & LEFT_BUTTON_BIT) === 0) {
        // Its release was missed: put down where the cursor is now.
        release(point);
      } else {
        grab?.move(point);
      }
    },

    onMouseLeave() {
      if (!holding) {
        apply(pointerLeft(pointer));
      }
    },

    onMouseDown(point, button, ctrlKey = false) {
      if (button !== LEFT_BUTTON || ctrlKey || grab === undefined) {
        return false;
      }
      if (holding) {
        // Its release was missed: put down here first.
        release(point);
      }
      const hit = hitTest(point, areas);
      if (hit === undefined || !grab.begin(hit.key, point)) {
        return false;
      }
      holding = true;
      return true;
    },

    onMouseUp(point, button) {
      if (button === LEFT_BUTTON && holding) {
        release(point);
      }
    },

    onContextMenu(point) {
      if (holding) {
        // Mid-drag: no menu, and the drag goes on.
        return true;
      }
      const hit = hitTest(point, areas);
      if (hit === undefined) {
        return false;
      }
      if (api !== undefined) {
        void api.canvas.contextMenu(hit.key).then((result) => {
          logFailure('canvas:context-menu', result);
        });
      }
      return true;
    },
  };
}
