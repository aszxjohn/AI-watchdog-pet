import { describe, expect, it } from 'vitest';
import {
  addedLines,
  findSensitive,
  parseNames,
} from '../../scripts/scan-sensitive.mjs';

// The samples are joined at run time, so this file does not trip the scanner.
const scan = (text: string) =>
  findSensitive([{ file: 'a.ts', line: 1, text }], {
    userName: 'some_one',
    names: ['Secret Hero', '秘密角色'],
  }).map((f) => f.rule);

describe('findSensitive', () => {
  it.each([
    ['私鑰', ['-----BEGIN RSA PRIVATE', 'KEY-----'].join(' ')],
    ['服務金鑰', `const k = '${'sk-' + 'ant-api03-'}${'x1'.repeat(12)}'`],
    ['服務金鑰', `${'ghp' + '_'}${'a1'.repeat(18)}`],
    [
      '登入權杖',
      `${'ey' + 'J'}${'a'.repeat(12)}.${'ey' + 'J'}${'b'.repeat(12)}`,
    ],
    ['密碼或金鑰的值', `pass${'word'}: 'hunter2hunter2'`],
    ['密碼或金鑰的值', `MY_API_${'KEY'}=abcdefgh1234`],
    ['個人路徑', '/Users/some_one/code'],
    ['個人路徑', String.raw`C:\Users\some_one\code`],
    ['個人路徑', '~/.claude/projects/-Users-some-one-code'],
    ['名稱清單:Secret Hero', 'the SECRET HERO pack'],
    ['名稱清單:秘密角色', '改成秘密角色的動作'],
  ])('reports %s', (rule, text) => {
    expect(scan(text)).toStrictEqual([rule]);
  });

  it.each([
    ['another user', '/Users/me/code and /Users/some_one_else/code'],
    ['a placeholder', `pass${'word'}: '<your password>'`],
    ['a plain word', `const sec${'ret'} = 'secret-character'`],
    ['a value read at run time', `const to${'ken'} = readToken()`],
    ['an allowed line', '/Users/some_one/x // scan-allow: 假資料'],
  ])('ignores %s', (_name, text) => {
    expect(scan(text)).toStrictEqual([]);
  });
});

it('reads only added lines, with their line numbers', () => {
  const diff = [
    'diff --git a/x y.md b/x y.md',
    '--- a/x y.md',
    '+++ b/x y.md\t',
    '@@ -3 +3,2 @@ title',
    '-old',
    '+new',
    '+++ b/not-a-header',
    '@@ -9,0 +11 @@',
    '+last',
    '',
  ].join('\n');
  expect(addedLines(diff)).toStrictEqual([
    { file: 'x y.md', line: 3, text: 'new' },
    { file: 'x y.md', line: 4, text: '++ b/not-a-header' },
    { file: 'x y.md', line: 11, text: 'last' },
  ]);
});

it('skips comments and blank lines in the name list', () => {
  expect(
    parseNames('# 清單\n\n Secret Hero # 註解\r\n秘密角色\n'),
  ).toStrictEqual(['Secret Hero', '秘密角色']);
});
