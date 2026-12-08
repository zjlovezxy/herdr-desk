import { renderMarkdown } from "../markdown";
import {
  displayName,
  effectiveState,
  escapeHtml,
  formatTime,
  presetLabelFor,
  state,
  statusLabel,
} from "../state";

export function renderChatPane(): string {
  const snap = state.snapshot;
  const conv = state.conversation;

  if (!snap || !conv) {
    return `
      <main class="chat-pane">
        <div class="chat-empty">
          <h2>选择一个智能体开始对话</h2>
          <p>Herdr Desk 将 <code>herdr-core</code> 后台智能体转化为清晰的多轮对话流，无需在终端窗格之间来回切换。</p>
          <button type="button" class="primary-btn" id="btn-empty-new">+ 启动新智能体（默认 DeepSeek 4.1 Flash）</button>
        </div>
      </main>
    `;
  }

  const t = conv.terminal;
  const st = effectiveState(t);
  const modelName = presetLabelFor(t, snap.presets);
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
        <div class="blocked-banner-text">
          <div class="blocked-banner-title">${escapeHtml(t.status?.title || "智能体需要你确认")}</div>
          <div class="blocked-banner-msg">${escapeHtml(t.status?.msg || "智能体已暂停，等待你的批准或补充说明")}</div>
        </div>
        <div class="blocked-banner-actions">
          <button type="button" class="btn-approve" data-blocked-approve="true">批准执行</button>
          <button type="button" class="btn-deny" data-blocked-approve="false">拒绝</button>
        </div>
      </div>
    `
    : "";

  const messagesHtml =
    conv.messages.length === 0
      ? `<div class="chat-empty"><p>该智能体尚无输出记录，直接在下方输入任务开始对话。</p></div>`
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
                    <span class="report-badge">子智能体汇报 · ${escapeHtml(m.sender || "sub-agent")}</span>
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
                  <span>${escapeHtml(modelName)}</span>
                  ${m.status === "streaming" ? `<span style="color:var(--accent)">正在输出…</span>` : `<span>${formatTime(m.timestamp)}</span>`}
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
          <span>原始 hc read 文本快照（只读诊断视图）</span>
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
            <span class="meta-chip is-model">${escapeHtml(modelName)}</span>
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
            placeholder="${isFinished ? "该智能体已结束，可新建智能体继续任务…" : `给 ${escapeHtml(displayName(t))} 发送指令…（Enter 发送，Shift+Enter 换行）`}"
            ${isFinished ? "disabled" : ""}
          ></textarea>
          <div class="composer-bar">
            <div class="composer-left">
              <button type="button" class="icon-btn" id="btn-attach-file" ${isFinished ? "disabled" : ""}>📎 附加文件 (hc put)</button>
              <button type="button" class="icon-btn" id="btn-refresh-conv">↻ 同步</button>
            </div>
            <div class="composer-right">
              <button type="submit" class="send-btn" id="btn-send" ${isFinished || state.sending ? "disabled" : ""}>
                ${state.sending ? "发送中…" : "发送指令"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </main>
  `;
}
