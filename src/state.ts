import {
  Desk,
  events,
  type AddMachineRequest,
  type AgentConversation,
  type DiffResult,
  type LaunchRequest,
  type ModelPreset,
  type Snapshot,
  type Terminal,
} from "./mygo";

export interface AppState {
  snapshot: Snapshot | null;
  selectedAddress: string | null;
  conversation: AgentConversation | null;
  diffResult: DiffResult | null;
  diffLoading: boolean;
  inspectorTab: "orchestration" | "diff" | "presets";
  editingPresetId: string | null;
  searchQuery: string;
  showInspector: boolean;
  showRawDrawer: boolean;
  showNewModal: boolean;
  showMachineModal: boolean;
  modalParentAddr: string;
  modalPresetId: string;
  theme: "system" | "dark" | "light";
  sending: boolean;
  toast: { message: string; isError: boolean } | null;
}

export const state: AppState = {
  snapshot: null,
  selectedAddress: null,
  conversation: null,
  diffResult: null,
  diffLoading: false,
  inspectorTab: "orchestration",
  editingPresetId: null,
  searchQuery: "",
  showInspector: true,
  showRawDrawer: false,
  showNewModal: false,
  showMachineModal: false,
  modalParentAddr: "",
  modalPresetId: "deepseek-4.1-flash",
  theme: "system",
  sending: false,
  toast: null,
};

export function effectiveState(t: Terminal): string {
  if (t.state === "finished") return "finished";
  return t.status?.state || "idle";
}

export function statusLabel(t: Terminal): string {
  const s = effectiveState(t);
  switch (s) {
    case "working":
      return t.status?.progress !== undefined
        ? `运行中 ${t.status.progress}%`
        : "运行中";
    case "blocked":
      if (t.status?.kind === "permission") return "等待权限确认";
      if (t.status?.kind === "question") return "等待你的回答";
      if (t.status?.kind === "auth") return "等待认证";
      return "需要你处理";
    case "done":
      return "已完成";
    case "error":
      return "异常";
    case "finished":
      return "已结束";
    default:
      return "空闲就绪";
  }
}

export function displayName(t: Terminal): string {
  return t.name || t.address;
}

export function presetLabelFor(t: Terminal, presets: ModelPreset[]): string {
  const id = t.model_preset || t.labels?.model || "";
  const match = presets.find((p) => p.id === id || p.model === id);
  if (match) return match.name;
  if (id) return id;
  if (t.argv && t.argv.length > 0) return t.argv[0];
  return "herdr agent";
}

export function formatTime(ms?: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Re-export Desk & events for UI modules
export { Desk, events };
export type { AddMachineRequest, LaunchRequest };
