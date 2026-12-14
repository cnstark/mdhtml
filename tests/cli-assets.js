'use strict';

// 数学 / Mermaid / emoji 渲染库只在文档实际使用时内联；代码块里的示例不触发。
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdhtml-assets-'));

const run = name => {
  const result = spawnSync(path.join(root, 'mdhtml'), ['build', path.join(dir, `${name}.md`)], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return fs.readFileSync(path.join(dir, `${name}.md.html`), 'utf8');
};

try {
  fs.writeFileSync(path.join(dir, 'plain.md'), '# 普通\n\n文字和 `$x$`、`:smile:` 示例。\n\n~~~text\n$y$ :smile:\n```mermaid\n~~~\n');
  const plain = run('plain');
  assert.equal(plain.includes('<script id="temml-library">'), false);
  assert.equal(plain.includes('<script id="mermaid-library">'), false);
  assert.equal(plain.includes('<script id="emoji-library">'), false);

  fs.writeFileSync(path.join(dir, 'rich.md'), '# 富文档\n\n公式 $E=mc^2$，emoji :smile:。\n\n```mermaid\ngraph TD; A-->B;\n```\n');
  const rich = run('rich');
  assert.match(rich, /<script id="temml-library">/);
  assert.match(rich, /<script id="mermaid-library">/);
  assert.match(rich, /<script id="emoji-library">/);
  assert.equal(rich.includes('<!--@@MATH_LIBRARY@@-->'), false);
  assert.equal(rich.includes('<!--@@MERMAID_LIBRARY@@-->'), false);
  assert.equal(rich.includes('<!--@@EMOJI_LIBRARY@@-->'), false);

  // 重建后仍然能通过完整性校验。
  const check = spawnSync(path.join(root, 'mdhtml'), ['check', path.join(dir, 'rich.md.html')], {encoding: 'utf8'});
  assert.equal(check.status, 0, check.stderr);

  console.log('CLI 渲染资源按需内联：OK');
} finally {
  fs.rmSync(dir, {recursive: true, force: true});
}
