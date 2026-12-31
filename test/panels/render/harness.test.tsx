// @vitest-environment happy-dom
/**
 * The render tests' own tools (harness.tsx): the page snapshots are only as
 * good as domText, and the interaction tests only as honest as press and
 * enter, so those are checked here on a hand-made DOM. So is when a changed
 * URL fragment is heard, which every change of page in the tests leans on.
 */
import { describe, expect, it } from 'vitest';
import {
  buttonNamed,
  closePanel,
  domText,
  enter,
  fakeAwp,
  hashChanged,
  isDisabled,
  only,
  press,
  showPage,
  showPanel,
} from './harness';

function fragment(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

describe('domText', () => {
  it('writes one line an element, attributes in order, text runs joined', () => {
    const root = fragment(
      '<p id="a" class="x y">one<b>two</b>three</p><ul><li>四</li></ul>',
    );
    const paragraph = only(root, 'p');
    // Two text nodes side by side, as React leaves them for `{a}{b}`.
    paragraph.append(document.createTextNode('！'), '？');

    expect(domText(root)).toBe(
      [
        '<div>',
        '  <p id="a" class="x y">',
        '    "one"',
        '    <b>',
        '      "two"',
        '    "three！？"',
        '  <ul>',
        '    <li>',
        '      "四"',
      ].join('\n'),
    );
    root.remove();
  });

  it('adds what the attributes do not say: value, checked and focus', () => {
    const root = fragment(
      '<input id="t" type="text" value="old">' +
        '<input id="c" type="checkbox">' +
        '<input id="r" type="radio" checked>' +
        '<select id="s"><option value="a">A</option><option value="b">B</option></select>' +
        '<button type="button">去</button>',
    );
    only<HTMLInputElement>(root, '#t').value = 'new';
    only<HTMLInputElement>(root, '#c').checked = true;
    only<HTMLSelectElement>(root, '#s').value = 'b';
    only(root, 'button').focus();

    expect(domText(root)).toBe(
      [
        '<div>',
        '  <input id="t" type="text" value="old"> :value="new"',
        '  <input id="c" type="checkbox"> :checked=true',
        '  <input id="r" type="radio" checked=""> :checked=true',
        '  <select id="s"> :value="b"',
        '    <option value="a">',
        '      "A"',
        '    <option value="b">',
        '      "B"',
        '  <button type="button"> :focus',
        '    "去"',
      ].join('\n'),
    );
    root.remove();
  });
});

describe('acting on the page', () => {
  it('finds exactly one element or says how many there were', () => {
    const root = fragment(
      '<button>甲</button><button>乙</button><button>乙</button>',
    );

    expect(buttonNamed(root, '甲').textContent).toBe('甲');
    expect(() => buttonNamed(root, '乙')).toThrow('2 buttons');
    expect(() => only(root, 'a')).toThrow('0 elements');
    root.remove();
  });

  it('refuses what a user could not do', async () => {
    const root = fragment(
      '<button id="off" disabled>關</button>' +
        '<fieldset disabled><input id="in" type="text"></fieldset>' +
        '<input id="free" type="text">',
    );

    expect(isDisabled(only(root, '#off'))).toBe(true);
    expect(isDisabled(only(root, '#in'))).toBe(true);
    expect(isDisabled(only(root, '#free'))).toBe(false);
    await expect(press(only(root, '#off'))).rejects.toThrow('disabled');
    await expect(enter(only(root, '#in'), '1')).rejects.toThrow('disabled');
    await expect(press(root.querySelector('#none'))).rejects.toThrow('nothing');
    root.remove();
  });

  it('cannot push a StageView nothing subscribed to', async () => {
    const fake = fakeAwp();

    await expect(fake.push({} as never)).rejects.toThrow('subscribed');
  });
});

describe('the URL fragment', () => {
  it('is heard once a change, by the time the call settles, and never later', async () => {
    const heard: string[] = [];
    const listener = (): void => {
      heard.push(window.location.hash);
    };
    window.addEventListener('hashchange', listener);
    try {
      await showPanel('#/settings');

      expect(heard).toEqual(['#/settings']);

      await showPage('#/packs');

      expect(heard).toEqual(['#/settings', '#/packs']);

      // As when the page itself changes the fragment.
      window.location.hash = '#/sessions';
      await hashChanged();

      expect(heard).toEqual(['#/settings', '#/packs', '#/sessions']);

      await closePanel();

      expect(heard).toEqual(['#/settings', '#/packs', '#/sessions', '']);

      // happy-dom fires hashchange from a timer: none is still to come.
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });

      expect(heard).toHaveLength(4);
    } finally {
      window.removeEventListener('hashchange', listener);
    }
  });
});
