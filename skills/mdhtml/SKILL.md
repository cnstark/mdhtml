---
name: mdhtml
description: "操作 mdhtml 单文件文档：批注与 drawio 的格式和编辑流程。"
version: 0.1.0
author: stark (cnstark), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Markdown, Annotation, Drawio, Quine]
    related_skills: [single-file-html-apps]
---

# mdhtml 文档操作

mdhtml 把 Markdown 转成自包含的 `.md.html`（应用代码 + md 源码内联，quine 模式）。本 skill 指导 agent 正确读写这类文件，重点是批注和 drawio。

## When to Use

- 需要读取/修改 `.md.html` 文档的内容、批注或 drawio 图
- 需要把 `.md` 与 `.md.html` 互转
- Don't use for: 用浏览器交互式查看文档（直接打开文件即可，无需本 skill）

## 核心规则：不要直接编辑 .md.html

产物文件含全部内联应用代码（含 drawio 时约 5MB）。**一切修改走 extract → 改 md → build**：

```bash
mdhtml extract 文档.md.html > 文档.md     # 提取（含批注注释块）
# ... 编辑 文档.md ...
mdhtml build 文档.md                      # 重新生成，含图片内联加 --embed-images
mdhtml check 文档.md.html                 # 校验
```

build 会覆盖同名 `.md.html`；模板升级（仓库里 template.html 变了）后旧文件重新 build 即完成升级。

## 扩展 Markdown 语法

渲染层支持（与 VSCode Office/Lute 对齐，可直接写在 `.md` 里）：

- 数学：`$E=mc^2$`、`$$…$$`（Temml/MathML）
- Mermaid：` ```mermaid ` 围栏
- 脚注：正文 `[^id]`，定义 `[^id]: 内容`
- 高亮：`==文字==`；callout：`> [!NOTE] 标题`
- wikilink：`[[页面|别名]]`（只渲染，不跳转）；标签：`#标签/子标签`
- front matter：文首 `---` YAML 块；目录：独占一行的 `[toc]`
- emoji：`:smile:`

约束：单个 `~` 保持原样，只有 `~~` 是删除线；单换行不会变 `<br>`；PlantUML/Markmap 不支持。数学、Mermaid、emoji 库按需内联，含 Mermaid 的 `.md.html` 会明显变大。

## 批注

### 存储位置与格式

批注在 **md 源码末尾的 HTML 注释块**里（渲染不可见），W3C Web Annotation JSON 数组：

```
<!-- mdhtml-annotations
[
  {
    "id": "urn:uuid:...",
    "type": "Annotation",
    "created": "2026-10-27T14:56:36.587Z",
    "body": [
      {"type": "TextualBody", "value": "第一轮内容", "format": "text/markdown", "created": "..."},
      {"type": "TextualBody", "value": "第二轮回复", "format": "text/markdown", "created": "..."}
    ],
    "target": {"selector": [
      {"type": "TextQuoteSelector", "exact": "被批注的原文", "prefix": "前文32字", "suffix": "后文32字"},
      {"type": "TextPositionSelector", "start": 14, "end": 26}
    ]}
  }
]
-->
```

- `body` 是**数组 = 多轮线程**，追加一轮就往后加一个元素（带新 `created`）；删到最后一轮等于删整条批注
- `value` 支持 Markdown 语法
- 可选 `"archived": true` 表示已归档：仍然保存在注释块里，但正文不渲染高亮/标记；取消归档时删掉该字段（缺失或 false 即进行中）

### 位置型批注（不绑定原文）

除划词批注外，还有一种只锚定位置的**块首位置批注**（段落/标题/列表项等）。要给文档开头写整体批注，直接给第一个块加位置批注即可。它额外带一个自定义选择器，`exact` 仍是块首可见文字（无文字块为空），`TextPositionSelector` 的 `start === end`：

```json
"target": {"selector": [
  {"type": "x-mdhtml-anchor", "kind": "point", "label": "段落开头"},
  {"type": "TextQuoteSelector", "exact": "段落开头的文字", "prefix": "前文32字", "suffix": "后文32字"},
  {"type": "TextPositionSelector", "start": 14, "end": 14}
]}
```

