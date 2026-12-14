'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const template = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
const library = template.match(/<script id="marked-library">([\s\S]*?)<\/script>/)[1];
const config = template.match(/<script id="mdhtml-marked-config">([\s\S]*?)<\/script>/)[1];
const emoji = fs.readFileSync(path.join(root, 'vendor/emoji.js'), 'utf8');

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(library, sandbox);
vm.runInContext(emoji, sandbox);
vm.runInContext(config, sandbox);
const parse = markdown => sandbox.marked.parse(markdown, {gfm: true, breaks: false});
const state = () => sandbox.mdhtmlMarkdownState;

// 高亮：内部 Markdown 仍然生效。
assert.equal(parse('前 ==**高亮**== 后'), '<p>前 <mark><strong>高亮</strong></mark> 后</p>\n');
assert.equal(parse('代码 `==x==` 不转换').includes('<mark>'), false);

// 删除线仍然只认成对的 ~~。
assert.equal(parse('~x~ 与 ~~y~~'), '<p>~x~ 与 <del>y</del></p>\n');

// Wikilink 只渲染，不解析目标文件。
assert.equal(parse('[[页面A|别名]]'), '<p><span class="md-wikilink" data-target="页面A" title="wikilink: 页面A">别名</span></p>\n');
assert.equal(parse('[[页面B]]'), '<p><span class="md-wikilink" data-target="页面B" title="wikilink: 页面B">页面B</span></p>\n');

// 标签不能吃掉 C#，也不能把纯数字当成标签。
assert.equal(parse('#标签/子'), '<p><span class="md-tag">#标签/子</span></p>\n');
assert.equal(parse('C# 与 #123'), '<p>C# 与 #123</p>\n');

// emoji 短码。
assert.equal(parse('你好 :smile: 和 :+1:'), '<p>你好 😀 和 👍</p>\n');
assert.equal(parse('时间 10:30: 不变'), '<p>时间 10:30: 不变</p>\n');

// 脚注：定义从正文移出，引用编号按首次出现顺序，重复引用共用编号。
const footnote = parse('正文[^a] 再[^b] 又[^a]\n\n[^a]: 第一条 **脚注**\n[^b]: 第二条');
assert.match(footnote, /正文<sup class="footnote-ref" id="fnref-1-1"><a href="#fn-1">1<\/a><\/sup>/);
assert.match(footnote, /再<sup class="footnote-ref" id="fnref-2-1"><a href="#fn-2">2<\/a><\/sup>/);
assert.match(footnote, /又<sup class="footnote-ref" id="fnref-1-2"><a href="#fn-1">1<\/a><\/sup>/);
assert.doesNotMatch(footnote, /第一条 \*\*脚注\*\*/);
assert.deepEqual(Array.from(state().footnotes.order), ['a', 'b']);
assert.equal(state().footnotes.defs.get('a'), '第一条 **脚注**');

// 未定义引用的脚注保持原样。
assert.equal(parse('正文[^missing]'), '<p>正文[^missing]</p>\n');

// Callout：支持默认标题和自定义标题。
assert.match(parse('> [!NOTE]\n> 提示 **内容**'), /<div class="md-callout md-callout-note"><div class="md-callout-title">📝 Note<\/div><p>提示 <strong>内容<\/strong><\/p>/);
assert.match(parse('> [!WARNING] 自定义标题\n> 内容'), /md-callout-warning"><div class="md-callout-title">⚠️ 自定义标题<\/div>/);
assert.match(parse('> 普通引用'), /<blockquote>/);

// Front matter 只在文首生效；中间的 --- 仍然是分隔线。
assert.match(parse('---\ntitle: hi\n---\n\n正文'), /<pre class="md-frontmatter"><code class="language-yaml">title: hi<\/code><\/pre>/);
assert.match(parse('正文\n\n---\n\n后续'), /<hr>/);
assert.doesNotMatch(parse('正文\n\n---\n\n后续'), /md-frontmatter/);

// TOC 标记。
assert.match(parse('[toc]\n\n# 一级'), /<div class="md-toc-slot"><\/div><h1>一级<\/h1>/);

// 数学：块级和行内都变成占位符，TeX 原文保存在 state 中；货币不会被误判。
const math = parse('质能 $E=mc^2$ 和 $$a^2+b^2=c^2$$\n\n$$\n\\int_0^1 x dx\n$$\n\n价格 $5 与 $10 不变');
assert.match(math, /<span class="md-math" data-math-id="1"><\/span>/);
assert.match(math, /<span class="md-math md-math-display" data-math-id="2"><\/span>/);
assert.match(math, /<div class="md-math-block" data-math-id="0"><\/div>/);
assert.match(math, /价格 \$5 与 \$10 不变/);
assert.deepEqual(Array.from(state().math, item => [item.tex, item.display]), [
  ['\\int_0^1 x dx', true],
  ['E=mc^2', false],
  ['a^2+b^2=c^2', true],
]);
// 代码块里的 $ 和 == 不参与渲染。
assert.equal(parse('```\n$x$ ==y==\n```').includes('md-math'), false);

// 原有 GFM 功能不受影响。
assert.match(parse('| a | b |\n| - | - |\n| 1 | 2 |'), /<table>/);
assert.match(parse('- [x] 完成'), /type="checkbox"/);

console.log('Markdown 扩展：OK');
