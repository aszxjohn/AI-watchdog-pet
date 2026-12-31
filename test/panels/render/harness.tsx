/**
 * The panel render tests' tools (retro D7): they draw the panels' <App> in
 * happy-dom with a stand-in for `window.awp`, act on the page the way a
 * user's mouse and keyboard would, and write what was drawn as text
 * (domText), which the page snapshots in __snapshots__ are made of.
 *
 * A test file that uses this starts with `// @vitest-environment happy-dom`.
 * Every panel a test showed is taken down after it: the afterEach below,
 * which each test file gets because vitest loads this module anew for
 * every test file (`isolate`, its default).
 *
 * The panel is drawn without StrictMode: in a development build StrictMode
 * runs every effect twice, which the packaged app does not do, so call
 * counts would stop meaning anything.
 *
 * What happy-dom is not: a browser. It has no layout, no CSS and no real
 * scrolling; those stay with the e2e tests. Like a browser it fires
 * `hashchange` once `location.hash` changed, but from a timer, a moment
 * later: whatever here changes the URL fragment waits for that event
 * (setHash), so no test hears a change after the call that made it, nor
 * one left over by the test before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, vi, type Mock } from 'vitest';
import { App } from '../../../src/panels/App';
import type { IpcError } from '../../../src/shared/ipc';
import type { PanelsApi } from '../../../src/shared/preload-api';
import type { StageViewSnapshot } from '../../../src/shared/stage-view';

// React runs act() quietly only where this is set.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any function
type AnyFunction = (...args: any[]) => any;

/** `T` with each of its methods a vitest mock of that method. */
export type Mocks<T> = {
  readonly [K in keyof T]: T[K] extends AnyFunction ? Mock<T[K]> : Mocks<T[K]>;
};

/** A stand-in for `window.awp` in the panels renderer. */
export interface FakeAwp {
  /** What the panel is given. */
  readonly awp: PanelsApi;
  /**
   * The same methods as mocks, to read what the panel sent or to change a
   * reply (`calls.settings.patch.mockImplementationOnce(...)`, or a
   * manualCall from test/helpers/manual-patch to keep a reply waiting).
   */
  readonly calls: Mocks<PanelsApi>;
  /** The function `stageView.subscribe` handed back. */
  readonly unsubscribe: Mock<() => void>;
  /** Main pushes a StageView; the page has caught up when this settles. */
  push(snapshot: StageViewSnapshot): Promise<void>;
  /** Main could not hand over a StageView. */
  failStageView(error: IpcError): Promise<void>;
}

/** What settings.patch answers unless a test says otherwise. */
export const PATCH_APPLIED = {
  ok: true,
  data: { rev: 8, merged: false, saved: true },
} as const;

/** What every call that answers null answers unless a test says otherwise. */
export const DONE = { ok: true, data: null } as const;

/** The version getVersion answers unless a test says otherwise. */
export const FAKE_VERSION = '9.9.9';

/**
 * A new stand-in. Every call succeeds at once; `stageView.subscribe` keeps
 * the panel's listeners for push and failStageView and pushes nothing by
 * itself.
 */
