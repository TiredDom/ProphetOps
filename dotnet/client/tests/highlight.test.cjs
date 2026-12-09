const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load() {
  const file = path.join(__dirname, '..', 'src', 'highlight.ts');
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, strict: true },
  }).outputText;
  const ctx = { module: { exports: {} }, require };
  ctx.exports = ctx.module.exports;
  vm.runInNewContext(out, ctx, { filename: file });
  return ctx.module.exports;
}
const { highlightParts } = load();
const strongs = (s) => highlightParts(s).filter((p) => p.strong).map((p) => p.text);

test('highlights months and percentages, and keeps the text whole', () => {
  const s = 'Highest in October, 12.3% above Oct 2025';
  assert.deepEqual([...strongs(s)], ['October', '12.3%', 'Oct 2025']);
  assert.equal(highlightParts(s).map((p) => p.text).join(''), s);
});

test('highlights peso amounts with suffixes and ranges', () => {
  assert.deepEqual([...strongs('About ₱1.2M, between ₱900k to ₱1.5M')], ['₱1.2M', '₱900k to ₱1.5M']);
  assert.deepEqual([...strongs('Spend ₱12,500 now')], ['₱12,500']);
});

test('keeps the sign on a loss', () => {
  assert.deepEqual([...strongs('would leave −₱454,000 after costs; −₱1.2M to ₱300k')], ['−₱454,000', '−₱1.2M to ₱300k']);
});

test('treats May as a month only where it reads as one', () => {
  assert.deepEqual([...strongs('Sales may rise. May could come in higher')], []);
  assert.deepEqual([...strongs('Lower in May, 4% below April')], ['May', '4%', 'April']);
});

test('leaves plain sentences and markup alone', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(highlightParts('Little change expected'))), [{ text: 'Little change expected', strong: false }]);
  assert.deepEqual([...strongs('<b>5%</b>')], ['5%']);
});
