'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {buildWebviewHtml, buildStandaloneHtml, markdownAssets} = require('../vscode/extension');

const root = path.resolve(__dirname, '..');
const template = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
const viewerCode = fs.readFileSync(path.join(root, 'vendor/viewer-static.min.js'), 'utf8');
assert.equal(fs.readFileSync(path.join(root, 'vscode/template.html'), 'utf8'), template);
assert.equal(fs.readFileSync(path.join(root, 'vscode/viewer-static.min.js'), 'utf8'), viewerCode);
for (const asset of ['temml.min.js', 'mermaid.min.js', 'emoji.js']) {
  assert.equal(fs.readFileSync(path.join(root, 'vscode', asset), 'utf8'),
    fs.readFileSync(path.join(root, 'vendor', asset), 'utf8'));
}
// 数学 / Mermaid / emoji 是条件内联资源，模板里必须保留三个注入位。
for (const marker of ['<!--@@MATH_LIBRARY@@-->', '<!--@@MERMAID_LIBRARY@@-->', '<!--@@EMOJI_LIBRARY@@-->']) {
  assert.equal(template.split(marker).length - 1, 1);
}
// 1:1 分屏（约 960px）进入移动布局：正文占满宽度，大纲变成抽屉，批注在正文下方。
assert.match(template, /@media\(max-width:1100px\)\{\.layout\{flex-wrap:wrap\}#main\{flex:0 0 100%\}#notes-panel\{position:static;width:100%/);
assert.match(template, /const mobileOutline = window\.matchMedia\("\(max-width: 1100px\)"\)/);
// 移动布局的大纲是浮层抽屉，必须有不透明背景，否则正文会从下面透出。
assert.match(template, /@media\(max-width:1100px\)\{#outline\{background:var\(--page-bg\)/);
// 大纲支持到六级标题，父标题可逐个展开/折叠，默认展开到第 3 级。
assert.match(template, /viewer\.querySelectorAll\("h1,h2,h3,h4,h5,h6"\)/);
assert.match(template, /className = "outline-caret"/);
assert.match(template, /const expanded = node\.level < 3;/);
assert.match(template, /children\.hidden = !expanded;/);
// 内部滚动条尽量少占宽度：统一细滚动条，移动布局的批注列表跟随页面滚动。
assert.match(template, /::-webkit-scrollbar\{width:8px;height:8px\}/);
assert.match(template, /@media\(max-width:1100px\)\{#notes-panel\{max-height:none;display:block;overflow:visible\}/);
// 大纲不显示滚动条，也不为它预留宽度；批注面板悬停时才显示滚动条。
assert.match(template, /#outline::-webkit-scrollbar\{display:none!important\}/);
assert.match(template, /#notes-panel::-webkit-scrollbar-thumb\{background:transparent\}/);
// 批注栏可以像大纲栏一样整体隐藏：工具栏按钮切换 body 类，并同步按钮的展开状态与数量。
assert.match(template, /id="notes-panel-toggle"/);
assert.match(template, /aria-controls="notes-panel"/);
assert.match(template, /body\.notes-closed #notes-panel\{display:none\}/);
assert.match(template, /document\.body\.classList\.toggle\("notes-closed"\)/);
assert.match(template, /notesPanelToggle\.setAttribute\("aria-expanded", String\(!closed\)\)/);
assert.match(template, /document\.getElementById\("notes-panel-count"\)\.textContent/);
// 正文图片可点击放大。
assert.match(template, /id="image-lightbox"/);
assert.match(template, /target\.closest\("#viewer img, #preview img"\)/);
// 单个单元格内容超过最大宽度时在格内换行，整张表过宽时仍由外层容器横向滚动。
assert.match(template, /\.markdown-body \.table-scroll\{max-width:100%;overflow-x:auto\}/);
assert.match(template, /\.markdown-body \.table-scroll table\{display:table;width:max-content;max-width:none\}/);
assert.match(template, /\.markdown-body \.table-cell\{max-width:320px;white-space:normal;overflow-wrap:anywhere\}/);
assert.match(template, /wrapper\.className = "table-cell"/);
assert.match(template, /scroller\.className = "table-scroll"/);
// 正文宽度可调并记住选择：宽屏时减少两侧留白，最后一级铺满可用宽度。
assert.match(template, /id="width-control"/);
assert.match(template, /const WIDTH_LEVELS = \[640, 720, 800, 880, 1000, 1120, 1280, 1440, 1600, null\]/);
assert.match(template, /localStorage\.getItem\("mdhtml-content-width"\)/);
assert.match(template, /viewer\.style\.maxWidth = contentWidth === null \? "none" : `\$\{contentWidth\}px`/);
// VSCode webview 默认给 body 注入 var(--vscode-editor-foreground)；模板必须显式继承自身主题色，
// 否则 VSCode 暗色主题 + mdhtml 亮色时正文变成灰色。
assert.match(template, /body\{[^}]*color:inherit/);
// webview 还默认给 code 注入 --vscode-textPreformat-*（暗色主题下是深底黄字）；
// 行内代码必须显式给出 mdhtml 自己的配色，代码块使用 .hljs 主题色。
assert.match(template, /\.markdown-body :not\(pre\) > code\{background:#f4f6f8;color:#344551/);
assert.match(template, /:root\[data-theme="dark"\] \.markdown-body :not\(pre\) > code\{background:#202b33;color:#d6dee4\}/);
// webview 默认样式还会泄漏 html{scrollbar-color}、body 的 padding/font、链接色、引用底色和 kbd 配色。
// scrollbar-color 一旦非 auto，Chromium 会忽略模板的 ::-webkit-scrollbar 细滚动条（表格横向滚动条变黑）。
assert.match(template, /@supports selector\(::-webkit-scrollbar\)\{:root\{scrollbar-color:auto\}\}/);
assert.match(template, /body\{[^}]*padding:0[^}]*font-family:inherit[^}]*font-size:inherit/);
assert.match(template, /\.markdown-body a\{color:#0969da;text-decoration:underline\}/);
assert.match(template, /\.markdown-body blockquote\{color:#63717a;background:transparent\}/);
assert.match(template, /\.markdown-body kbd\{/);
assert.match(template, /:root\[data-theme="dark"\] \.markdown-body kbd\{/);
const markdown = '# 中文 & <标题> "引号"\n\n原样保留 </script>、<\\/script>、\\\\、$& 和 emoji 🌿\n';
const resourceBase = 'vscode-webview://test/文档</script>/';
const html = buildWebviewHtml(template, markdown, {fileName:'demo.md', viewerCode, cspSource:'vscode-resource:', resourceBase});
assert.match(html, /<meta http-equiv="Content-Security-Policy"/);
assert.match(html, /script-src 'unsafe-inline'/);
assert.match(html, /img-src data:/);
assert.match(html, /img-src data: vscode-resource:/);
assert.match(html, /connect-src vscode-resource:/);
assert.ok(html.indexOf('window.mdhtmlResourceBase') < html.indexOf('<script id="md-source"'));
// webview 下资源能取到但 src 文档渲染为空，改为读取同一文件后用 srcdoc 渲染。
assert.match(template, /await response\.text\(\)/);
assert.match(template, /frame\.srcdoc = text/);
assert.match(template, /frame\.addEventListener\("load"/);
// VSCode 下直接导航到资源 URL 只会得到空文档，因此不设 src；浏览器模式仍走 src。
assert.match(template, /if \(vscodeHost\) frame\.style\.visibility = "hidden";\s*else frame\.src = url;/);
assert.match(template, /if \(vscodeHost && !srcdocApplied\) return;/);
// archify 图提供独立的放大按钮，在浮层里用同一份交互 HTML 打开。
assert.match(template, /id="archify-lightbox"/);
assert.match(template, /tools\.className = "archify-tools"/);
// 放大按钮是悬浮在图右上角的放大镜图标，不显示文字。
assert.match(template, /zoomButton\.innerHTML = '<svg/);
assert.match(template, /zoomButton\.setAttribute\("aria-label", "放大查看架构图"\)/);
assert.match(template, /\.archify-tools\{position:absolute;top:8px;right:8px/);
assert.match(template, /function openArchifyLightbox\(/);
assert.match(template, /openArchifyLightbox\(url, srcdocText\)/);
assert.match(template, /frame\.srcdoc = srcdocText;/);
assert.match(template, /function closeArchifyLightbox\(/);
assert.match(template, /archify-lightbox-open/);
assert.ok(html.includes('window.mdhtmlResourceBase = "vscode-webview://test/文档\\u003c/script>/";'));
assert.match(html, /<title>中文 &amp; &lt;标题&gt; &quot;引号&quot;<\/title>/);
assert.equal(html.includes('</script>\n<script id="drawio-viewer">'), false);
assert.equal((html.match(/<script id="md-source" type="text\/markdown">([\s\S]*?)<\/script>/) || [])[1]
  .includes('</script>'), false);
const encoded = html.match(/<script id="md-source" type="text\/markdown">([\s\S]*?)<\/script>/)[1];
const decoded = encoded.replace(/<\\\/script/gi, '</script').replace(/\\\\/g, '\\');
assert.equal(decoded, markdown);
assert.equal(Buffer.from(html.match(/const TEMPLATE_BASE64 = "([^"]+)";/)[1], 'base64').toString('utf8'), template);

const diagram = buildWebviewHtml(template, '```drawio\n<mxGraphModel/>\n```\n', {viewerCode});
assert.ok(diagram.includes(`</script>\n<script id="drawio-viewer">${viewerCode}</script>\n<script id="mdhtml-app">`));
const diagramImage = buildWebviewHtml(template, '![](./x.drawio)\n', {viewerCode});
assert.ok(diagramImage.includes(`<script id="drawio-viewer">${viewerCode}</script>`));
assert.ok(buildWebviewHtml(template, '![](<./图 表.drawio>)\n', {viewerCode}).includes(`<script id="drawio-viewer">${viewerCode}</script>`));

// 重资产通过 webview 资源 URL 懒加载；CSP 必须放行资源域脚本和 Mermaid 的 blob worker。
const assetUrls = {math: 'vscode-resource:/temml.min.js', mermaid: 'vscode-resource:/mermaid.min.js', emoji: 'vscode-resource:/emoji.js'};
const assetHtml = buildWebviewHtml(template, '质能 $E=mc^2$\n', {viewerCode, cspSource: 'vscode-resource:', assetUrls});
assert.match(assetHtml, /script-src 'unsafe-inline' 'unsafe-eval' vscode-resource:/);
assert.match(assetHtml, /worker-src blob: vscode-resource:/);
assert.match(assetHtml, /window\.mdhtmlAssetUrls = \{"math":"vscode-resource:\/temml\.min\.js"/);
assert.equal(assetHtml.includes('<!--@@MATH_LIBRARY@@-->'), false);
// 独立导出只内联文档实际用到的渲染库。
const standalone = buildStandaloneHtml(template, '质能 $E=mc^2$\n\n```mermaid\ngraph TD; A-->B;\n```\n', {
  assets: {math: 'MATHCODE', mermaid: 'MERMAIDCODE'}
});
assert.match(standalone, /<script id="temml-library">MATHCODE<\/script>/);
assert.match(standalone, /<script id="mermaid-library">MERMAIDCODE<\/script>/);
assert.equal(standalone.includes('<script id="emoji-library">'), false);
assert.deepEqual(markdownAssets('普通文本 `$x$`\n\n```mermaid\ngraph TD;\n```'), {math: false, mermaid: true, emoji: false});
assert.deepEqual(markdownAssets('$x$ 和 :smile:'), {math: true, mermaid: false, emoji: true});

// archify 独立 HTML 文件通过 iframe 内嵌；webview 必须放行资源域，且单文件打开时能访问同目录。
assert.match(html, /frame-src vscode-resource:/);
assert.match(template, /lang\.trim\(\)\.toLowerCase\(\) === "archify"/);
assert.match(template, /class="archify-slot" data-archify-index/);
assert.match(template, /\.archify-frame\{display:block;width:100%;height:720px/);
assert.match(template, /const url = hostResourceUrl\(src\) \|\| src;/);
assert.match(template, /else frame\.src = url;/);
// 其他 Markdown 阅读器只认图片：图片 + <!-- mdhtml-archify --> 在渲染前合并成一个插槽。
assert.match(template, /function extractArchifyPreviews\(value, archifyBlocks\)/);
assert.match(template, /const prepared = extractArchifyPreviews\(value, archifyBlocks\);/);
assert.match(template, /marked\.parse\(prepared, \{gfm:true/);
const extension = fs.readFileSync(path.join(root, 'vscode/extension.js'), 'utf8');
assert.match(extension, /localResourceRoots/);
// 只允许本地相对 .html/.htm，避免把远程或绝对路径塞进 iframe。
const source = template.match(/function isLocalArchifySource\(src\) \{[\s\S]*?\n\}/)[0];
const isLocalArchifySource = new Function(`${source}; return isLocalArchifySource;`)();
assert.equal(isLocalArchifySource('./diagrams/web-app.html'), true);
assert.equal(isLocalArchifySource('diagrams/web-app.htm'), true);
assert.equal(isLocalArchifySource('./a.html?v=1#x'), true);
assert.equal(isLocalArchifySource('https://example.com/a.html'), false);
assert.equal(isLocalArchifySource('//example.com/a.html'), false);
assert.equal(isLocalArchifySource('/abs/a.html'), false);
assert.equal(isLocalArchifySource('#a.html'), false);
assert.equal(isLocalArchifySource('./a.txt'), false);
assert.equal(isLocalArchifySource('./a.html\nsecond.html'), false);
console.log('VSCode webview HTML: OK');