export function fakeAwp(): FakeAwp {
  let listener: ((snapshot: StageViewSnapshot) => void) | undefined;
  let onError: ((error: IpcError) => void) | undefined;
  const unsubscribe = vi.fn<() => void>();
  const calls: Mocks<PanelsApi> = {
    app: {
      getVersion: vi.fn<PanelsApi['app']['getVersion']>(async () => ({
        ok: true,
        data: FAKE_VERSION,
      })),
    },
    settings: {
      get: vi.fn<PanelsApi['settings']['get']>(async () => {
        // The panels read settings from StageView only (AD-20).
        throw new Error('the panels never call settings.get');
      }),
      patch: vi.fn<PanelsApi['settings']['patch']>(async () => PATCH_APPLIED),
    },
    pool: {
      setReleased: vi.fn<PanelsApi['pool']['setReleased']>(async () => DONE),
      setReleasedMany: vi.fn<PanelsApi['pool']['setReleasedMany']>(
        async () => DONE,
      ),
      setLocked: vi.fn<PanelsApi['pool']['setLocked']>(async () => DONE),
      setLockOn: vi.fn<PanelsApi['pool']['setLockOn']>(async () => DONE),
    },
    demo: {
      pickCharacter: vi.fn<PanelsApi['demo']['pickCharacter']>(
        async () => DONE,
      ),
      pickState: vi.fn<PanelsApi['demo']['pickState']>(async () => DONE),
      stop: vi.fn<PanelsApi['demo']['stop']>(async () => DONE),
      setDraft: vi.fn<PanelsApi['demo']['setDraft']>(async () => DONE),
    },
    packs: {
      choose: vi.fn<PanelsApi['packs']['choose']>(async () => DONE),
      confirm: vi.fn<PanelsApi['packs']['confirm']>(async () => DONE),
      export: vi.fn<PanelsApi['packs']['export']>(async () => DONE),
      remove: vi.fn<PanelsApi['packs']['remove']>(async () => ({
        ok: true,
        data: { ok: true },
      })),
    },
    stageView: {
      subscribe: vi.fn<PanelsApi['stageView']['subscribe']>(
        (nextListener, nextOnError) => {
          listener = nextListener;
          onError = nextOnError;
          return unsubscribe;
        },
      ),
    },
  };
  return {
    awp: calls,
    calls,
    unsubscribe,
    async push(snapshot) {
      const current = listener;
      if (current === undefined) {
        throw new Error('nothing has subscribed to StageView yet');
      }
      await step(() => {
        current(snapshot);
      });
    },
    async failStageView(error) {
      const current = onError;
      if (current === undefined) {
        throw new Error('nothing listens for StageView errors yet');
      }
      await step(() => {
        current(error);
      });
    },
  };
}

interface Shown {
  readonly root: Root;
  readonly container: HTMLElement;
}

const shown: Shown[] = [];

/**
 * Settles once happy-dom has nothing left to do. What these tests wait
 * for: the `hashchange` happy-dom fires from a timer after `location.hash`
 * changed.
 */
function domSettled(): Promise<void> {
  return (
    window as unknown as {
      readonly happyDOM: { waitUntilComplete(): Promise<void> };
    }
  ).happyDOM.waitUntilComplete();
}

/**
 * Sets the URL fragment and waits until happy-dom has fired `hashchange`
 * for it (it fires none when the fragment was `hash` already), so a panel
 * that is up has caught up, and nothing is fired later.
 */
async function setHash(hash: string): Promise<void> {
  await act(async () => {
    window.location.hash = hash;
    await domSettled();
  });
}

/** Takes down every panel showPanel put up and clears the URL fragment. */
export async function closePanel(): Promise<void> {
  for (const { root, container } of shown.splice(0)) {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  }
  await setHash('');
}

afterEach(closePanel);

export interface PanelOptions {
  /** The stand-in to give the panel; a new one when left out. */
  readonly fake?: FakeAwp;
  /**
   * The first StageView main pushes. Left out (or null), nothing is pushed
   * and the pages stay at 讀取中….
   */
  readonly snapshot?: StageViewSnapshot | null;
  /** false: as if the preload never loaded, so the panel gets no `awp`. */
  readonly preload?: boolean;
}

export interface Panel {
  /** The element the panel is drawn in. */
  readonly container: HTMLElement;
  readonly fake: FakeAwp;
}

/**
 * Opens the panel at the URL fragment `hash` (`#/settings`, `#/packs`...),
 * as main does when it loads the page, and pushes the first StageView.
 */
export async function showPanel(
  hash: string,
  options: PanelOptions = {},
): Promise<Panel> {
  const fake = options.fake ?? fakeAwp();
  // Before the panel is up: it starts on this fragment, it is not told.
  await setHash(hash);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  shown.push({ root, container });
  await act(async () => {
    root.render(<App awp={options.preload === false ? undefined : fake.awp} />);
  });
  if (options.snapshot !== undefined && options.snapshot !== null) {
    await fake.push(options.snapshot);
  }
  return { container, fake };
}

/**
 * Runs `action` and lets the page catch up with it: React's updates, its
 * effects, and replies that were already on their way.
 */
export async function step(action: () => void = () => {}): Promise<void> {
  await act(async () => {
    action();
  });
}

/**
 * Lets the panel hear that the page itself changed the URL fragment (the
 * character picker, 留下): happy-dom fires that `hashchange` from a timer,
 * and this waits for it. Until a test calls this, the panel may or may not
 * have heard yet; after it, it has.
 */
export async function hashChanged(): Promise<void> {
  await act(async () => {
    await domSettled();
  });
}

/**
 * Changes the URL fragment to `hash`, as a side navigation link, a tray
 * choice or a canvas menu choice does; the panel has heard when this
 * settles.
 */
export async function showPage(hash: string): Promise<void> {
  await setHash(hash);
}

