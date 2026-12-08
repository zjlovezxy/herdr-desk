import {
  Desk,
  escapeHtml,
  events,
  markAgentSeen,
  state,
  type AddMachineRequest,
  type LaunchRequest,
} from "./state";
import { renderChatPane } from "./ui/chat";
import { renderInspector } from "./ui/inspector";
import { renderMachineModal, renderNewAgentModal } from "./ui/modal";
import { renderSidebar } from "./ui/sidebar";

const appEl = document.querySelector<HTMLDivElement>("#app")!;

let toastTimer: number | null = null;
function showToast(message: string, isError = false) {
  state.toast = { message, isError };
  render();
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    render();
  }, 3400);
}

function applyTheme() {
  if (state.theme === "system") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", state.theme);
  }
}

async function refreshSnapshot(selectAddr?: string) {
  try {
    const snap = await Desk.getSnapshot();
    state.snapshot = snap;

    if (selectAddr) {
      state.selectedAddress = selectAddr;
    } else if (
      !state.selectedAddress ||
      !snap.terminals.some((t) => t.address === state.selectedAddress)
    ) {
      state.selectedAddress = snap.terminals[0]?.address ?? null;
    }

    if (state.selectedAddress) {
      await loadConversation(state.selectedAddress, false);
    } else {
      state.conversation = null;
    }
    render();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), true);
  }
}

async function loadConversation(address: string, shouldRender = true) {
  try {
    state.selectedAddress = address;
    const conv = await Desk.getConversation(address);
    markAgentSeen(conv.terminal);
    state.conversation = conv;
    if (state.inspectorTab === "diff") {
      void loadWorkspaceDiff(address, false);
    }
    if (shouldRender) {
      render();
      scrollTimelineToBottom();
    }
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), true);
  }
}

async function loadWorkspaceDiff(address: string, shouldRender = true) {
  state.diffLoading = true;
  if (shouldRender) render();
  try {
    state.diffResult = await Desk.getWorkspaceDiff(address);
  } catch (err) {
    state.diffResult = null;
    showToast(err instanceof Error ? err.message : String(err), true);
  } finally {
    state.diffLoading = false;
    render();
  }
}

function scrollTimelineToBottom() {
  requestAnimationFrame(() => {
    const timeline = document.querySelector<HTMLElement>("#chat-timeline");
    if (timeline) {
      timeline.scrollTop = timeline.scrollHeight;
    }
  });
}

function renderTitlebar(): string {
  const conn = state.snapshot?.connection;
  const installed = conn?.hcInstalled ?? false;
  const running = conn?.serverRunning ?? false;

  return `
    <header class="titlebar">
      <div class="titlebar-left">
        <span class="brand-mark">
          <span>Herdr Desk</span>
        </span>
        <button
          type="button"
          class="mode-pill ${running ? "is-live" : "is-demo"}"
          id="btn-hc-status"
          title="${installed ? (running ? "点击刷新状态" : "点击启动 hc server") : "点击重新检测 hc"}"
        >
          <span>${installed ? (running ? escapeHtml(conn?.hcVersion || "hc · 已连接") : "hc · 未启动（点击启动）") : "未检测到 hc"}</span>
        </button>
      </div>
      <div class="titlebar-right">
        <button type="button" class="icon-btn" id="btn-cycle-theme" title="切换 Orca 主题模式（跟随系统 / 暗色 / 亮色）">
          ${state.theme === "dark" ? "Dark" : state.theme === "light" ? "Light" : "Auto"}
        </button>
        <button type="button" class="icon-btn ${state.showInspector ? "is-active" : ""}" id="btn-toggle-inspector">
          检查器
        </button>
      </div>
    </header>
  `;
}

function render() {
  const activeInput = document.querySelector<HTMLTextAreaElement>("#composer-input");
  const draftValue = activeInput?.value ?? "";
  const wasFocused = document.activeElement === activeInput;

  appEl.innerHTML = `
    <div class="shell">
      ${renderTitlebar()}
      <div class="workspace ${state.showInspector ? "" : "inspector-hidden"}">
        ${renderSidebar()}
        ${renderChatPane()}
        ${renderInspector()}
      </div>
    </div>
    ${renderNewAgentModal()}
    ${renderMachineModal()}
    ${state.toast ? `<div class="toast ${state.toast.isError ? "is-error" : ""}">${escapeHtml(state.toast.message)}</div>` : ""}
  `;

  if (draftValue) {
    const nextInput = document.querySelector<HTMLTextAreaElement>("#composer-input");
    if (nextInput) {
      nextInput.value = draftValue;
      if (wasFocused) {
        nextInput.focus();
        nextInput.setSelectionRange(draftValue.length, draftValue.length);
      }
    }
  }

  bindEvents();
}

