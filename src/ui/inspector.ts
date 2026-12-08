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
      <button type="button" class="inspector-tab ${tab === "orchestration" ? "is-active" : ""}" data-inspector-tab="orchestration">编排</button>
      <button type="button" class="inspector-tab ${tab === "diff" ? "is-active" : ""}" data-inspector-tab="diff">Diff 审查</button>
      <button type="button" class="inspector-tab ${tab === "presets" ? "is-active" : ""}" data-inspector-tab="presets">省钱模型</button>
    </div>
  `;

  let bodyHtml = "";

  if (tab === "orchestration") {
    const childrenHtml =
      children.length === 0
        ? `<div class="preset-desc">当前对话尚未派生子智能体。点击上方“派生子智能体”可并行委派审查或测试任务。</div>`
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
                    <span class="agent-addr">${escapeHtml(c.address)}</span>
                  </div>
                  <div class="preset-desc">${escapeHtml(statusLabel(c))} · ${escapeHtml(c.status?.msg || c.title || "")}</div>
                </button>
              `;
            })
            .join("");

    const machinesHtml = snap.machines
      .map(
        (m) => `
          <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">
            <span style="display:flex;align-items:center;gap:6px;">
              <span class="status-dot ${m.connected ? "state-idle" : "state-finished"}"></span>
              <span>${escapeHtml(m.name)}</span>
            </span>
            <span class="agent-addr">${escapeHtml(m.local ? "本机" : m.host || "SSH")}</span>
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
          <span>主机与连接 (${snap.connection.mode === "live" ? "LIVE" : "DEMO"})</span>
          <button type="button" class="copy-code-btn" id="btn-open-machine-modal">+ 添加主机</button>
        </div>
        ${machinesHtml}
        ${
          snap.connection.message
            ? `<div class="preset-desc" style="margin-top:4px;line-height:1.45;">${escapeHtml(snap.connection.message)}</div>`
            : ""
        }
      </section>
    `;
  } else if (tab === "diff") {
    const diff = state.diffResult;
    if (!state.selectedAddress) {
      bodyHtml = `<div class="preset-desc">请先选择一个智能体以查看其工作区代码变更。</div>`;
    } else if (state.diffLoading) {
      bodyHtml = `<div class="preset-desc">正在读取工作区 Git Diff…</div>`;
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
                  <span style="color:var(--emerald)">+${f.additions}</span>
                  <span style="color:var(--danger)">-${f.deletions}</span>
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
          <div class="preset-desc">共 ${diff.files.length} 个变更文件。可直接输入批注并回传给当前智能体修改：</div>
        </section>
        ${filesHtml}
      `;
    }
  } else {
    const presetsHtml = snap.presets
      .map((p) => {
        const isEditing = state.editingPresetId === p.id;
        return `
          <div class="preset-row" style="gap:5px;">
            <div class="preset-row-top">
              <span>${escapeHtml(p.name)}</span>
              <span class="preset-badge">${escapeHtml(p.badge)}</span>
            </div>
            <div class="preset-desc">${escapeHtml(p.description)}</div>
            ${
              isEditing
                ? `
                  <form class="preset-edit-form" data-save-preset="${escapeHtml(p.id)}">
                    <input type="text" name="command" class="diff-note-input" value="${escapeHtml(p.command)}" />
                    <div style="display:flex;gap:6px;margin-top:4px;">
                      <button type="submit" class="copy-code-btn" style="color:var(--emerald);font-weight:600;">保存</button>
                      <button type="button" class="copy-code-btn" data-cancel-preset="true">取消</button>
                    </div>
                  </form>
                `
                : `
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px;">
                    <code class="inline-code" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.command)}</code>
                    <div style="display:flex;gap:4px;flex-shrink:0;">
                      <button type="button" class="copy-code-btn" data-edit-preset="${escapeHtml(p.id)}">改命令</button>
                      <button type="button" class="copy-code-btn" data-quick-preset="${escapeHtml(p.id)}" style="color:var(--accent);font-weight:600;">启动</button>
                    </div>
                  </div>
                `
            }
          </div>
        `;
      })
      .join("");

    bodyHtml = `
      <section class="inspector-card">
        <div class="inspector-card-title">
          <span>省钱守卫</span>
          <button type="button" class="cost-pill ${snap.connection.costGuard ? "" : "is-off"}" id="btn-toggle-cost-guard">
            ${snap.connection.costGuard ? "已开启" : "已关闭"}
          </button>
        </div>
        <div class="preset-desc">
          锁定 DeepSeek 4.1 Flash、Qwen 4 35B 与 CodeBuddy（HY 4 Flash / GLM 5.3 Flash），拦截高价模型命令。可点击“改命令”适配你的本机 CLI。
        </div>
        ${presetsHtml}
        <button type="button" class="btn-outline" id="btn-reset-presets" style="justify-content:center;margin-top:4px;">恢复默认命令</button>
      </section>
    `;
  }

  return `
    <aside class="inspector">
      ${tabsHtml}
      ${bodyHtml}
    </aside>
  `;
}
