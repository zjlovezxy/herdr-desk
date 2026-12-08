import { escapeHtml, state } from "../state";

export function renderNewAgentModal(): string {
  if (!state.showNewModal || !state.snapshot) return "";
  const snap = state.snapshot;

  const machineOptions = snap.machines
    .map(
      (m) => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.local ? `${m.name} (本机)` : `${m.name} (${m.host || "SSH"})`)}</option>`,
    )
    .join("");

  const templateOptions = [
    `<option value="">不使用模板（直接运行下方命令）</option>`,
    ...snap.templates.map(
      (tpl) => `<option value="${escapeHtml(tpl.name)}">${escapeHtml(tpl.name)} — ${escapeHtml(tpl.description)}</option>`,
    ),
  ].join("");

  return `
    <div class="modal-backdrop" id="modal-backdrop">
      <form class="modal-card" id="new-agent-form">
        <div class="modal-head">
          <h3>${state.modalParentAddr ? `为 ${escapeHtml(state.modalParentAddr)} 派生子智能体` : "新建 Herdr 对话"}</h3>
          <button type="button" class="icon-btn" id="btn-close-modal">✕</button>
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="f-name">名称（可选）</label>
            <input id="f-name" name="name" placeholder="例如：reviewer / worker" />
          </div>
          <div class="field">
            <label for="f-machine">运行主机</label>
            <select id="f-machine" name="machine">${machineOptions}</select>
          </div>
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="f-cwd">工作目录</label>
            <input id="f-cwd" name="cwd" placeholder="~/projects/my-app" value="${escapeHtml(state.conversation?.terminal.cwd || "~/projects/herdr-desktop")}" />
          </div>
          <div class="field">
            <label for="f-template">Herdr 模板（hc templates）</label>
            <select id="f-template" name="template">${templateOptions}</select>
          </div>
        </div>

        <div class="field">
          <label for="f-command">启动命令（未选模板时生效，留空则启动默认 Shell）</label>
          <input id="f-command" name="command" placeholder="例如：claude / codex / opencode / pi" />
        </div>

        <div class="field">
          <label for="f-task">首条任务消息（可选）</label>
          <textarea id="f-task" name="task" rows="3" placeholder="输入给该智能体的初始任务指令…"></textarea>
        </div>

        <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted-foreground);">
          <input type="checkbox" name="keepAlive" checked />
          <span>启用 <code>--keep</code> 持久化恢复</span>
        </label>

        <div class="modal-actions">
          <button type="button" class="btn-outline" id="btn-cancel-modal">取消</button>
          <button type="submit" class="primary-btn">启动</button>
        </div>
      </form>
    </div>
  `;
}

export function renderMachineModal(): string {
  if (!state.showMachineModal) return "";
  return `
    <div class="modal-backdrop" id="machine-modal-backdrop">
      <form class="modal-card" id="add-machine-form" style="max-width:440px;">
        <div class="modal-head">
          <h3>添加远程主机 (hc machine add)</h3>
          <button type="button" class="icon-btn" id="btn-close-machine-modal">✕</button>
        </div>

        <div class="field">
          <label for="m-name">主机别名</label>
          <input id="m-name" name="name" placeholder="例如：vps 或 gpu-box" required />
        </div>

        <div class="field">
          <label for="m-host">SSH 目标（可选，默认与别名一致）</label>
          <input id="m-host" name="host" placeholder="例如：ubuntu@10.0.0.12" />
        </div>

        <div class="field">
          <label for="m-via">自定义连接命令 --via（可选）</label>
          <input id="m-via" name="via" placeholder="例如：fly ssh console -a my-app --pty=false -C" />
        </div>

        <div class="modal-actions">
          <button type="button" class="btn-outline" id="btn-cancel-machine-modal">取消</button>
          <button type="submit" class="primary-btn">连接主机</button>
        </div>
      </form>
    </div>
  `;
}
