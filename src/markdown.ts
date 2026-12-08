// Lightweight, zero-dependency Markdown + Diff + Code renderer for conversational agent turns.

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(text: string): string {
  let html = escapeHtml(text);
  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>');
  // Bold
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // Italic
  html = html.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
  // Markdown links
  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
  );
  return html;
}

function renderDiffLines(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      const escaped = escapeHtml(line);
      if (line.startsWith("+") && !line.startsWith("+++")) {
        return `<span class="diff-line diff-add">${escaped}</span>`;
      }
      if (line.startsWith("-") && !line.startsWith("---")) {
        return `<span class="diff-line diff-del">${escaped}</span>`;
      }
      if (line.startsWith("@@")) {
        return `<span class="diff-line diff-hunk">${escaped}</span>`;
      }
      return `<span class="diff-line">${escaped}</span>`;
    })
    .join("\n");
}

export function renderMarkdown(md: string): string {
  if (!md) return "";

  const blocks: string[] = [];
  const codeBlockRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRe.exec(md)) !== null) {
    if (match.index > lastIndex) {
      blocks.push(renderProse(md.slice(lastIndex, match.index)));
    }
    const lang = (match[1] || "text").toLowerCase();
    const rawCode = match[2].replace(/\n$/, "");
    const body =
      lang === "diff"
        ? renderDiffLines(rawCode)
        : escapeHtml(rawCode);
    const encoded = encodeURIComponent(rawCode);
    blocks.push(
      `<div class="code-block" data-lang="${escapeHtml(lang)}">` +
        `<div class="code-block-header">` +
          `<span class="code-lang">${escapeHtml(lang)}</span>` +
          `<button class="copy-code-btn" type="button" data-copy="${encoded}">复制</button>` +
        `</div>` +
        `<pre><code>${body}</code></pre>` +
      `</div>`,
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < md.length) {
    blocks.push(renderProse(md.slice(lastIndex)));
  }

  return blocks.join("");
}

function renderProse(prose: string): string {
  const lines = prose.split("\n");
  const out: string[] = [];
  let inList = false;
  let listTag = "ul";

  const closeList = () => {
    if (inList) {
      out.push(`</${listTag}>`);
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      closeList();
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const level = hMatch[1].length + 1;
      out.push(`<h${level} class="md-h">${renderInline(hMatch[2])}</h${level}>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      closeList();
      out.push(`<blockquote class="md-quote">${renderInline(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    // Checklist items
    const checkMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
    if (checkMatch) {
      if (!inList || listTag !== "ul") {
        closeList();
        out.push('<ul class="md-list md-checklist">');
        inList = true;
        listTag = "ul";
      }
      const checked = checkMatch[1].toLowerCase() === "x";
      out.push(
        `<li class="check-item ${checked ? "is-checked" : ""}">` +
          `<span class="check-box">${checked ? "✓" : ""}</span>` +
          `<span>${renderInline(checkMatch[2])}</span>` +
        `</li>`,
      );
      continue;
    }

    // Unordered list
    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (!inList || listTag !== "ul") {
        closeList();
        out.push('<ul class="md-list">');
        inList = true;
        listTag = "ul";
      }
      out.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (!inList || listTag !== "ol") {
        closeList();
        out.push('<ol class="md-list">');
        inList = true;
        listTag = "ol";
      }
      out.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p class="md-p">${renderInline(trimmed)}</p>`);
  }

  closeList();
  return out.join("");
}
