import {
  displayName,
  effectiveState,
  escapeHtml,
  presetLabelFor,
  state,
  statusLabel,
} from "../state";
import type { Terminal } from "../mygo";

export function renderSidebar(): string {
  const snap = state.snapshot;
  if (!snap) {
    return `<aside class="sidebar"><div class="sidebar-top"><div class="agent-item-sub">正在连接 Herdr…</div></div></aside>`;
  }

  const query = state.searchQuery.trim().toLowerCase();
  const terminals = snap.terminals.filter((t) => {
    if (!query) return true;
    const hay = `${t.name || ""} ${t.address} ${t.cwd} ${t.title || ""} ${t.machine || ""}`.toLowerCase();
    return hay.includes(query);
  });

  const needsYou = terminals.filter((t) => {
    const s = effectiveState(t);
    return s === "blocked" || s === "error";
  });

  // Group live/finished terminals by machine, preserving parent -> child hierarchy.
  const machines = snap.machines.length > 0
    ? snap.machines
    : [{ name: "local", host: "localhost", connected: true, local: true }];

  const byMachine = new Map<string, Terminal[]>();
  for (const m of machines) byMachine.set(m.name, []);
  for (const t of terminals) {
    const mName = t.machine || "local";
    if (!byMachine.has(mName)) byMachine.set(mName, []);
    byMachine.get(mName)!.push(t);
  }

  const renderItem = (t: Terminal, isChild = false) => {
    const st = effectiveState(t);
    const selected = state.selectedAddress === t.address ? "is-selected" : "";
    const sub = t.status?.msg || t.title || presetLabelFor(t, snap.presets);
    return `
      <button type="button" class="agent-item ${selected} ${isChild ? "is-child" : ""}" data-select-agent="${escapeHtml(t.address)}">
        <div class="agent-item-row">
          <span class="agent-item-title">
            <span class="status-dot state-${st}"></span>
            <span class="agent-name-text">${escapeHtml(displayName(t))}</span>
          </span>
          <span class="agent-addr">${escapeHtml(t.address)}</span>
        </div>
        <div class="agent-item-sub">${escapeHtml(statusLabel(t))} · ${escapeHtml(sub)}</div>
      </button>
    `;
  };

  let needsYouHtml = "";
  if (needsYou.length > 0) {
    needsYouHtml = `
      <div>
        <div class="section-label">
          <span>需要你处理</span>
          <span class="section-count is-alert">${needsYou.length}</span>
        </div>
        <div class="agent-list">
          ${needsYou.map((t) => renderItem(t, false)).join("")}
        </div>
      </div>
    `;
  }

  const machineSections: string[] = [];
  for (const [mName, list] of byMachine.entries()) {
    if (list.length === 0 && query) continue;
    const addrSet = new Set(list.map((x) => x.address));
    const roots = list.filter((x) => !x.parent || !addrSet.has(x.parent));
    const childrenOf = new Map<string, Terminal[]>();
    for (const t of list) {
      if (t.parent && addrSet.has(t.parent)) {
        if (!childrenOf.has(t.parent)) childrenOf.set(t.parent, []);
        childrenOf.get(t.parent)!.push(t);
      }
    }

    const orderedHtml: string[] = [];
    for (const root of roots) {
      orderedHtml.push(renderItem(root, false));
      const kids = childrenOf.get(root.address) || [];
      for (const kid of kids) {
        orderedHtml.push(renderItem(kid, true));
      }
    }

    const label = mName === "local" ? "本机 · local" : `远程主机 · ${mName}`;
    machineSections.push(`
      <div>
        <div class="section-label">
          <span>${escapeHtml(label)}</span>
          <span class="section-count">${list.length}</span>
        </div>
        <div class="agent-list">
          ${orderedHtml.length > 0 ? orderedHtml.join("") : `<div class="agent-item-sub" style="padding:4px 8px;">暂无运行中的智能体</div>`}
        </div>
      </div>
    `);
  }

  return `
    <aside class="sidebar">
      <div class="sidebar-top">
        <button type="button" class="primary-btn" id="btn-new-agent">+ 新建智能体对话</button>
        <input
          type="search"
          id="agent-search"
          class="search-input"
          placeholder="搜索智能体、目录或主机…"
          value="${escapeHtml(state.searchQuery)}"
        />
      </div>
      <div class="sidebar-scroll">
        ${needsYouHtml}
        ${machineSections.join("")}
      </div>
    </aside>
  `;
}