function bindEvents() {
  // Titlebar & hc connection actions
  const handleStartServer = async () => {
    try {
      await Desk.startServer();
      await refreshSnapshot();
      showToast("herdr-core 服务已启动");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleRefreshHC = async () => {
    await Desk.refreshBinary();
    await refreshSnapshot();
  };

  document.querySelector("#btn-hc-status")?.addEventListener("click", () => {
    const conn = state.snapshot?.connection;
    if (!conn?.hcInstalled) {
      void handleRefreshHC();
    } else if (!conn.serverRunning) {
      void handleStartServer();
    } else {
      void refreshSnapshot();
    }
  });

  document.querySelector("#btn-refresh-hc")?.addEventListener("click", () => void handleRefreshHC());
  document.querySelector("#btn-start-server")?.addEventListener("click", () => void handleStartServer());

  document.querySelector("#btn-cycle-theme")?.addEventListener("click", () => {
    state.theme =
      state.theme === "system" ? "dark" : state.theme === "dark" ? "light" : "system";
    applyTheme();
    render();
  });

  document.querySelector("#btn-toggle-inspector")?.addEventListener("click", () => {
    state.showInspector = !state.showInspector;
    render();
  });

  // Sidebar sort & search
  document.querySelectorAll<HTMLElement>("[data-sidebar-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sort = btn.dataset.sidebarSort as "priority" | "grouped";
      if (!sort) return;
      state.sidebarSort = sort;
      render();
    });
  });

  const searchEl = document.querySelector<HTMLInputElement>("#agent-search");
  searchEl?.addEventListener("input", () => {
    state.searchQuery = searchEl.value;
    render();
    const restored = document.querySelector<HTMLInputElement>("#agent-search");
    if (restored) {
      restored.focus();
      restored.setSelectionRange(restored.value.length, restored.value.length);
    }
  });

  const openModal = (parentAddr = "", prefillTemplate = "") => {
    state.modalParentAddr = parentAddr;
    state.showNewModal = true;
    render();
    if (prefillTemplate) {
      const sel = document.querySelector<HTMLSelectElement>("#f-template");
      if (sel) sel.value = prefillTemplate;
    }
  };

  document.querySelector("#btn-new-agent")?.addEventListener("click", () => openModal());
  document.querySelector("#btn-empty-new")?.addEventListener("click", () => openModal());
  document.querySelector("#btn-spawn-child")?.addEventListener("click", () => {
    openModal(state.selectedAddress || "");
  });

  document.querySelectorAll<HTMLElement>("[data-quick-template]").forEach((el) => {
    el.addEventListener("click", () => {
      openModal(state.selectedAddress || "", el.dataset.quickTemplate || "");
    });
  });

  document.querySelectorAll<HTMLElement>("[data-select-agent]").forEach((el) => {
    el.addEventListener("click", () => {
      const addr = el.dataset.selectAgent;
      if (addr) void loadConversation(addr);
    });
  });

  // Chat header & blocked actions
  document.querySelectorAll<HTMLElement>("[data-blocked-approve]").forEach((el) => {
    el.addEventListener("click", async () => {
      if (!state.selectedAddress) return;
      const approve = el.dataset.blockedApprove === "true";
      try {
        await Desk.respondBlocked(state.selectedAddress, approve, "");
        await refreshSnapshot(state.selectedAddress);
        showToast(approve ? "已批准执行" : "已拒绝该请求");
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    });
  });

  document.querySelector("#btn-interrupt")?.addEventListener("click", async () => {
    if (!state.selectedAddress) return;
    try {
      await Desk.interruptAgent(state.selectedAddress);
      await refreshSnapshot(state.selectedAddress);
      showToast("已发送中断信号");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  document.querySelector("#btn-toggle-raw")?.addEventListener("click", () => {
    state.showRawDrawer = !state.showRawDrawer;
    render();
  });

  document.querySelector("#btn-close-raw")?.addEventListener("click", () => {
    state.showRawDrawer = false;
    render();
  });

  document.querySelector("#btn-kill-agent")?.addEventListener("click", async () => {
    if (!state.selectedAddress) return;
    try {
      await Desk.killAgent(state.selectedAddress);
      await refreshSnapshot(state.selectedAddress);
      showToast("已结束智能体进程");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  document.querySelector("#btn-remove-agent")?.addEventListener("click", async () => {
    if (!state.selectedAddress) return;
    try {
      await Desk.removeAgent(state.selectedAddress);
      state.selectedAddress = null;
      await refreshSnapshot();
      showToast("已移除已结束的智能体");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  document.querySelector("#btn-attach-file")?.addEventListener("click", async () => {
    if (!state.selectedAddress) return;
    try {
      const res = await Desk.pickAndPutFile(state.selectedAddress);
      if (res) showToast(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  document.querySelector("#btn-refresh-conv")?.addEventListener("click", () => {
    if (state.selectedAddress) void refreshSnapshot(state.selectedAddress);
  });

  // Code copy buttons
  document.querySelectorAll<HTMLButtonElement>(".copy-code-btn[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = decodeURIComponent(btn.dataset.copy || "");
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = "已复制";
        window.setTimeout(() => (btn.textContent = "复制"), 1200);
      } catch {
        showToast("复制失败", true);
      }
    });
  });

  // Composer submit & Enter shortcut
  const composerForm = document.querySelector<HTMLFormElement>("#composer-form");
  const composerInput = document.querySelector<HTMLTextAreaElement>("#composer-input");

  const submitMessage = async () => {
    if (!composerInput || !state.selectedAddress || state.sending) return;
    const text = composerInput.value.trim();
    if (!text) return;
    state.sending = true;
    composerInput.value = "";
    render();
    try {
      await Desk.sendMessage(state.selectedAddress, text);
      await loadConversation(state.selectedAddress);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      state.sending = false;
      render();
      scrollTimelineToBottom();
    }
  };

  composerForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    void submitMessage();
  });

  composerInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void submitMessage();
    }
  });

  // New Agent Modal
  const closeModal = () => {
    state.showNewModal = false;
    render();
  };
  document.querySelector("#btn-close-modal")?.addEventListener("click", closeModal);
  document.querySelector("#btn-cancel-modal")?.addEventListener("click", closeModal);
  document.querySelector("#modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  document.querySelector<HTMLFormElement>("#new-agent-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const req: LaunchRequest = {
      name: String(fd.get("name") || "").trim(),
      cwd: String(fd.get("cwd") || "").trim(),
      machine: String(fd.get("machine") || "local"),
      template: String(fd.get("template") || ""),
      command: String(fd.get("command") || "").trim(),
      task: String(fd.get("task") || "").trim(),
      parentAddr: state.modalParentAddr,
      keepAlive: fd.get("keepAlive") === "on",
    };
    try {
      const term = await Desk.launchAgent(req);
      state.showNewModal = false;
      await refreshSnapshot(term.address);
      scrollTimelineToBottom();
      showToast(`已启动 ${term.name || term.address}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  // Inspector Tabs (Orchestration / Diff Review)
  document.querySelectorAll<HTMLElement>("[data-inspector-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.inspectorTab as "orchestration" | "diff";
      if (!tab) return;
      state.inspectorTab = tab;
      if (tab === "diff" && state.selectedAddress) {
        void loadWorkspaceDiff(state.selectedAddress);
      } else {
        render();
      }
    });
  });

  document.querySelector("#btn-refresh-diff")?.addEventListener("click", () => {
    if (state.selectedAddress) void loadWorkspaceDiff(state.selectedAddress);
  });

  document.querySelectorAll<HTMLFormElement>("[data-diff-note-file]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.selectedAddress) return;
      const file = form.dataset.diffNoteFile || "";
      const input = form.querySelector<HTMLInputElement>("input[name=note]");
      const note = input?.value.trim() || "";
      if (!note) return;
      try {
        await Desk.sendMessage(
          state.selectedAddress,
          `关于文件 \`${file}\` 的代码审查意见：${note}`,
        );
        if (input) input.value = "";
        await loadConversation(state.selectedAddress);
        showToast(`已将 ${file} 的审查意见发送给智能体`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    });
  });

  // Add Remote Machine Modal
  document.querySelector("#btn-open-machine-modal")?.addEventListener("click", () => {
    state.showMachineModal = true;
    render();
  });
  const closeMachineModal = () => {
    state.showMachineModal = false;
    render();
  };
  document.querySelector("#btn-close-machine-modal")?.addEventListener("click", closeMachineModal);
  document.querySelector("#btn-cancel-machine-modal")?.addEventListener("click", closeMachineModal);
  document.querySelector("#machine-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeMachineModal();
  });

  document.querySelector<HTMLFormElement>("#add-machine-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const req: AddMachineRequest = {
      name: String(fd.get("name") || "").trim(),
      host: String(fd.get("host") || "").trim(),
      via: String(fd.get("via") || "").trim(),
    };
    try {
      await Desk.addMachine(req);
      state.showMachineModal = false;
      await refreshSnapshot();
      showToast(`已添加远程主机 ${req.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });
}

// Global desktop keyboard shortcuts
window.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === "k") {
    e.preventDefault();
    document.querySelector<HTMLInputElement>("#agent-search")?.focus();
  } else if (key === "n") {
    e.preventDefault();
    state.modalParentAddr = "";
    state.showNewModal = true;
    render();
  } else if (key === "i") {
    e.preventDefault();
    state.showInspector = !state.showInspector;
    render();
  } else if (key === "j") {
    e.preventDefault();
    state.showRawDrawer = !state.showRawDrawer;
    render();
  }
});

// Subscribe to live Go -> Frontend MyGo events
events.herdrUpdated.on((ev) => {
  if (ev.type === "snapshot") {
    void refreshSnapshot();
    return;
  }
  if (ev.address && ev.address === state.selectedAddress) {
    void refreshSnapshot(state.selectedAddress);
  } else {
    void refreshSnapshot();
  }
});

// Boot
applyTheme();
void refreshSnapshot();
