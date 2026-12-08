import { renderMarkdown } from "../markdown";
import {
  displayName,
  effectiveState,
  escapeHtml,
  formatTime,
  programLabel,
  state,
  statusLabel,
} from "../state";

export function renderChatPane(): string {
  const snap = state.snapshot;
  const conv = state.conversation;

  if (snap && !snap.connection.hcInstalled) {
    return `
      <main class="chat-pane">
        <div class="chat-empty" style="max-width:520px;text-align:left;align-items:flex-start;">
          <h2>未检测到 hc (herdr-core)</h2>
          <p>Herdr Desk 是基于 <code>herdr-core</code> 的对话式桌面客户端，请先在本机安装 <code>hc</code>：</p>
          <div class="code-block" style="width:100%;">
            <div class="code-block-header">
              <span>macOS / Linux</span>
              <button class="copy-code-btn" type="button" data-copy="${encodeURIComponent("curl -fsSL https://releases.herdr.dev/core/install.sh | sh")}">复制</button>
            </div>
            <pre><code>curl -fsSL https://releases.herdr.dev/core/install.sh | sh</code></pre>
          </div>
          <div class="code-block" style="width:100%;">
            <div class="code-block-header">
              <span>Windows (PowerShell)</span>
              <button class="copy-code-btn" type="button" data-copy="${encodeURIComponent('powershell -c "irm https://releases.herdr.dev/core/install.ps1 | iex"')}">复制</button>
            </div>
            <pre><code>powershell -c "irm https://releases.herdr.dev/core/install.ps1 | iex"</code></pre>
          </div>
          <button type="button" class="primary-btn" id="btn-refresh-hc">重新检测 hc</button>
        </div>
      </main>
    `;
  }

  if (snap && !snap.connection.serverRunning && snap.terminals.length === 0) {
    return `
      <main class="chat-pane">
        <div class="chat-empty">
          <h2>herdr-core 服务未启动</h2>
          <p>${escapeHtml(snap.connection.error || "点击下方按钮启动本地 hc 服务，或直接新建智能体自动拉起。")}</p>
          <div style="display:flex;gap:8px;">
            <button type="button" class="primary-btn" id="btn-start-server">启动 hc server</button>
            <button type="button" class="btn-outline" id="btn-empty-new">+ 新建对话</button>
          </div>
        </div>
      </main>
    `;
  }

  if (!snap || !conv) {
    return `
      <main class="chat-pane">
        <div class="chat-empty">
          <h2>暂无选中的 Herdr 对话</h2>
          <p>在左侧选择运行中的智能体，或点击下方按钮启动新的智能体 / 终端会话。</p>
          <button type="button" class="primary-btn" id="btn-empty-new">+ 启动新对话</button>
        </div>
      </main>
    `;
  }

  const t = conv.terminal;
  const st = effectiveState(t);
  const prog = programLabel(t);
  const progress = t.status?.progress;
  const isBlocked = st === "blocked";
  const isWorking = st === "working";
  const isFinished = t.state === "finished";

  const progressHtml =
    isWorking && progress !== undefined
      ? `<div class="progress-strip"><div class="progress-strip-fill" style="width:${Math.min(100, Math.max(0, progress))}%"></div></div>`
      : "";

  const blockedHtml = isBlocked
    ? `
      <div class="blocked-banner">
        <div class="blocked-banner-top">
          <div>
            <div class="blocked-banner-title">${escapeHtml(t.status?.title || "智能体需要你确认")}</div>
            <div class="blocked-banner-msg">${escapeHtml(t.status?.msg || "智能体已暂停，等待你的批准或回答")}</div>
          </div>
          <div class="blocked-banner-actions">
            <button type="button" class="btn-approve" data-blocked-approve="true">批准</button>
            <button type="button" class="btn-deny" data-blocked-approve="false">拒绝</button>
          </div>
        </div>
      </div>
    `
    : "";

  const messagesHtml =
    conv.messages.length === 0
      ? `<div class="chat-empty"><p>尚无对话记录，直接在下方输入指令发送给该智能体。</p></div>`
      : conv.messages
          .map((m) => {
            if (m.role === "user") {
              return `
                <div class="msg-row role-user">
                  <div class="msg-meta"><span>你</span><span>${formatTime(m.timestamp)}</span></div>
                  <div class="msg-bubble">${renderMarkdown(m.content)}</div>
                </div>
              `;
            }
            if (m.role === "agent_report") {
              return `
                <div class="msg-row role-agent_report">
                  <div class="msg-meta">
                    <span class="report-badge">hc send · ${escapeHtml(m.sender || "sub-agent")}</span>
                    <span>${formatTime(m.timestamp)}</span>
                  </div>
                  <div class="msg-bubble">${renderMarkdown(m.content)}</div>
                </div>
              `;
            }
            if (m.role === "system") {
              return `
                <div class="msg-row role-system">
                  <div class="msg-bubble">${renderMarkdown(m.content)}</div>
                </div>
              `;
            }
            return `
              <div class="msg-row role-assistant">
                <div class="msg-meta">
                  <span>${escapeHtml(displayName(t))}</span>
                  <span>${escapeHtml(prog)}</span>
                  ${m.status === "streaming" ? `<span style="color:var(--agent-working-text)">输出中…</span>` : `<span>${formatTime(m.timestamp)}</span>`}
                </div>
                <div class="msg-bubble">${renderMarkdown(m.content)}</div>
              </div>
            `;
          })
          .join("");

  const rawDrawerHtml = state.showRawDrawer
    ? `
      <div class="raw-drawer">
        <div class="raw-drawer-head">
          <span>hc read 原始文本快照（只读诊断视图）</span>
          <button type="button" class="copy-code-btn" id="btn-close-raw">收起</button>
        </div>
        <pre>${escapeHtml(conv.rawOutput || "(空)")}</pre>
      </div>
    `
    : "";

  return `
    <main class="chat-pane">
      <header class="chat-header">
        <div class="chat-header-info">
          <div class="chat-header-title-row">
            <span class="chat-header-title">${escapeHtml(displayName(t))}</span>
            <span class="meta-chip">${escapeHtml(t.address)}</span>
            <span class="meta-chip">${escapeHtml(prog)}</span>
          </div>
          <div class="chat-header-sub">
            <span>目录：${escapeHtml(t.cwd || "~")}</span>
            <span>轮次：#${t.turn}</span>
            ${t.parent ? `<span>父节点：${escapeHtml(t.parent)}</span>` : ""}
          </div>
        </div>
        <div class="chat-header-actions">
          <span class="status-pill state-${st}">
            <span class="status-dot state-${st}"></span>
            <span>${escapeHtml(statusLabel(t))}</span>
          </span>
          ${isWorking ? `<button type="button" class="btn-outline" id="btn-interrupt">中断</button>` : ""}
          <button type="button" class="btn-outline" id="btn-spawn-child">派生子智能体</button>
          <button type="button" class="btn-outline" id="btn-toggle-raw">${state.showRawDrawer ? "隐藏原文" : "查看原文"}</button>
          ${
            isFinished
              ? `<button type="button" class="btn-outline is-danger" id="btn-remove-agent">移除</button>`
              : `<button type="button" class="btn-outline is-danger" id="btn-kill-agent">结束</button>`
          }
        </div>
      </header>
      ${progressHtml}
      ${blockedHtml}
      <section class="chat-timeline" id="chat-timeline">
        ${messagesHtml}
      </section>
      ${rawDrawerHtml}
      <div class="composer-wrap">
        <form class="composer-box" id="composer-form">
          <textarea
            id="composer-input"
            class="composer-input"
            rows="2"
            placeholder="${isFinished ? "该智能体已结束，可新建对话继续…" : `给 ${escapeHtml(displayName(t))} 发送消息…（Enter 发送，Shift+Enter 换行）`}"
            ${isFinished ? "disabled" : ""}
          ></textarea>
          <div class="composer-bar">
            <div class="composer-left">
              <button type="button" class="icon-btn" id="btn-attach-file" ${isFinished ? "disabled" : ""}>📎 附加文件</button>
              <button type="button" class="icon-btn" id="btn-refresh-conv">↻ 同步</button>
            </div>
            <div class="composer-right">
              <button type="submit" class="send-btn" id="btn-send" ${isFinished || state.sending ? "disabled" : ""}>
                ${state.sending ? "发送中…" : "发送"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  `;
}
