import {
  cleanTitle,
  displayName,
  effectiveState,
  escapeHtml,
  formatDuration,
  programLabel,
  state,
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
    const hay = `${t.name || ""} ${t.address} ${t.cwd} ${t.title || ""} ${t.machine || ""} ${programLabel(t)}`.toLowerCase();
    return hay.includes(query);
  });

  const renderItem = (t: Terminal, isChild = false) => {
    const st = effectiveState(t);
    const selected = state.selectedAddress === t.address ? "is-selected" : "";
    const dur = formatDuration(t.status_ms || t.created_ms);
    const sub = cleanTitle(t.status?.msg || t.status?.title) || `${programLabel(t)} · ${t.address}`;
    return `
      <button type="button" class="agent-item ${selected} ${isChild ? "is-child" : ""}" data-select-agent="${escapeHtml(t.address)}">
        <div class="agent-item-row">
          <span class="agent-item-title">
            <span class="status-dot state-${st}"></span>
            <span class="agent-name-text">${escapeHtml(displayName(t))}</span>
          </span>
          <span class="agent-time">${escapeHtml(dur)}</span>
        </div>
        <div class="agent-item-sub">${escapeHtml(sub)}</div>
      </button>
    `;
  };

  let listHtml = "";

  if (state.sidebarSort === "priority") {
    // Match herdr-app agents mod priority sections: Needs you -> Done -> Working -> Idle
    const groups: { key: string; title: string; alertClass: string; items: Terminal[] }[] = [
      { key: "blocked", title: "Needs you", alertClass: "is-alert", items: [] },
      { key: "done", title: "Done", alertClass: "is-done", items: [] },
      { key: "working", title: "Working", alertClass: "", items: [] },
      { key: "idle", title: "Idle", alertClass: "", items: [] },
    ];
    for (const t of terminals) {
      const s = effectiveState(t);
      if (s === "blocked" || s === "error") groups[0].items.push(t);
      else if (s === "done") groups[1].items.push(t);
      else if (s === "working") groups[2].items.push(t);
      else groups[3].items.push(t);
    }

    let first = true;
    for (const g of groups) {
      if (g.items.length === 0) continue;
      listHtml += `
        <div>
          <div class="section-label ${first ? "is-first" : ""}">
            <span>${g.title}</span>
            <span class="section-count ${g.alertClass}">${g.items.length}</span>
          </div>
          <div class="agent-list">
            ${g.items.map((t) => renderItem(t, Boolean(t.parent))).join("")}
          </div>
        </div>
      `;
      first = false;
    }
    if (!listHtml) {
      listHtml = `<div class="agent-item-sub" style="padding:8px;">暂无运行中的智能体</div>`;
    }
  } else {
    // Grouped by machine + parent/child tree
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

    let first = true;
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
        for (const kid of childrenOf.get(root.address) || []) {
          orderedHtml.push(renderItem(kid, true));
        }
      }
      listHtml += `
        <div>
          <div class="section-label ${first ? "is-first" : ""}">
            <span>${escapeHtml(mName === "local" ? "local" : mName)}</span>
            <span class="section-count">${list.length}</span>
          </div>
          <div class="agent-list">
            ${orderedHtml.length > 0 ? orderedHtml.join("") : `<div class="agent-item-sub" style="padding:4px 8px;">暂无智能体</div>`}
          </div>
        </div>
      `;
      first = false;
    }
  }

  return `
    <aside class="sidebar">
      <div class="sidebar-top">
        <button type="button" class="primary-btn" id="btn-new-agent">+ 新建对话</button>
        <div class="sort-toggle">
          <button type="button" class="sort-btn ${state.sidebarSort === "priority" ? "is-active" : ""}" data-sidebar-sort="priority">优先级</button>
          <button type="button" class="sort-btn ${state.sidebarSort === "grouped" ? "is-active" : ""}" data-sidebar-sort="grouped">按主机</button>
        </div>
        <input
          type="search"
          id="agent-search"
          class="search-input"
          placeholder="搜索智能体、目录或程序…"
          value="${escapeHtml(state.searchQuery)}"
        />
      </div>
      <div class="sidebar-scroll">
        ${listHtml}
      </div>
    </aside>
  `;
}
