import { escapeHtml, state } from "../state";

export function renderNewAgentModal(): string {
  if (!state.showNewModal || !state.snapshot) return "";
  const snap = state.snapshot;
  const selectedPreset = state.modalPresetId || "deepseek-4.1-flash";

  const presetCards = snap.presets
    .map(
      (p) => `
        <button
          type="button"
          class="preset-option ${p.id === selectedPreset ? "is-selected" : ""}"
          data-modal-preset="${escapeHtml(p.id)}"
        >
          <div class="preset-row-top">
            <span>${escapeHtml(p.name)}</span>
            <span class="preset-badge">${escapeHtml(p.badge)}</span>
          </div>
          <div class="preset-desc">${escapeHtml(p.command)}</div>
        </button>
      `,
    )
    .join("");

  const machineOptions = snap.machines
    .map(
      (m) => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.local ? `${m.name} (本机)` : `${m.name} (${m.host || "SSH"})`)}</option>`,
    )
    .join("");

  const templateOptions = [
    `<option value="">不使用模板（直接使用所选省钱模型）</option>`,
    ...snap.templates.map(
      (tpl) => `<option value="${escapeHtml(tpl.name)}">${escapeHtml(tpl.name)} — ${escapeHtml(tpl.description)}</option>`,
    ),
  ].join("");

  return `
    <div class="modal-backdrop" id="modal-backdrop">
      <form class="modal-card" id="new-agent-form">
        <div class="modal-head">
          <h3>${state.modalParentAddr ? `为 ${escapeHtml(state.modalParentAddr)} 派生子智能体` : "新建对话智能体"}</h3>
          <button type="button" class="icon-btn" id="btn-close-modal">✕</button>
        </div>

        <div class="field">
          <label>选择省钱模型预设（推荐）</label>
          <div class="preset-grid">
            ${presetCards}
          </div>
        </div>

        <div class="field-grid">
          <div class="field">
            <label for="f-name">智能体名称</label>
            <input id="f-name" name="name" placeholder="例如：reviewer / cb-fix" />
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
            <label for="f-template">Herdr 模板（可选）</label>
            <select id="f-template" name="template">${templateOptions}</select>
          </div>
        </div>

        <div class="field">
          <label for="f-task">首条任务指令（可选）</label>
          <textarea id="f-task" name="task" rows="3" placeholder="描述你想让该智能体完成的任务，它将在后台启动并立刻开始工作…"></textarea>
        </div>

        <div class="field">
          <label for="f-custom-cmd">自定义启动命令（可选，受省钱守卫保护）</label>
          <input id="f-custom-cmd" name="customCmd" placeholder="留空则使用上方所选预设命令" />
        </div>

        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-secondary);">
          <input type="checkbox" name="keepAlive" checked />
          <span>启用 <code>--keep</code> 持久化恢复（进程意外退出后保留会话位）</span>
        </label>

        <div class="modal-actions">
          <button type="button" class="btn-outline" id="btn-cancel-modal">取消</button>
          <button type="submit" class="primary-btn">启动智能体</button>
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
