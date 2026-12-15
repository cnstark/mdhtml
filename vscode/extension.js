'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const drawioBlock = /^\s*```drawio(?:\s+[^\n]*)?\n[\s\S]*?^\s*```\s*$/im;
const drawioImage = /!\[[^\]\n]*\]\(\s*(?:<[^>\n]+\.drawio(?:[?#][^>\n]*)?>|[^\s)]+\.drawio(?:[?#][^\s)]*)?)(?:\s+["'][^"']*["'])?\s*\)/i;
const imageRef = /(!\[[^\]\n]*\]\(\s*)(<[^>\n]+>|[^\s)]+)([^\n)]*\))/g;
const fenceMark = /^ {0,3}(`{3,}|~{3,})/;

function escapeMarkdown(value) {
  return value.replace(/\\/g, '\\\\').replace(/<[/]script/gi, '<\\/script');
}

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 围栏代码块和行内代码不参与“是否需要内联渲染库”的判断，避免示例代码误触发。
function visibleMarkdown(value) {
  const lines = value.split('\n');
  const visible = [];
  let fence = null;
  for (const line of lines) {
    const match = line.match(fenceMark);
    if (match) {
      const run = match[1];
      const rest = line.slice(match[0].length);
      if (fence === null) fence = run;
      else if (run[0] === fence[0] && run.length >= fence.length && !rest.trim()) fence = null;
      continue;
    }
    if (fence === null) visible.push(line);
  }
  return visible.join('\n').replace(/(`+)([\s\S]*?)\1/g, '');
}

function markdownAssets(markdown) {
  const visible = visibleMarkdown(markdown);
  const languages = [];
  let fence = null;
  for (const line of markdown.split('\n')) {
    const match = line.match(fenceMark);
    if (!match) continue;
    const run = match[1];
    const rest = line.slice(match[0].length).trim();
    if (fence === null) {
      fence = run;
      if (rest) languages.push(rest.split(/\s+/)[0].toLowerCase());
    } else if (run[0] === fence[0] && run.length >= fence.length && !rest) {
      fence = null;
    }
  }
  return {
    math: /\$\$[\s\S]+?\$\$|\$(?=\S)[^$\n]*?[^\s$]\$/i.test(visible),
    mermaid: languages.includes('mermaid'),
    emoji: /:[a-z0-9_+\-]+:/i.test(visible),
  };
}

function assetScript(name, code) {
  return code ? `<script id="${name}-library">${code}</script>` : '';
}

// 自定义编辑器里本地改动只可能来自末尾批注块；宿主正文被外部修改时，
// 把批注块重放到新正文上，而不是让保存永久失败。
const annotationTail = /(^|\n)<!-- mdhtml-annotations\r?\n[\s\S]*?\r?\n-->[ \t]*(?:\r?\n)*$/;
function splitAnnotationTail(text) {
  const match = annotationTail.exec(text);
  if (!match) return {body: text, tail: ''};
  return {body: text.slice(0, match.index), tail: text.slice(match.index)};
}
function sameBody(left, right) {
  return left.replace(/\s+$/, '') === right.replace(/\s+$/, '');
}
function mergeAnnotationTail(hostText, localTail) {
  const host = splitAnnotationTail(hostText);
  if (!localTail) return host.tail ? host.body : hostText;
  if (host.tail) return host.body + localTail;
  const body = hostText.replace(/\s+$/, '');
  return body + (body ? '\n\n' : '') + localTail.replace(/^\n+/, '');
}

