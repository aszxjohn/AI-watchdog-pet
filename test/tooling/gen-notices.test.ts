/**
 * `npm run notices` (scripts/gen-notices.mjs): which packages
 * THIRD-PARTY-NOTICES.txt lists and in what order, which files of a package
 * count as its licence, and the text that comes of it.
 *
 * Every lock file and node_modules here is made up, the ones `collect` reads
 * in a temporary folder, so nothing depends on what the repo has installed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  collect,
  licenseFiles,
  renderNotices,
  shippedPackages,
} from '../../scripts/gen-notices.mjs';
import { CHROMIUM_LICENSES } from '../../scripts/package-hooks.mjs';

const ELECTRON = {
  'node_modules/electron': { version: '45.2.1', license: 'MIT', dev: true },
};

describe('shippedPackages', () => {
  it('lists Electron first, then every package not marked dev, by name and then version', () => {
    const shipped = shippedPackages({
      packages: {
        '': { version: '0.1.0', license: 'MIT' },
        'node_modules/zeta': { version: '4.6.7', license: 'MIT' },
        'node_modules/tool': { version: '8.3.5', license: 'MIT', dev: true },
        ...ELECTRON,
        'node_modules/host/node_modules/nested': {
          version: '9.0.0',
          license: 'ISC',
        },
        'node_modules/nested': { version: '10.0.0', license: 'MIT' },
        'node_modules/host/node_modules/@scope/inner': {
          version: '1.0.0',
          license: 'Apache-2.0',
        },
        'node_modules/Upper': { version: '1.0.0', license: 'BSD-3-Clause' },
        'node_modules/host': { version: '2.0.0', license: 'MIT' },
      },
    });

    // By character code, not by the machine's language: `Upper` before
    // `host`, and 10.0.0 before 9.0.0. Where a package is installed does not
    // count: `nested` 9.0.0 has the path that sorts first.
    expect(shipped).toStrictEqual([
      {
        name: 'electron',
        version: '45.2.1',
        license: 'MIT',
        dir: 'node_modules/electron',
      },
      {
        name: '@scope/inner',
        version: '1.0.0',
        license: 'Apache-2.0',
        dir: 'node_modules/host/node_modules/@scope/inner',
      },
      {
        name: 'Upper',
        version: '1.0.0',
        license: 'BSD-3-Clause',
        dir: 'node_modules/Upper',
      },
      {
        name: 'host',
        version: '2.0.0',
        license: 'MIT',
        dir: 'node_modules/host',
      },
      {
        name: 'nested',
        version: '10.0.0',
        license: 'MIT',
        dir: 'node_modules/nested',
      },
      {
        name: 'nested',
        version: '9.0.0',
        license: 'ISC',
        dir: 'node_modules/host/node_modules/nested',
      },
      {
        name: 'zeta',
        version: '4.6.7',
        license: 'MIT',
        dir: 'node_modules/zeta',
      },
    ]);
  });

  it('lists a package that is installed in two places in one version once', () => {
    const shipped = shippedPackages({
      packages: {
        ...ELECTRON,
        'node_modules/b/node_modules/twice': {
          version: '1.0.0',
          license: 'MIT',
        },
        'node_modules/a/node_modules/twice': {
          version: '1.0.0',
          license: 'MIT',
        },
        'node_modules/twice': { version: '2.0.0', license: 'MIT' },
      },
    });

    // Of the two places, the one that sorts first, whatever their order in
    // the lock file.
    expect(
      shipped.map(({ name, version, dir }) => [name, version, dir]),
    ).toStrictEqual([
      ['electron', '45.2.1', 'node_modules/electron'],
      ['twice', '1.0.0', 'node_modules/a/node_modules/twice'],
      ['twice', '2.0.0', 'node_modules/twice'],
    ]);
  });

  it('lists Electron once when the lock file does not mark it dev', () => {
    const shipped = shippedPackages({
      packages: {
        'node_modules/alpha': { version: '1.0.0', license: 'MIT' },
        'node_modules/electron': { version: '45.2.1', license: 'MIT' },
      },
    });

    expect(shipped.map(({ name }) => name)).toStrictEqual([
      'electron',
      'alpha',
    ]);
  });

  it("gives '' as the licence of a package the lock file names none for", () => {
    const shipped = shippedPackages({
      packages: { ...ELECTRON, 'node_modules/silent': { version: '1.0.0' } },
    });

    expect(shipped[1]).toStrictEqual({
      name: 'silent',
      version: '1.0.0',
      license: '',
      dir: 'node_modules/silent',
    });
  });

  it.each(['optional', 'devOptional', 'link'] as const)(
    'throws, naming the package, for a shipped one marked %s',
    (mark) => {
      const lock = {
        packages: {
          ...ELECTRON,
          'node_modules/@scope/maybe': {
            version: '1.0.0',
            license: 'MIT',
            [mark]: true,
          },
        },
      };

      expect(() => shippedPackages(lock)).toThrow(
        `@scope/maybe: package-lock.json marks node_modules/@scope/maybe \`${mark}\`.`,
      );
    },
  );

  it('leaves out a dev package whatever else it is marked', () => {
    const shipped = shippedPackages({
      packages: {
        ...ELECTRON,
        'node_modules/tool-binary': {
          version: '1.0.0',
          license: 'MIT',
          dev: true,
          optional: true,
        },
      },
    });

    expect(shipped.map(({ name }) => name)).toStrictEqual(['electron']);
  });

  it('throws when the lock file has no Electron', () => {
    const lock = {
      packages: { 'node_modules/alpha': { version: '1.0.0', license: 'MIT' } },
    };

    expect(() => shippedPackages(lock)).toThrow(
      'electron: package-lock.json has no node_modules/electron.',
    );
    // An old lock file, which has no `packages` at all.
    expect(() => shippedPackages({})).toThrow(
      'electron: package-lock.json has no node_modules/electron.',
    );
  });

  it('throws, naming the package, for one without a version', () => {
    const lock = {
      packages: { ...ELECTRON, 'node_modules/vague': { license: 'MIT' } },
    };

    expect(() => shippedPackages(lock)).toThrow(
      'vague: package-lock.json gives node_modules/vague no version.',
    );
  });
});

describe('licenseFiles', () => {
  it('keeps the names that start with licence, license, copying or notice, in any case, by character code', () => {
    const names = [
      'package.json',
      'license.md',
      'NOTICE',
      'README.md',
      'LICENSE-v8',
      'LICENCE',
      'index.js',
      'COPYING.LESSER',
      'LICENSE',
      'Notice.txt',
      'my-license.txt',
      'unlicensed.js',
    ];
    const given = [...names];

    expect(licenseFiles(names)).toStrictEqual([
      'COPYING.LESSER',
      'LICENCE',
      'LICENSE',
      'LICENSE-v8',
      'NOTICE',
      'Notice.txt',
      'license.md',
    ]);
    expect(names).toStrictEqual(given);
  });

  it('finds none among other files', () => {
    expect(licenseFiles(['package.json', 'index.js'])).toStrictEqual([]);
  });
});

describe('renderNotices', () => {
  const HEADER = [
    'AI Watchdog Pet: third-party notices',
    '',
    'The installers of AI Watchdog Pet contain the software listed here. Each',
    'entry names the package, its version and its licence, followed by the licence',
    'files the package ships.',
    '',
    'Chromium and the other parts of Electron are covered by LICENSES.chromium.html,',
    'which is shipped next to this file.',
    '',
    'Generated by `npm run notices` from package-lock.json. Do not edit by hand.',
  ];
  const RULE = '='.repeat(80);

  it('writes the header, then each package under its name, version and licence, with every licence file it ships', () => {
    const text = renderNotices([
      {
        name: 'electron',
        version: '45.2.1',
        license: 'MIT',
        files: [{ name: 'LICENSE', text: 'Copyright (c) Some\n\nPermission.' }],
        declared: null,
      },
      {
        name: '@scope/two-files',
        version: '1.2.3',
        license: 'Apache-2.0',
        files: [
          { name: 'LICENSE', text: 'Apache text' },
          { name: 'NOTICE', text: '\nNotice text' },
        ],
        declared: null,
      },
    ]);

    expect(text).toBe(
      [
        ...HEADER,
        '',
        RULE,
        'electron 45.2.1',
        'License: MIT',
        RULE,
        '',
        '--- LICENSE ---',
        '',
        'Copyright (c) Some',
        '',
        'Permission.',
        '',
        RULE,
        '@scope/two-files 1.2.3',
        'License: Apache-2.0',
        RULE,
        '',
        '--- LICENSE ---',
        '',
        'Apache text',
        '',
        '--- NOTICE ---',
        '',
        '',
        'Notice text',
        '',
      ].join('\n'),
    );
  });

  it('says so for a package that ships no licence file, and lists what its package.json says', () => {
    const text = renderNotices([
      {
        name: 'bare',
        version: '0.0.1',
        license: 'MIT',
        files: [],
        declared: {
          license: 'MIT',
          author: 'Some One <one@example.com>',
          repository: '',
        },
      },
    ]);

    expect(text).toBe(
      [
        ...HEADER,
        '',
        RULE,
        'bare 0.0.1',
        'License: MIT',
        RULE,
        '',
        'This package ships no licence file. Its package.json says:',
        '',
        'license: MIT',
        'author: Some One <one@example.com>',
        'repository: (none)',
        '',
      ].join('\n'),
    );
  });

  it('is the header alone when nothing is listed, and the header names the file the packaging hook ships next to it', () => {
    const text = renderNotices([]);

    expect(text).toBe(`${HEADER.join('\n')}\n`);
    expect(text).toContain(CHROMIUM_LICENSES);
  });
});

describe('collect', () => {
  /** A package of a made-up install. */
  interface FakePackage {
    /** Its entry in the lock file. */
    readonly lock: Record<string, unknown>;
    /** Its files by path in its folder; left out, it is not installed. */
    readonly files?: Readonly<Record<string, string>>;
  }

  const ELECTRON_INSTALLED: Record<string, FakePackage> = {
    'node_modules/electron': {
      lock: ELECTRON['node_modules/electron'],
      files: {
        'package.json': JSON.stringify({ name: 'electron', license: 'MIT' }),
        LICENSE: 'Electron licence\n',
      },
    },
  };
  const ELECTRON_ENTRY = {
    name: 'electron',
    version: '45.2.1',
    license: 'MIT',
    files: [{ name: 'LICENSE', text: 'Electron licence' }],
    declared: null,
  };

  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'awp-notices-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  /** Writes `root`'s package-lock.json and node_modules for `packages`. */
  function install(packages: Record<string, FakePackage>): void {
    const locked = Object.fromEntries(
      Object.entries(packages).map(([dir, { lock }]) => [dir, lock]),
    );
    fs.writeFileSync(
      path.join(root, 'package-lock.json'),
      JSON.stringify({
        packages: { '': { version: '0.1.0', license: 'MIT' }, ...locked },
      }),
    );
    for (const [dir, { files }] of Object.entries(packages)) {
      for (const [name, content] of Object.entries(files ?? {})) {
        const file = path.join(root, ...dir.split('/'), ...name.split('/'));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
      }
    }
  }

  it("reads each shipped package's licence files, and nothing of a dev package", () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/several': {
        lock: { version: '2.0.0', license: 'Apache-2.0' },
        files: {
          'package.json': JSON.stringify({ license: 'Apache-2.0' }),
          'index.js': '',
          NOTICE: 'Notice text\n',
          'LICENSE-other': 'Other text\n',
          LICENSE: 'Apache text\n',
          // A folder with such a name is not a licence file.
          'licenses/extra.txt': 'not read\n',
        },
      },
      // Not installed: a dev package's folder is never looked at.
      'node_modules/tool': { lock: { version: '1.0.0', dev: true } },
    });

    expect(collect(root)).toStrictEqual([
      ELECTRON_ENTRY,
      {
        name: 'several',
        version: '2.0.0',
        license: 'Apache-2.0',
        files: [
          { name: 'LICENSE', text: 'Apache text' },
          { name: 'LICENSE-other', text: 'Other text' },
          { name: 'NOTICE', text: 'Notice text' },
        ],
        declared: null,
      },
    ]);
  });

  it('gives CRLF and CR line ends as LF, and drops a byte-order mark and the blank lines at the end', () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/windows-made': {
        lock: { version: '1.0.0' },
        files: {
          'package.json': '\uFEFF{ "license": "MIT" }\r\n',
          LICENSE: '\uFEFFThe MIT License\r\n\r\n  Copyright  \r\n\r\n \r\n',
          'LICENSE-old': '\nline one\rline two',
        },
      },
    });

    expect(collect(root)[1]).toStrictEqual({
      name: 'windows-made',
      version: '1.0.0',
      license: 'MIT',
      files: [
        // What is inside a line, and the blank lines before the end, stay.
        { name: 'LICENSE', text: 'The MIT License\n\n  Copyright  ' },
        { name: 'LICENSE-old', text: '\nline one\nline two' },
      ],
      declared: null,
    });
  });

  it('lists what package.json says for a package without a licence file', () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/as-objects': {
        lock: { version: '1.0.0', license: 'MIT' },
        files: {
          'package.json': JSON.stringify({
            license: { type: 'MIT', url: 'https://example.com/mit' },
            author: {
              name: 'Some One',
              email: 'one@example.com',
              url: 'https://example.com',
            },
            repository: { type: 'git', url: 'https://example.com/repo.git' },
          }),
        },
      },
      'node_modules/as-text': {
        lock: { version: '2.0.0', license: 'ISC' },
        files: {
          // Each value ends up on one line, whatever space it holds.
          'package.json': JSON.stringify({
            license: 'ISC',
            author: ' Some One\r\n  <one@example.com> ',
            repository: 'some/repo',
          }),
          'README.md': 'no licence here\n',
        },
      },
      'node_modules/says-nothing': {
        lock: { version: '3.0.0', license: 'MIT' },
        files: { 'package.json': '{}' },
      },
    });

    expect(collect(root).slice(1)).toStrictEqual([
      {
        name: 'as-objects',
        version: '1.0.0',
        license: 'MIT',
        files: [],
        declared: {
          license: 'MIT',
          author: 'Some One <one@example.com> (https://example.com)',
          repository: 'https://example.com/repo.git',
        },
      },
      {
        name: 'as-text',
        version: '2.0.0',
        license: 'ISC',
        files: [],
        declared: {
          license: 'ISC',
          author: 'Some One <one@example.com>',
          repository: 'some/repo',
        },
      },
      {
        name: 'says-nothing',
        version: '3.0.0',
        license: 'MIT',
        files: [],
        declared: { license: '', author: '', repository: '' },
      },
    ]);
  });

  it("takes the licence from the package's package.json when the lock file names none", () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/unlocked': {
        lock: { version: '1.0.0' },
        files: {
          'package.json': JSON.stringify({ license: 'BSD-3-Clause' }),
          LICENSE: 'BSD text\n',
        },
      },
    });

    expect(collect(root)[1]).toStrictEqual({
      name: 'unlocked',
      version: '1.0.0',
      license: 'BSD-3-Clause',
      files: [{ name: 'LICENSE', text: 'BSD text' }],
      declared: null,
    });
  });

  it('throws, naming the package, when neither the lock file nor its package.json names a licence', () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/@scope/unknown': {
        lock: { version: '1.0.0' },
        files: { 'package.json': '{}', LICENSE: 'Some text\n' },
      },
    });

    expect(() => collect(root)).toThrow(
      '@scope/unknown: neither package-lock.json nor node_modules/@scope/unknown/package.json names its licence.',
    );
  });

  it('throws, naming the package, when its folder does not exist', () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/host/node_modules/gone': {
        lock: { version: '1.0.0', license: 'MIT' },
      },
    });

    expect(() => collect(root)).toThrow(
      'gone: node_modules/host/node_modules/gone does not exist. Run `npm ci` first.',
    );
  });

  it('throws, naming the package, for a shipped one the lock file marks optional', () => {
    install({
      ...ELECTRON_INSTALLED,
      'node_modules/maybe': {
        lock: { version: '1.0.0', license: 'MIT', optional: true },
        files: { 'package.json': '{}', LICENSE: 'Some text\n' },
      },
    });

    expect(() => collect(root)).toThrow(
      'maybe: package-lock.json marks node_modules/maybe `optional`.',
    );
  });
});
