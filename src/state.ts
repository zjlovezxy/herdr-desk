import {
  Desk,
  events,
  type AddMachineRequest,
  type AgentConversation,
  type DiffResult,
  type LaunchRequest,
  type Snapshot,
  type Terminal,
} from "./mygo";

export interface AppState {
  snapshot: Snapshot | null;
  selectedAddress: string | null;
  conversation: AgentConversation | null;
  diffResult: DiffResult | null;
  diffLoading: boolean;
  sidebarSort: "priority" | "grouped";
  inspectorTab: "orchestration" | "diff";
  seenDoneTurn: Record<string, number>;
  searchQuery: string;
  showInspector: boolean;
  showRawDrawer: boolean;
  showNewModal: boolean;
  showMachineModal: boolean;
  modalParentAddr: string;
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
  sidebarSort: "priority",
  inspectorTab: "orchestration",
  seenDoneTurn: {},
  searchQuery: "",
  showInspector: true,
  showRawDrawer: false,
  showNewModal: false,
  showMachineModal: false,
  modalParentAddr: "",
  theme: "system",
  sending: false,
  toast: null,
};

// Marks a `done` agent as seen when the user opens its conversation (matching herdr-app behavior).
export function markAgentSeen(t: Terminal | null | undefined) {
  if (!t) return;
  if (t.status?.state === "done") {
    state.seenDoneTurn[t.address] = t.turn;
  }
}

export function effectiveState(t: Terminal): string {
  if (t.state === "finished") return "finished";
  const raw = t.status?.state || "idle";
  if (raw === "done" && state.seenDoneTurn[t.address] === t.turn) {
    return "idle";
  }
  return raw;
}

export function statusLabel(t: Terminal): string {
  const s = effectiveState(t);
  switch (s) {
    case "working":
      return t.status?.progress !== undefined
        ? `Working · ${t.status.progress}%`
        : "Working";
    case "blocked":
      if (t.status?.kind === "permission") return "Needs you · Permission";
      if (t.status?.kind === "question") return "Needs you · Question";
      if (t.status?.kind === "auth") return "Needs you · Auth";
      return "Needs you";
    case "done":
      return "Done";
    case "error":
      return "Needs you · Error";
    case "finished":
      return "Finished";
    default:
      return "Idle";
  }
}

// Strips spinner/status glyphs from agent titles (matching herdr-app agents mod).
export function cleanTitle(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/^(?:\[\s*[!.]\s*\]\s*|[✦⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏✋⏳]\s*[-–—]?\s*)+/u, "")
    .trim();
}

export function displayName(t: Terminal): string {
  return t.name || cleanTitle(t.title) || t.address;
}

export function programLabel(t: Terminal): string {
  if (t.status?.app) return t.status.app;
  if (t.argv && t.argv.length > 0) return t.argv[0];
  return "shell";
}

export function formatDuration(ms?: number): string {
  if (!ms) return "";
  const diff = Math.max(0, Date.now() - ms);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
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

export { Desk, events };
export type { AddMachineRequest, LaunchRequest };