function buildWebviewHtml(template, markdown, {fileName = 'Markdown 文档', viewerCode = '', cspSource = '', resourceBase = '', documentUri = '', alwaysViewer = false, assetUrls = null} = {}) {
  const heading = markdown.match(/^#\s+(.+)$/m);
  const title = heading ? heading[1].trim() : fileName.replace(/\.md$/i, '');
  const viewer = alwaysViewer || drawioBlock.test(markdown) || drawioImage.test(markdown) ? `<script id="drawio-viewer">${viewerCode}</script>` : '';
  const resourceScript = resourceBase || documentUri ? `<script>window.mdhtmlResourceBase = ${JSON.stringify(resourceBase.replace(/\/?$/, '/')).replace(/</g, '\\u003c')};window.mdhtmlDocumentUri = ${JSON.stringify(documentUri).replace(/</g, '\\u003c')};</script>\n` : '';
  // 重资产（Temml/Mermaid/emoji）通过 webview 资源 URL 懒加载，不内联进 webview HTML。
  const assetScriptTag = assetUrls ? `<script>window.mdhtmlAssetUrls = ${JSON.stringify(assetUrls).replace(/</g, '\\u003c')};</script>\n` : '';
  // 本地预览承载模板内联库、drawio viewer 的 eval 和样式；data: 用于内嵌图片。
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${cspSource}; style-src 'unsafe-inline'; img-src data: ${cspSource}; connect-src ${cspSource}; font-src data:; frame-src ${cspSource}; worker-src blob: ${cspSource};">`;
  return template.replace('<head>', `<head>\n${csp}\n${assetScriptTag}`)
    .replace('<!--@@MATH_LIBRARY@@-->', '')
    .replace('<!--@@MERMAID_LIBRARY@@-->', '')
    .replace('<!--@@EMOJI_LIBRARY@@-->', '')
    .replace('@@TITLE@@', () => escapeHtml(title))
    .replace('<script id="md-source"', () => `${resourceScript}<script id="md-source"`)
    .replace('@@MD@@', () => escapeMarkdown(markdown))
    .replace('@@TEMPLATE_BASE64@@', Buffer.from(template, 'utf8').toString('base64'))
    .replace('<!--@@VIEWER@@-->', () => viewer);
}

// 把正文里的本地 .drawio 图片引用展开为 drawio 代码块；文件缺失时保留引用并返回警告。
// readFile(relativePath) 返回文件内容，读不到时返回 null。末尾批注 JSON 不参与替换。
async function expandDrawioImages(markdown, readFile) {
  const marker = markdown.match(/(^|\n)<!-- mdhtml-annotations\r?\n/);
  const start = marker ? marker.index + marker[1].length : -1;
  const body = start < 0 ? markdown : markdown.slice(0, start);
  const tail = start < 0 ? '' : markdown.slice(start);
  const warnings = new Set();
  const lines = body.match(/[^\n]*\n|[^\n]+$/g) || [];
  let fence = null;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const fenceLine = line.match(fenceMark);
    if (fenceLine) {
      const run = fenceLine[1];
      if (fence === null) fence = run;
      else if (run[0] === fence[0] && run.length >= fence.length && !line.slice(fenceLine[0].length).trim()) fence = null;
    }
    if (fence !== null || fenceLine) continue;

    let output = '';
    let last = 0;
    for (const match of line.matchAll(imageRef)) {
      output += line.slice(last, match.index);
      last = match.index + match[0].length;
      const raw = match[2];
      const destination = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
      const pathPart = destination.split(/[?#]/)[0];
      if (!/\.drawio$/i.test(pathPart) || /^(?:[a-z][a-z\d+.-]*:|\/\/|#|\/)/i.test(destination)) {
        output += match[0];
        continue;
      }
      let relative;
      try {
        relative = decodeURIComponent(pathPart);
      } catch {
        output += match[0];
        continue;
      }
      const xml = await readFile(relative);
      if (xml === null) {
        warnings.add(pathPart);
        output += match[0];
        continue;
      }
      output += `\n\n\`\`\`drawio\n${xml.trim()}\n\`\`\`\n\n`;
    }
    lines[index] = output + line.slice(last);
  }
  return {markdown: lines.join('') + tail, warnings: [...warnings]};
}

// 导出独立 .md.html：与 CLI build 相同，注入模板和可选的 drawio viewer，不包含 webview 专用 CSP。
function buildStandaloneHtml(template, markdown, {fileName = 'Markdown 文档', viewerCode = '', assets = {}} = {}) {
  const heading = markdown.match(/^#\s+(.+)$/m);
  const title = heading ? heading[1].trim() : fileName.replace(/\.md$/i, '');
  const viewer = drawioBlock.test(markdown) ? `<script id="drawio-viewer">${viewerCode}</script>` : '';
  return template.replace('<!--@@MATH_LIBRARY@@-->', () => assetScript('temml', assets.math || ''))
    .replace('<!--@@MERMAID_LIBRARY@@-->', () => assetScript('mermaid', assets.mermaid || ''))
    .replace('<!--@@EMOJI_LIBRARY@@-->', () => assetScript('emoji', assets.emoji || ''))
    .replace('@@TITLE@@', () => escapeHtml(title))
    .replace('@@MD@@', () => escapeMarkdown(markdown))
    .replace('@@TEMPLATE_BASE64@@', Buffer.from(template, 'utf8').toString('base64'))
    .replace('<!--@@VIEWER@@-->', () => viewer);
}

function activate(context) {
  const vscode = require('vscode');
  const resourcePath = (parentPath, localName) => {
    const developmentPath = path.join(root, parentPath);
    return fs.existsSync(developmentPath) ? developmentPath : path.join(__dirname, localName);
  };
  const resource = (parentPath, localName) => fs.readFileSync(resourcePath(parentPath, localName), 'utf8');
  const readAsset = name => fs.readFileSync(resourcePath(`vendor/${name}`, name), 'utf8');
  const template = resource('template.html', 'template.html');
  const viewerCode = resource('vendor/viewer-static.min.js', 'viewer-static.min.js');
  // 每个打开的 mdhtml 自定义编辑器；导出命令据此找到当前活动的 webview 文档。
  const editors = new Set();

  const isMarkdownDocument = document => !!document && document.uri.fsPath.toLowerCase().endsWith('.md');
  // 目录 URI 的 toString() 不带尾部斜杠，而相对图片路径要拼在目录后面；
  // 漏了斜杠时所有本地图片和 drawio 都会 404。
  const resourceBase = (webview, document) =>
    webview.asWebviewUri(vscode.Uri.joinPath(document.uri, '..')).toString().replace(/\/?$/, '/');
  const activeEditor = () => {
    for (const entry of editors) if (entry.panel.active) return entry;
    return null;
  };

  const exportMarkdown = async (document, markdown) => {
    const fileName = document.isUntitled ? 'document.md' : path.basename(document.uri.fsPath);
    const defaultUri = document.isUntitled ? undefined
      : vscode.Uri.file(path.join(path.dirname(document.uri.fsPath), `${fileName}.html`));
    const target = await vscode.window.showSaveDialog({
      defaultUri, saveLabel: '导出',
      filters: {'HTML 文件': ['html']}
    });
    if (!target) return {ok: false, canceled: true};
    try {
      let source = markdown;
      if (!document.isUntitled) {
        const readDrawio = async relativePath => {
          try {
            const file = vscode.Uri.joinPath(document.uri, '..', ...relativePath.replace(/\\/g, '/').split('/'));
            return Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8');
          } catch {
            return null;
          }
        };
        const expanded = await expandDrawioImages(markdown, readDrawio);
        source = expanded.markdown;
        for (const missing of expanded.warnings) {
          vscode.window.showWarningMessage(`drawio 文件不存在：${missing}`);
        }
      }
      const features = markdownAssets(source);
      const assets = {};
      if (features.math) assets.math = readAsset('temml.min.js');
      if (features.mermaid) assets.mermaid = readAsset('mermaid.min.js');
      if (features.emoji) assets.emoji = readAsset('emoji.js');
      const html = buildStandaloneHtml(template, source, {fileName, viewerCode, assets});
      await vscode.workspace.fs.writeFile(target, Buffer.from(html, 'utf8'));
      vscode.window.showInformationMessage(`已导出 ${path.basename(target.fsPath)}`);
      return {ok: true, path: target.fsPath};
    } catch (error) {
      const message = String(error.message || error);
      vscode.window.showErrorMessage(`导出失败：${message}`);
      return {ok: false, error: message};
    }
  };

  const provider = {
    resolveCustomTextEditor(document, webviewPanel) {
      const webview = webviewPanel.webview;
      // 默认根是工作区目录 + 扩展目录；单文件打开时图不在工作区，需补上文档所在目录。
      const localResourceRoots = (vscode.workspace.workspaceFolders || []).map(folder => folder.uri);
      if (!document.isUntitled) localResourceRoots.push(vscode.Uri.joinPath(document.uri, '..'));
      localResourceRoots.push(context.extensionUri);
      const developmentVendor = path.join(root, 'vendor');
      if (fs.existsSync(developmentVendor)) localResourceRoots.push(vscode.Uri.file(developmentVendor));
      webview.options = {enableScripts: true, localResourceRoots};
      const assetUrl = name => webview.asWebviewUri(vscode.Uri.file(resourcePath(`vendor/${name}`, name))).toString();
      const assetUrls = {
        math: assetUrl('temml.min.js'),
        mermaid: assetUrl('mermaid.min.js'),
        emoji: assetUrl('emoji.js')
      };
      webview.html = buildWebviewHtml(template, document.getText(), {
        fileName: path.basename(document.uri.fsPath), viewerCode, alwaysViewer: true,
        cspSource: webview.cspSource, resourceBase: resourceBase(webview, document),
        documentUri: document.uri.toString(), assetUrls
      });
      const entry = {document, panel: webviewPanel};
      editors.add(entry);
      let saveQueue = Promise.resolve();
      // 编辑器保存写入的文档内容；随后的 change 事件不再回传给 webview，避免回声。
      let webviewEcho = null;
      const changeListener = vscode.workspace.onDidChangeTextDocument(event => {
        if (event.document.uri.toString() !== document.uri.toString()) return;
        const text = event.document.getText();
        if (webviewEcho && webviewEcho.uri === event.document.uri.toString() && webviewEcho.text === text) {
          webviewEcho = null;
          return;
        }
        webviewEcho = null;
        webview.postMessage({type: 'setContent', markdown: text, documentUri: document.uri.toString(),
          resourceBase: resourceBase(webview, document)});
      });
      const messageListener = webview.onDidReceiveMessage(message => {
        if (!message || typeof message !== 'object') return;
        if (message.type === 'exportHtml') {
          if (typeof message.markdown !== 'string' || message.documentUri !== document.uri.toString()) {
            webview.postMessage({type: 'exportHtmlResult', ok: false, error: '文档已切换，请重试'});
            return;
          }
          exportMarkdown(document, message.markdown)
            .then(result => webview.postMessage({type: 'exportHtmlResult', ...result}));
          return;
        }
        if (message.type === 'confirm') {
          Promise.resolve(vscode.window.showWarningMessage(String(message.message || ''), {modal: true}, '删除'))
            .then(choice => webview.postMessage({type: 'confirmResult', id: message.id, confirmed: choice === '删除'}));
          return;
        }
        if (message.type !== 'save' || typeof message.markdown !== 'string') return;
        if (message.documentUri !== document.uri.toString()) {
          // 不能静默丢弃，否则 webview 的保存状态会一直卡住。
          webview.postMessage({type: 'saveResult', id: message.id, ok: false, error: '文档已切换，请重试保存'});
          return;
        }
        saveQueue = saveQueue.catch(() => {}).then(async () => {
          try {
            const before = document.getText();
            let targetText = message.markdown;
            if (before !== message.markdown) {
              if (before !== message.baseMarkdown) {
                const base = splitAnnotationTail(message.baseMarkdown);
                const local = splitAnnotationTail(message.markdown);
                if (!sameBody(base.body, local.body)) throw new Error('文档已更新，请检查批注后重试保存');
                targetText = mergeAnnotationTail(before, local.tail);
              }
              if (before !== targetText) {
                let start = 0;
                while (start < before.length && start < targetText.length &&
                  before[start] === targetText[start]) start++;
                let end = 0;
                while (end < before.length - start && end < targetText.length - start &&
                  before[before.length - 1 - end] === targetText[targetText.length - 1 - end]) end++;
                const edit = new vscode.WorkspaceEdit();
                edit.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(before.length - end)),
                  targetText.slice(start, targetText.length - end));
                webviewEcho = {uri: document.uri.toString(), text: targetText};
                try {
                  if (!await vscode.workspace.applyEdit(edit)) throw new Error('WorkspaceEdit 未能更新文档');
                } catch (error) {
                  webviewEcho = null;
                  throw error;
                }
              }
            }
            // applyEdit 只更新编辑器缓冲区（标签页会显示未保存）；mdhtml 的保存必须落盘。
            if (document.isDirty && !await document.save()) throw new Error('文档保存失败');
            // 把宿主最终文本回传，webview 用它更新 base（外部修改/格式化/EOL 归一化后仍能继续保存）。
            webview.postMessage({type: 'saveResult', id: message.id, ok: true, markdown: document.getText()});
          } catch (error) {
            webview.postMessage({type: 'saveResult', id: message.id, ok: false, error: String(error.message || error)});
          }
        });
      });
      webviewPanel.onDidDispose(() => {
        editors.delete(entry);
        changeListener.dispose();
        messageListener.dispose();
      });
    }
  };

  context.subscriptions.push(vscode.window.registerCustomEditorProvider('mdhtml.editor', provider,
    {webviewOptions: {retainContextWhenHidden: true}}));
  context.subscriptions.push(vscode.commands.registerCommand('mdhtml.openPreview', () => {
    if (activeEditor()) return;
    const editor = vscode.window.activeTextEditor;
    if (!isMarkdownDocument(editor?.document)) {
      vscode.window.showWarningMessage('请先打开一个 Markdown 文件');
      return;
    }
    return vscode.commands.executeCommand('vscode.openWith', editor.document.uri, 'mdhtml.editor');
  }));
  context.subscriptions.push(vscode.commands.registerCommand('mdhtml.exportHtml', async () => {
    const document = activeEditor()?.document || vscode.window.activeTextEditor?.document;
    if (!isMarkdownDocument(document)) {
      vscode.window.showWarningMessage('请先打开一个 Markdown 文件');
      return;
    }
    await exportMarkdown(document, document.getText());
  }));
}

function deactivate() {}

module.exports = {activate, deactivate, buildWebviewHtml, buildStandaloneHtml, expandDrawioImages, escapeMarkdown, markdownAssets, visibleMarkdown};
