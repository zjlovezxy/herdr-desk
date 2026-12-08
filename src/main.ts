import { Desk, escapeHtml, events, state, type AddMachineRequest, type LaunchRequest } from "./state";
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
  }, 3600);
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
    state.conversation = await Desk.getConversation(address);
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
  const isLive = conn?.mode === "live";
  const costGuard = conn?.costGuard ?? true;

  return `
    <header class="titlebar">
      <div class="titlebar-left">
        <span class="brand-mark">
          <span class="brand-dot"></span>
          <span>Herdr Desk</span>
        </span>
        <button
          type="button"
          class="mode-pill ${isLive ? "is-live" : "is-demo"}"
          id="btn-toggle-mode"
          title="点击在实时 hc 模式与演示模式间切换"
        >
          <span>${isLive ? `Live · ${escapeHtml(conn?.hcVersion || "hc")}` : "演示模式 · Demo"}</span>
        </button>
        <span class="cost-pill ${costGuard ? "" : "is-off"}">
          ${costGuard ? "省钱模式：DeepSeek 4.1 Flash / Qwen 4 35B / CodeBuddy Flash" : "省钱守卫已关闭"}
        </span>
      </div>
      <div class="titlebar-right">
        <button type="button" class="icon-btn" id="btn-cycle-theme" title="切换明暗主题">
          ${state.theme === "dark" ? "🌙 暗色" : state.theme === "light" ? "☀ 亮色" : "◐ 跟随系统"}
        </button>
        <button type="button" class="icon-btn ${state.showInspector ? "is-active" : ""}" id="btn-toggle-inspector">
          侧栏检查器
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
  // Titlebar actions
  document.querySelector("#btn-toggle-mode")?.addEventListener("click", async () => {
    const nextMode = state.snapshot?.connection.mode === "live" ? "demo" : "live";
    try {
      await Desk.setMode(nextMode);
      await refreshSnapshot();
      showToast(nextMode === "live" ? "已切换到本地实时 hc (herdr-core) 模式" : "已切换到演示模式");
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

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

  // Sidebar search & new agent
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

  const openModal = (parentAddr = "", presetId = "deepseek-4.1-flash") => {
    state.modalParentAddr = parentAddr;
    state.modalPresetId = presetId;
    state.showNewModal = true;
    render();
  };

  document.querySelector("#btn-new-agent")?.addEventListener("click", () => openModal());
  document.querySelector("#btn-empty-new")?.addEventListener("click", () => openModal());
  document.querySelector("#btn-spawn-child")?.addEventListener("click", () => {
    openModal(state.selectedAddress || "", "deepseek-4.1-flash");
  });

  document.querySelectorAll<HTMLElement>("[data-select-agent]").forEach((el) => {
    el.addEventListener("click", () => {
      const addr = el.dataset.selectAgent;
      if (addr) void loadConversation(addr);
    });
  });

  // Quick preset launch from right inspector
  document.querySelectorAll<HTMLElement>("[data-quick-preset]").forEach((el) => {
    el.addEventListener("click", () => {
      const presetId = el.dataset.quickPreset || "deepseek-4.1-flash";
      openModal(state.selectedAddress || "", presetId);
    });
  });

  document.querySelector("#btn-toggle-cost-guard")?.addEventListener("click", async () => {
    const next = !(state.snapshot?.connection.costGuard ?? true);
    await Desk.setCostGuard(next);
    await refreshSnapshot();
    showToast(next ? "已开启省钱守卫：自动拦截高价模型" : "已关闭省钱守卫，请注意模型费用");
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

  // Modal events
  const closeModal = () => {
    state.showNewModal = false;
    render();
  };
  document.querySelector("#btn-close-modal")?.addEventListener("click", closeModal);
  document.querySelector("#btn-cancel-modal")?.addEventListener("click", closeModal);
  document.querySelector("#modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
  });

  document.querySelectorAll<HTMLElement>("[data-modal-preset]").forEach((el) => {
    el.addEventListener("click", () => {
      state.modalPresetId = el.dataset.modalPreset || "deepseek-4.1-flash";
      render();
    });
  });

  document.querySelector<HTMLFormElement>("#new-agent-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const req: LaunchRequest = {
      name: String(fd.get("name") || "").trim(),
      cwd: String(fd.get("cwd") || "").trim(),
      machine: String(fd.get("machine") || "local"),
      template: String(fd.get("template") || ""),
      presetId: state.modalPresetId,
      customCmd: String(fd.get("customCmd") || "").trim(),
      task: String(fd.get("task") || "").trim(),
      parentAddr: state.modalParentAddr,
      keepAlive: fd.get("keepAlive") === "on",
    };
    try {
      const term = await Desk.launchAgent(req);
      state.showNewModal = false;
      await refreshSnapshot(term.address);
      scrollTimelineToBottom();
      showToast(`已启动智能体 ${term.name || term.address}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  });

  // Inspector Tabs (Orchestration / Diff Review / Economy Presets)
  document.querySelectorAll<HTMLElement>("[data-inspector-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.inspectorTab as "orchestration" | "diff" | "presets";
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

  // Editable Economy Presets
  document.querySelectorAll<HTMLElement>("[data-edit-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.editingPresetId = btn.dataset.editPreset || null;
      render();
    });
  });

  document.querySelectorAll<HTMLElement>("[data-cancel-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.editingPresetId = null;
      render();
    });
  });

  document.querySelectorAll<HTMLFormElement>("[data-save-preset]").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = form.dataset.savePreset || "";
      const cmd = form.querySelector<HTMLInputElement>("input[name=command]")?.value.trim() || "";
      if (!id || !cmd) return;
      try {
        await Desk.savePresetCommand(id, cmd);
        state.editingPresetId = null;
        await refreshSnapshot();
        showToast("已保存预设启动命令");
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    });
  });

  document.querySelector("#btn-reset-presets")?.addEventListener("click", async () => {
    await Desk.resetPresets();
    state.editingPresetId = null;
    await refreshSnapshot();
    showToast("已恢复默认省钱预设命令");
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
    state.modalPresetId = "deepseek-4.1-flash";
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
