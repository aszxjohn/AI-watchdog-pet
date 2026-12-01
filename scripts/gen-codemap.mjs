// @ts-check
/**
 * `npm run codemap` / `npm run codemap:check`: writes CODEMAP.md, a one-line-
 * per-file map of the code so an agent can find where something lives
 * without searching the whole repo.
 *
 * Each line holds the file path, the first sentence of the file's header
 * comment, and the names the file exports. Covered: every source file under
 * src/, the non-test helpers under test/, and scripts/. Generated only, so it
 * costs nothing to keep current; CI runs the check mode and fails when the
 * committed map no longer matches the code.
 *
 *   node scripts/gen-codemap.mjs          rewrite CODEMAP.md
 *   node scripts/gen-codemap.mjs --check  exit 1 if CODEMAP.md is stale
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'CODEMAP.md');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const MAX_SUMMARY = 160;

/** Byte-order comparison, so the output is identical on every OS and locale. */
const byCodePoint = (/** @type {string} */ a, /** @type {string} */ b) =>
  a < b ? -1 : a > b ? 1 : 0;

/**
 * Repo-relative POSIX paths of the files under `dir` that pass `keep`.
 * @param {string} dir
 * @param {(rel: string) => boolean} keep
 * @returns {string[]}
 */
function listFiles(dir, keep) {
  const abs = path.join(ROOT, dir);
  if (!existsSync(abs)) return [];
  /** @type {string[]} */
  const found = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listFiles(rel, keep));
    else if (entry.isFile() && keep(rel)) found.push(rel);
  }
  return found;
}

/**
 * First sentence of the leading comment, without the `module/path:` prefix
 * the src headers start with.
 * @param {string[]} lines
 */
function summary(lines) {
  let i = 0;
  while (
    i < lines.length &&
    (lines[i].trim() === '' ||
      lines[i].startsWith('///') ||
      lines[i].startsWith('#!') ||
      lines[i].startsWith('// @ts-'))
  ) {
    i++;
  }
  /** @type {string[]} */
  const words = [];
  const first = lines[i]?.trim() ?? '';
  if (first.startsWith('/*')) {
    for (; i < lines.length; i++) {
      const raw = lines[i].trim();
      const text = raw
        .replace(/^\/\*+/, '')
        .replace(/\*+\/$/, '')
        .replace(/^\*\s?/, '')
        .trim();
      if (text) words.push(text);
      else if (words.length > 0) break;
      if (raw.endsWith('*/')) break;
    }
  } else if (first.startsWith('//')) {
    for (; i < lines.length && lines[i].trim().startsWith('//'); i++) {
      const text = lines[i]
        .trim()
        .replace(/^\/\/+\s?/, '')
        .trim();
      if (text) words.push(text);
      else if (words.length > 0) break;
    }
  }
  let text = words.join(' ').replace(/^[\w.@-]+(?:\/[\w.@-]+)+:\s+/, '');
  // Cut after the first sentence; "e.g." and the like do not end one.
  for (const end of text.matchAll(/[.!?](?=\s|$)/g)) {
    const upTo = text.slice(0, (end.index ?? 0) + 1);
    if (!/\b(?:e\.g|i\.e|etc|vs|cf)\.$/i.test(upTo)) {
      text = upTo;
      break;
    }
  }
  return text.length > MAX_SUMMARY
    ? `${text.slice(0, MAX_SUMMARY - 1)}…`
    : text;
}

/**
 * Exported names, in source order, without duplicates.
 * @param {string} source
 */
function exportsOf(source) {
  /** @type {string[]} */
  const names = [];
  const declaration =
    /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|const|let|var|class|type|interface|enum|namespace)\s+([\w$]+)/gm;
  const list = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;
  const star = /^export\s+\*\s+(?:as\s+([\w$]+)\s+)?from\s+['"]([^'"]+)['"]/gm;
  const anonymousDefault =
    /^export\s+default\s+(?!(?:abstract\s+)?(?:async\s+)?(?:function|class)\s+[\w$])/m;

  /** @type {Array<[number, string]>} */
  const hits = [];
  for (const m of source.matchAll(declaration)) hits.push([m.index ?? 0, m[1]]);
  for (const m of source.matchAll(list)) {
    for (const part of m[1].split(',')) {
      const name = part
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name) hits.push([m.index ?? 0, name]);
    }
  }
  for (const m of source.matchAll(star))
    hits.push([m.index ?? 0, m[1] ?? `* from ${m[2]}`]);
  const def = anonymousDefault.exec(source);
  if (def) hits.push([def.index, 'default']);

  hits.sort((a, b) => a[0] - b[0]);
  for (const [, name] of hits) if (!names.includes(name)) names.push(name);
  return names;
}

/** @param {string} rel */
function line(rel) {
  const source = readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r/g, '');
  const about = summary(source.split('\n'));
  const names = exportsOf(source);
  let text = `- \`${rel}\``;
  if (about) text += ` — ${about}`;
  if (names.length > 0) text += ` — exports: ${names.join(', ')}`;
  return text;
}

function render() {
  const files = [
    ...listFiles('src', (rel) => SOURCE.test(rel)),
    ...listFiles('test', (rel) => SOURCE.test(rel) && !TEST_FILE.test(rel)),
    ...listFiles('scripts', (rel) => SOURCE.test(rel)),
  ].sort(byCodePoint);

  /** @type {Map<string, string[]>} */
  const byDir = new Map();
  for (const rel of files) {
    const dir = path.posix.dirname(rel);
    const group = byDir.get(dir) ?? [];
    group.push(line(rel));
    byDir.set(dir, group);
  }

  const out = [
    '# Code map',
    '',
    '<!-- Generated by scripts/gen-codemap.mjs. Do not edit; run `npm run codemap`. -->',
    '',
    'One line per file: path — first sentence of its header comment — exported names.',
    'Covers src/, the non-test helpers under test/, and scripts/. Grep this file before searching the repo.',
    '',
  ];
  for (const dir of [...byDir.keys()].sort(byCodePoint)) {
    out.push(`## ${dir}`, '', ...(byDir.get(dir) ?? []), '');
  }
  return { text: `${out.join('\n').trimEnd()}\n`, count: files.length };
}

const { text, count } = render();
if (process.argv.slice(2).includes('--check')) {
  const current = existsSync(OUT)
    ? readFileSync(OUT, 'utf8').replace(/\r/g, '')
    : '';
  if (current !== text) {
    console.error(
      'CODEMAP.md is out of date. Run `npm run codemap` and commit the result.',
    );
    process.exit(1);
  }
  console.log(`CODEMAP.md is up to date (${count} files).`);
} else {
  writeFileSync(OUT, text);
  console.log(`CODEMAP.md written (${count} files).`);
}
