---
title: mdhtml 渲染新特性演示
tags: [mdhtml, demo, rendering]
---

# mdhtml 渲染新特性演示

[toc]

普通 `~` 保持原样：路径 `~/.local/bin:~/.config`；成对的 ~~删除线~~ 正常。

## 高亮、标签与 Wikilink

- 高亮：==这段文字会被高亮==，内部 **Markdown** 也能解析。
- 标签：#mdhtml/渲染 #演示
- Wikilink：[[另一个页面|跳转别名]]（只渲染样式，不会跳转）
- Emoji：:smile: :rocket: :+1:

## Callout

> [!NOTE] 提示
> 这是 NOTE 类型的 callout，支持 **加粗** 和行内代码 `code`。

> [!TIP] 技巧
> 使用 `mdhtml build` 生成单文件 HTML，可直接离线打开。

> [!WARNING] 注意
> 含 Mermaid 的 `.md.html` 会按需内联约 2.5MB 的渲染库。

> [!CAUTION] 小心
> 单个 `~` 不会再被误渲染成删除线。

## 脚注

正文引用一个脚注[^note]，这里再引用一次[^note]。

[^note]: 这是脚注内容，支持 **Markdown** 语法，自动生成返回链接。

## 数学公式

行内公式：$E = mc^2$；另一个例子：$\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$。

块级公式：

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

## Mermaid 图

```mermaid
flowchart LR
  A[Markdown 源码] --> B{渲染层}
  B -->|数学| C[Temml / MathML]
  B -->|图表| D[Mermaid]
  B -->|扩展语法| E[脚注 / Callout / 高亮]
```

## 表格与任务列表

| 特性 | 写法 | 状态 |
| --- | --- | --- |
| 高亮 | `==文字==` | 已支持 |
| 脚注 | `[^1]` | 已支持 |
| 公式 | `$x^2$` | 已支持 |
| Mermaid | `` ```mermaid `` | 已支持 |

- [x] 渲染扩展语法
- [x] 数学公式与 Mermaid
- [ ] 添加你自己的批注

## 代码块不参与转换

```text
代码里的 $x^2$、==高亮==、:smile: 和 [^1] 都会原样显示。
```

> [!NOTE]
> 在 VSCode 里打开此 `.md` 需要先重载窗口，让新版扩展生效。