/**
 * Whether a user can do nothing with `element`: it is disabled itself, or
 * sits in a disabled fieldset (which is how the pages disable a whole group
 * while a request is on its way).
 */
export function isDisabled(element: Element): boolean {
  return (
    (element as { disabled?: unknown }).disabled === true ||
    element.closest('fieldset[disabled]') !== null
  );
}

function usable(element: Element | null | undefined, verb: string): Element {
  if (element === null || element === undefined) {
    throw new Error(`there is nothing to ${verb}`);
  }
  if (isDisabled(element)) {
    throw new Error(`a user cannot ${verb} a disabled control`);
  }
  return element;
}

/** Clicks a button, a checkbox or a radio button. */
export async function press(
  element: Element | null | undefined,
): Promise<void> {
  const target = usable(element, 'press');
  if (!(target instanceof HTMLElement)) {
    throw new Error('only an HTML element can be pressed');
  }
  await step(() => {
    target.click();
  });
}

/**
 * Types `value` into a text field, drags a slider to it, or picks the
 * option with that value in a drop-down.
 */
export async function enter(
  element: Element | null | undefined,
  value: string,
): Promise<void> {
  const target = usable(element, 'change');
  const isSelect = target instanceof HTMLSelectElement;
  if (!isSelect && !(target instanceof HTMLInputElement)) {
    throw new Error('only an input or a select takes a value');
  }
  // React watches `value` on the element itself; the prototype's setter is
  // how a real edit gets past that, so React sees the change.
  const setValue = Object.getOwnPropertyDescriptor(
    isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype,
    'value',
  )?.set;
  if (setValue === undefined) {
    throw new Error('this DOM has no value setter');
  }
  await step(() => {
    setValue.call(target, value);
    target.dispatchEvent(
      new Event(isSelect ? 'change' : 'input', { bubbles: true }),
    );
  });
}

/** The one element under `root` that matches `selector`. */
export function only<E extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): E {
  const found = root.querySelectorAll<E>(selector);
  const [first] = found;
  if (found.length !== 1 || first === undefined) {
    throw new Error(`${found.length} elements match ${selector}, not one`);
  }
  return first;
}

/** The one button under `root` whose text is exactly `text`. */
export function buttonNamed(root: ParentNode, text: string): HTMLButtonElement {
  const found = Array.from(root.querySelectorAll('button')).filter(
    (button) => button.textContent === text,
  );
  const [first] = found;
  if (found.length !== 1 || first === undefined) {
    throw new Error(`${found.length} buttons are named ${text}, not one`);
  }
  return first;
}

/** What an element holds that its attributes do not say. */
function liveState(element: Element): string {
  let state = '';
  if (element instanceof HTMLInputElement) {
    state +=
      element.type === 'checkbox' || element.type === 'radio'
        ? ` :checked=${String(element.checked)}`
        : ` :value=${JSON.stringify(element.value)}`;
  } else if (
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  ) {
    state += ` :value=${JSON.stringify(element.value)}`;
  }
  if (element === element.ownerDocument.activeElement) {
    state += ' :focus';
  }
  return state;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;

function describeElement(
  element: Element,
  depth: number,
  lines: string[],
): void {
  const indent = '  '.repeat(depth);
  let line = `${indent}<${element.tagName.toLowerCase()}`;
  for (const attribute of Array.from(element.attributes)) {
    line += ` ${attribute.name}=${JSON.stringify(attribute.value)}`;
  }
  lines.push(`${line}>${liveState(element)}`);
  // Text nodes next to each other are one run of text, as in HTML.
  let text = '';
  const endText = (): void => {
    if (text !== '') {
      lines.push(`${indent}  ${JSON.stringify(text)}`);
      text = '';
    }
  };
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === TEXT_NODE) {
      text += child.textContent ?? '';
    } else if (child.nodeType === ELEMENT_NODE) {
      endText();
      describeElement(child as Element, depth + 1, lines);
    }
  }
  endText();
}

/**
 * What is drawn under `root`, as text: one line an element, indented by
 * depth, with its attributes in the order the DOM holds them, then one
 * line for each run of text. After the `>`, what the attributes do not
 * say: `:value` for a field, a slider or a drop-down, `:checked` for a
 * checkbox or a radio button, `:focus` on the element that has the focus.
 */
export function domText(root: Element): string {
  const lines: string[] = [];
  describeElement(root, 0, lines);
  return lines.join('\n');
}