`kind` 为 `point` 时按点锚解析，缺失或为其他值按普通范围批注解析。旧版的 `{"type":"x-mdhtml-anchor","kind":"document","label":"全文"}` 按文首位置批注兼容解析（`TextPositionSelector.start` 为 0），无需迁移。手写位置批注时同样保证 `exact` 是渲染后的纯文本。

### 锚点规则（改批注前必读）

- `exact` 匹配的是**渲染后的纯文本**，不是 md 源码——源码里的 `**加粗**` 在锚点里是 `加粗`
- `prefix`/`suffix` 各约 32 字符，用于多处匹配时消歧
- `TextPositionSelector` 是渲染纯文本的字符偏移，仅作兜底，手写时可以不准确但 quote 必须准确
- **编辑正文后批注会失锚**（exact 找不到）：修改被批注的文字时，同步更新该批注的 `exact`/`prefix`/`suffix`
- 新增批注：生成 `urn:uuid:` id，`exact` 从文档渲染文本抄录（先 `extract`，按去掉 md 语法后的文字推算）

### 转义

注释块属于 md 源码，写入 `<script type="text/markdown">` 数据块时 `</script` 一律转义为 `<\/script`。手写批注内容避免包含 `</script>`；build/check 会兜底校验，check 失败先查这里。

## drawio

两种写法（build 后都自包含，运行时浏览器内渲染）：

1. **内嵌代码块**（图源即在文档内，推荐）：

   ````
   ```drawio
   <mxfile><diagram name="流程"><mxGraphModel>...非压缩 XML...</mxGraphModel></diagram></mxfile>
   ```
   ````

2. **引用外部文件**：`![描述](./arch.drawio)` —— build 时读取并展开为内嵌代码块，产物不再依赖外部文件；extract 出来的是展开后的代码块，不会还原引用。

### 编辑既有 drawio 图

- extract → 找到 ```drawio 块 → 直接改 XML（图形就是 XML，可读可改）→ build
- 复杂修改：把 XML 存成 `.drawio` 用 drawio 桌面版编辑，再把内容贴回代码块重新 build

### 关键坑：viewer 条件注入

drawio viewer（约 4.7MB）只在 **build 时检测到 drawio 块**才内联。后果：

- 给没有 drawio 的文档新增 ```drawio 块，必须重新 build（浏览器内保存会提示，但 agent 应直接走 build 流程）
- 删掉所有 drawio 块后重新 build，产物会瘦回约 300KB

## archify 图

archify 渲染出的交互式 HTML 图由独立文件承载，md 里放一张同名预览图 + 紧随其后的注释指令：

````markdown
![架构图](./diagrams/web-app.svg)

<!-- mdhtml-archify: ./diagrams/web-app.html -->
````

- mdhtml 会把这张图和指令合并成一个交互插槽，图片和注释都不显示；其他 Markdown 阅读器只看到图片，把注释当成普通注释
- 预览图与 HTML 必须同目录、同主文件名，预览图只接受 `.svg` / `.png`；在 archify 里用 Export → SVG · Light 生成
- 没有配对图片时仍可只写 `<!-- mdhtml-archify: ./x.html -->`；也可以继续用旧的 ```` ```archify ```` 代码块写法
- 配对预览图不会被 `--embed-images` 内联，也不需要随 `.md.html` 一起内联
- 路径相对 md 文件所在目录，只接受本地 `.html`/`.htm`；远程地址、绝对路径会被拒绝并显示提示
- build/extract 不读取图文件，md 源码保持原样；`.md.html`、HTML 图和预览图必须一起分发
- 浏览器直接打开用相对路径；VSCode 扩展会 fetch 同一文件后用 `srcdoc` 渲染（资源 URI 不能直接作为 iframe 导航地址）
- 默认高度 720px，可拖动 iframe 下边缘调整；右上角「放大」按钮在浮层中打开同一份交互 HTML
- 图文件缺失时显示提示框
- 与 drawio 的区别：drawio 的图源内联进产物，archify 的 HTML 始终是外部文件

## Verification

改完后：

```bash
mdhtml check 文档.md.html                          # 数据块完整性
mdhtml extract 文档.md.html | diff - 文档.md        # 往返一致
```

浏览器端确认（`browser_exec`）：批注数 `document.querySelectorAll('.annotation-mark').length`，drawio 渲染数 `document.querySelectorAll('.mxgraph svg').length`。
