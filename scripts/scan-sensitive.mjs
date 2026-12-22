// @ts-check
/**
 * Looks for content that must not reach this public repo: secrets, the home
 * path of whoever runs it, and the names on a local list.
 *
 * The pre-commit hook runs `--staged`, which reads only the lines the commit
 * adds, so old content never blocks an unrelated commit. `--all` reads every
 * tracked file. Findings print the place and the rule, never the secret.
 *
 * The name list is one name per line (`#` starts a comment) in
 * `info/sensitive-names.txt` inside the .git folder, so it is never committed.
 * A line that contains `scan-allow:` and a reason is skipped.
 *
 *   node scripts/scan-sensitive.mjs --staged  exit 1 on a finding
 *   node scripts/scan-sensitive.mjs --all     same, for all tracked files
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** @typedef {{ file: string, line: number, text: string }} Line */
/** @typedef {{ file: string, line: number, rule: string }} Finding */

const ALLOW = /scan-allow:\s*\S/;

/** @type {[rule: string, pattern: RegExp][]} */
const SECRET_RULES = [
  ['私鑰', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  [
    '服務金鑰',
    /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|\bsk-[\w-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{30,}|\bglpat-[\w-]{20,}|\bxox[abprs]-[\w-]{10,}|\bnpm_[A-Za-z0-9]{36}\b/,
  ],
  ['登入權杖', /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}/],
  [
    '密碼或金鑰的值',
    /(?:password|passwd|secret|api[_-]?key|(?:access|auth|refresh)[_-]?token)["']?\s*[:=]\s*["'](?![<$])(?=[^"'\s]*\d)[^"'\s]{8,}["']/i,
  ],
  [
    '密碼或金鑰的值',
    /^\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_KEY)[A-Z0-9_]*=["']?(?![<$"'])\S{8,}/,
  ],
];

const escapeRegExp = (/** @type {string} */ s) =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches `/Users/<name>` and the like, and the dashed form that Claude Code
 * uses in its folder names.
 * @param {string} userName
 */
function homePathPattern(userName) {
  const plain = escapeRegExp(userName);
  const dashed = escapeRegExp(userName.replace(/[^A-Za-z0-9]/g, '-'));
  return new RegExp(
    `[/\\\\](?:Users|home)[/\\\\]+${plain}(?![\\w.-])|-(?:Users|home)-${dashed}(?![A-Za-z0-9])`,
    'i',
  );
}

const fold = (/** @type {string} */ s) => s.normalize('NFKC').toLowerCase();

/** @param {string} text */
export function parseNames(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((name) => name !== '');
}

/**
 * @param {Iterable<Line>} lines
 * @param {{ userName: string, names: string[] }} options
 * @returns {Finding[]}
 */
export function findSensitive(lines, { userName, names }) {
  const homePath = homePathPattern(userName);
  const folded = names.map((name) => ({ name, key: fold(name) }));
  /** @type {Finding[]} */
  const found = [];
  for (const { file, line, text } of lines) {
    if (ALLOW.test(text)) continue;
    const rules = new Set(
      SECRET_RULES.filter(([, re]) => re.test(text)).map(([rule]) => rule),
    );
    if (homePath.test(text)) rules.add('個人路徑');
    const haystack = fold(text);
    for (const { name, key } of folded) {
      if (haystack.includes(key)) rules.add(`名稱清單:${name}`);
    }
    for (const rule of rules) found.push({ file, line, rule });
  }
  return found;
}

/**
 * The added lines of a `git diff -U0`. Hunk sizes are counted, so an added
 * line that itself looks like a diff header is still read as content.
 * @param {string} diff
 * @returns {Line[]}
 */
export function addedLines(diff) {
  /** @type {Line[]} */
  const lines = [];
  let file = '';
  let line = 0;
  let removed = 0;
  let added = 0;
  for (const row of diff.split('\n')) {
    if (removed > 0 && row.startsWith('-')) removed -= 1;
    else if (added > 0 && row.startsWith('+')) {
      lines.push({ file, line, text: row.slice(1) });
      line += 1;
      added -= 1;
    } else if (row.startsWith('+++ b/')) {
      file = row.slice('+++ b/'.length).replace(/\t$/, '');
    } else {
      const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
      if (hunk) {
        removed = Number(hunk[1] ?? 1);
        line = Number(hunk[2]);
        added = Number(hunk[3] ?? 1);
      }
    }
  }
  return lines;
}

const git = (/** @type {string[]} */ ...args) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
  });

/** File names are public too, so each is checked as line 0 of its file. */
const nameLines = (/** @type {string} */ list) =>
  list
    .split('\0')
    .filter((file) => file !== '')
    .map((file) => ({ file, line: 0, text: file }));

function stagedLines() {
  const base = ['diff', '--cached', '--no-renames', '--diff-filter=AMT'];
  return [
    ...nameLines(git(...base, '--name-only', '-z')),
    ...addedLines(
      git(
        ...base,
        '-U0',
        '--no-color',
        '--no-ext-diff',
        '--no-textconv',
        '--src-prefix=a/',
        '--dst-prefix=b/',
      ),
    ),
  ];
}

function trackedLines() {
  const root = git('rev-parse', '--show-toplevel').trim();
  const files = nameLines(git('ls-files', '-z', '--full-name', root));
  const contents = files.flatMap(({ file }) => {
    const abs = path.join(root, file);
    if (!existsSync(abs) || !statSync(abs).isFile()) return [];
    const text = readFileSync(abs, 'utf8');
    if (text.includes('\0')) return [];
    return text.split('\n').map((row, i) => ({ file, line: i + 1, text: row }));
  });
  return [...files, ...contents];
}

function main() {
  const mode = process.argv[2];
  if (mode !== '--staged' && mode !== '--all') {
    console.error('用法:node scripts/scan-sensitive.mjs --staged | --all');
    process.exitCode = 2;
    return;
  }
  const listFile = path.resolve(
    git('rev-parse', '--git-common-dir').trim(),
    'info/sensitive-names.txt',
  );
  const hasList = existsSync(listFile);
  if (!hasList) {
    console.error(`[掃描] 沒有名稱清單,這次不檢查名稱:${listFile}`);
  }
  const found = findSensitive(
    mode === '--staged' ? stagedLines() : trackedLines(),
    {
      userName: path.basename(os.homedir()),
      names: hasList ? parseNames(readFileSync(listFile, 'utf8')) : [],
    },
  );
  if (found.length === 0) return;
  for (const { file, line, rule } of found) {
    console.error(`[掃描] ${file}${line ? `:${line}` : '(檔名)'}  ${rule}`);
  }
  console.error(
    mode === '--staged'
      ? `[掃描] 找到 ${found.length} 處不該公開的內容,commit 已取消。改掉後重新 git add;確定是假資料,就在那一行加上「scan-allow: 原因」。`
      : `[掃描] 找到 ${found.length} 處。`,
  );
  process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
