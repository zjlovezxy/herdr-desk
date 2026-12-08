package herdr

// Status mirrors herdr-core's OSC 7501 status report.
type Status struct {
	State    string `json:"state"` // idle, working, done, blocked, error
	Kind     string `json:"kind,omitempty"` // permission, question, auth
	Progress *int   `json:"progress,omitempty"`
	App      string `json:"app,omitempty"`
	Title    string `json:"title,omitempty"`
	Msg      string `json:"msg,omitempty"`
}

// Terminal mirrors herdr-core's public Terminal record from `hc ls --json` / `hc get --json`.
type Terminal struct {
	Address     string            `json:"address"`
	Name        string            `json:"name,omitempty"`
	Labels      map[string]string `json:"labels,omitempty"`
	Argv        []string          `json:"argv,omitempty"`
	Cwd         string            `json:"cwd"`
	LastCwd     string            `json:"last_cwd,omitempty"`
	Keep        bool              `json:"keep"`
	State       string            `json:"state"` // live, finished
	PID         *int              `json:"pid,omitempty"`
	ExitCode    *int              `json:"exit_code,omitempty"`
	Reason      string            `json:"reason,omitempty"`
	CreatedMs   int64             `json:"created_ms"`
	FinishedMs  *int64            `json:"finished_ms,omitempty"`
	Status      *Status           `json:"status,omitempty"`
	StatusMs    *int64            `json:"status_ms,omitempty"`
	Turn        uint64            `json:"turn"`
	Title       string            `json:"title,omitempty"`
	Parent      string            `json:"parent,omitempty"`
	News        uint64            `json:"news"`
	Seen        uint64            `json:"seen"`
	Machine     string            `json:"machine,omitempty"`
	ModelPreset string            `json:"model_preset,omitempty"`
}

// Template mirrors an entry from `hc templates --json`.
type Template struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Command     string `json:"command,omitempty"`
}

// Machine represents a local or remote SSH machine from `hc machine ls --json`.
type Machine struct {
	Name      string `json:"name"`
	Host      string `json:"host,omitempty"`
	Connected bool   `json:"connected"`
	Local     bool   `json:"local"`
}

// ChatMessage is a structured conversational turn derived from user sends,
// inter-agent `<hc from="...">` reports, or parsed terminal screen output.
type ChatMessage struct {
	ID        string `json:"id"`
	Role      string `json:"role"` // user, assistant, agent_report, system
	Sender    string `json:"sender,omitempty"`
	Content   string `json:"content"`
	Timestamp int64  `json:"timestamp"`
	Status    string `json:"status,omitempty"` // streaming, done, blocked, error
}

// AgentConversation bundles an agent's live facts, parsed chat history, and optional raw screen.
type AgentConversation struct {
	Terminal  Terminal      `json:"terminal"`
	Messages  []ChatMessage `json:"messages"`
	RawOutput string        `json:"rawOutput"`
	Children  []Terminal    `json:"children"`
}

// ModelPreset defines a recommended cost-effective agent + model configuration.
type ModelPreset struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Agent       string `json:"agent"`
	Model       string `json:"model"`
	Command     string `json:"command"`
	Tier        string `json:"tier"` // economy, balanced, expensive
	Badge       string `json:"badge"`
	Description string `json:"description"`
	Recommended bool   `json:"recommended"`
}

// LaunchRequest describes how to spawn a new coding agent via `hc run --bg`.
type LaunchRequest struct {
	Name        string `json:"name"`
	Cwd         string `json:"cwd"`
	Machine     string `json:"machine"`
	Template    string `json:"template"`
	PresetID    string `json:"presetId"`
	CustomCmd   string `json:"customCmd"`
	Task        string `json:"task"`
	ParentAddr  string `json:"parentAddr"`
	KeepAlive   bool   `json:"keepAlive"`
}

// ConnectionInfo reports whether live `hc` / `herdr` is available or if Demo Mode is active.
type ConnectionInfo struct {
	Mode          string `json:"mode"` // live, demo
	HCInstalled   bool   `json:"hcInstalled"`
	HCVersion     string `json:"hcVersion,omitempty"`
	HerdrInstalled bool  `json:"herdrInstalled"`
	ServerRunning bool   `json:"serverRunning"`
	ServerPID     int    `json:"serverPid,omitempty"`
	Message       string `json:"message,omitempty"`
	CostGuard     bool   `json:"costGuard"`
}

// Snapshot is the full state delivered to the frontend on load or refresh.
type Snapshot struct {
	Connection ConnectionInfo `json:"connection"`
	Terminals  []Terminal     `json:"terminals"`
	Machines   []Machine      `json:"machines"`
	Templates  []Template     `json:"templates"`
	Presets    []ModelPreset  `json:"presets"`
}

// StreamEvent is pushed to the frontend whenever agent state or output changes.
type StreamEvent struct {
	Type    string `json:"type"` // snapshot, terminal_updated, message_updated, error
	Address string `json:"address,omitempty"`
	Message string `json:"message,omitempty"`
}

// DiffFile represents one changed file in an agent's workspace.
type DiffFile struct {
	Path      string `json:"path"`
	Status    string `json:"status"` // M, A, D, ??
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
	Patch     string `json:"patch"`
}

// DiffResult holds the git diff summary and patches for an agent's working directory.
type DiffResult struct {
	Cwd     string     `json:"cwd"`
	Branch  string     `json:"branch"`
	Files   []DiffFile `json:"files"`
	Message string     `json:"message,omitempty"`
}

// AddMachineRequest describes how to register a remote SSH or custom-via machine in hc.
type AddMachineRequest struct {
	Name string `json:"name"`
	Host string `json:"host"`
	Via  string `json:"via"`
}
