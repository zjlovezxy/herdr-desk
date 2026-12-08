import {
  displayName,
  effectiveState,
  escapeHtml,
  state,
  statusLabel,
} from "../state";

function renderDiffPatch(patch: string): string {
  return patch
    .split("\n")
    .map((line) => {
      const esc = escapeHtml(line);
      if (line.startsWith("+") && !line.startsWith("+++")) {
        return `<span class="diff-line diff-add">${esc}</span>`;
      }
      if (line.startsWith("-") && !line.startsWith("---")) {
        return `<span class="diff-line diff-del">${esc}</span>`;
      }
      if (line.startsWith("@@")) {
        return `<span class="diff-line diff-hunk">${esc}</span>`;
      }
      return `<span class="diff-line">${esc}</span>`;
    })
    .join("");
}

export function renderInspector(): string {
  const snap = state.snapshot;
  if (!snap || !state.showInspector) return "";

  const conv = state.conversation;
  const children = conv?.children || [];
  const tab = state.inspectorTab;

  const tabsHtml = `
    <div class="inspector-tabs">
      <button type="button" class="inspector-tab ${tab === "orchestration" ? "is-active" : ""}" data-inspector-tab="orchestration">编排与主机</button>
      <button type="button" class="inspector-tab ${tab === "diff" ? "is-active" : ""}" data-inspector-tab="diff">Diff 审查</button>
    </div>
  `;

  let bodyHtml = "";

  if (tab === "orchestration") {
    const childrenHtml =
      children.length === 0
        ? `<div class="preset-desc">当前对话尚未派生子智能体。点击顶部“派生子智能体”可并行委派任务。</div>`
        : children
            .map((c) => {
              const st = effectiveState(c);
              return `
                <button type="button" class="preset-row" data-select-agent="${escapeHtml(c.address)}">
                  <div class="preset-row-top">
                    <span style="display:flex;align-items:center;gap:6px;">
                      <span class="status-dot state-${st}"></span>
                      <span>${escapeHtml(displayName(c))}</span>
                    </span>
                    <span class="meta-chip">${escapeHtml(c.address)}</span>
                  </div>
                  <div class="preset-desc">${escapeHtml(statusLabel(c))} · ${escapeHtml(c.status?.msg || c.title || "")}</div>
                </button>
              `;
            })
            .join("");

    const templatesHtml =
      snap.templates.length === 0
        ? `<div class="preset-desc">未配置 ~/.config/herdr-core/templates/*.md 模板。</div>`
        : snap.templates
            .map(
              (tpl) => `
                <button type="button" class="preset-row" data-quick-template="${escapeHtml(tpl.name)}">
                  <div class="preset-row-top">
                    <span>${escapeHtml(tpl.name)}</span>
                    <span class="meta-chip">${escapeHtml(tpl.command || "template")}</span>
                  </div>
                  <div class="preset-desc">${escapeHtml(tpl.description)}</div>
                </button>
              `,
            )
            .join("");

    const machinesHtml = snap.machines
      .map(
        (m) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">
            <span style="display:flex;align-items:center;gap:6px;">
              <span class="status-dot ${m.connected ? "state-idle" : "state-finished"}"></span>
              <span>${escapeHtml(m.name)}</span>
            </span>
            <span class="meta-chip">${escapeHtml(m.local ? "本机" : m.host || "SSH")}</span>
          </div>
        `,
      )
      .join("");

    bodyHtml = `
      <section class="inspector-card">
        <div class="inspector-card-title">
          <span>子智能体编排</span>
          <span class="section-count">${children.length}</span>
        </div>
        ${childrenHtml}
      </section>

      <section class="inspector-card">
        <div class="inspector-card-title">
          <span>Herdr 模板</span>
          <span class="section-count">${snap.templates.length}</span>
        </div>
        ${templatesHtml}
      </section>

      <section class="inspector-card">
        <div class="inspector-card-title">
          <span>主机 (${snap.connection.hcInstalled ? (snap.connection.serverRunning ? "已连接" : "未启动") : "未安装 hc"})</span>
          <button type="button" class="copy-code-btn" id="btn-open-machine-modal">+ 添加主机</button>
        </div>
        ${machinesHtml}
        ${
          snap.connection.error
            ? `<div class="preset-desc" style="margin-top:4px;line-height:1.45;color:var(--destructive);">${escapeHtml(snap.connection.error)}</div>`
            : ""
        }
      </section>
    `;
  } else {
    const diff = state.diffResult;
    if (!state.selectedAddress) {
      bodyHtml = `<div class="preset-desc" style="padding:8px;">请先选择一个智能体以查看其工作区代码变更。</div>`;
    } else if (state.diffLoading) {
      bodyHtml = `<div class="preset-desc" style="padding:8px;">正在读取工作区 Git Diff…</div>`;
    } else if (!diff || diff.files.length === 0) {
      bodyHtml = `
        <section class="inspector-card">
          <div class="inspector-card-title">
            <span>工作区变更</span>
            <button type="button" class="copy-code-btn" id="btn-refresh-diff">↻ 刷新</button>
          </div>
          <div class="preset-desc">${escapeHtml(diff?.message || "当前工作区暂无未提交的代码改动。")}</div>
        </section>
      `;
    } else {
      const filesHtml = diff.files
        .map(
          (f) => `
            <div class="diff-file-card">
              <div class="diff-file-head">
                <span class="diff-file-path" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span>
                <span class="diff-stats">
                  <span style="color:var(--diff-add-fg)">+${f.additions}</span>
                  <span style="color:var(--diff-del-fg)">-${f.deletions}</span>
                </span>
              </div>
              <pre class="diff-file-patch">${renderDiffPatch(f.patch)}</pre>
              <form class="diff-note-form" data-diff-note-file="${escapeHtml(f.path)}">
                <input
                  type="text"
                  name="note"
                  class="diff-note-input"
                  placeholder="对 ${escapeHtml(f.path)} 批注并回传智能体…"
                />
                <button type="submit" class="copy-code-btn">发送批注</button>
              </form>
            </div>
          `,
        )
        .join("");

      bodyHtml = `
        <section class="inspector-card">
          <div class="inspector-card-title">
            <span>分支：${escapeHtml(diff.branch || "HEAD")}</span>
            <button type="button" class="copy-code-btn" id="btn-refresh-diff">↻ 刷新</button>
          </div>
          <div class="preset-desc">共 ${diff.files.length} 个变更文件，输入批注可直接发回当前智能体：</div>
        </section>
        ${filesHtml}
      `;
    }
  }

  return `
    <aside class="inspector">
      ${tabsHtml}
      ${bodyHtml}
    </aside>
  `;
}
