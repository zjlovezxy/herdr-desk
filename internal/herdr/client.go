package herdr

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Client manages communication with `hc` (herdr-core) and falls back cleanly
// to DemoStore when `hc` is unavailable or when Demo Mode is selected.
type Client struct {
	mu           sync.Mutex
	hcBin        string
	herdrBin     string
	demoMode     bool
	costGuard    bool
	presets      *PresetStore
	demo         *DemoStore
	sentHistory  map[string][]ChatMessage
	onEvent      func(StreamEvent)
	cancelEvents context.CancelFunc
}

func NewClient(dataDir string, onEvent func(StreamEvent)) *Client {
	hcBin := findBinary("hc")
	herdrBin := findBinary("herdr")
	c := &Client{
		hcBin:       hcBin,
		herdrBin:    herdrBin,
		demoMode:    hcBin == "",
		costGuard:   true,
		presets:     NewPresetStore(dataDir),
		sentHistory: make(map[string][]ChatMessage),
		onEvent:     onEvent,
	}
	c.demo = NewDemoStore(onEvent)
	if !c.demoMode {
		c.startEventWatcher()
	}
	return c
}

func (c *Client) Close() {
	c.mu.Lock()
	cancel := c.cancelEvents
	c.cancelEvents = nil
	c.mu.Unlock()
	if cancel != nil {
		cancel()
	}
}

func (c *Client) SetMode(mode string) error {
	c.mu.Lock()
	if mode == "live" && c.hcBin == "" {
		c.hcBin = findBinary("hc")
		if c.hcBin == "" {
			c.mu.Unlock()
			return errors.New("未找到 hc (herdr-core) 命令，请先安装：curl -fsSL https://releases.herdr.dev/core/install.sh | sh")
		}
	}
	c.demoMode = (mode != "live")
	shouldWatch := !c.demoMode && c.cancelEvents == nil
	cancel := c.cancelEvents
	if c.demoMode {
		c.cancelEvents = nil
	}
	c.mu.Unlock()

	if c.demoMode && cancel != nil {
		cancel()
	}
	if shouldWatch {
		c.startEventWatcher()
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return nil
}

func (c *Client) SetCostGuard(enabled bool) {
	c.mu.Lock()
	c.costGuard = enabled
	c.mu.Unlock()
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
}

func (c *Client) Snapshot() (Snapshot, error) {
	c.mu.Lock()
	demoMode := c.demoMode
	costGuard := c.costGuard
	hcBin := c.hcBin
	herdrBin := c.herdrBin
	c.mu.Unlock()

	if demoMode {
		snap := c.demo.Snapshot(costGuard, c.presets.List())
		snap.Connection.HCInstalled = hcBin != ""
		snap.Connection.HerdrInstalled = herdrBin != ""
		return snap, nil
	}

	conn := ConnectionInfo{
		Mode:           "live",
		HCInstalled:    true,
		HerdrInstalled: herdrBin != "",
		CostGuard:      costGuard,
	}

	if ver, err := c.runHC("--version"); err == nil {
		conn.HCVersion = strings.TrimSpace(ver)
	}
	if statusOut, err := c.runHC("server", "status", "--json"); err == nil {
		var st struct {
			Running bool `json:"running"`
			PID     int  `json:"pid"`
		}
		if json.Unmarshal([]byte(statusOut), &st) == nil {
			conn.ServerRunning = st.Running || st.PID > 0
			conn.ServerPID = st.PID
		} else {
			conn.ServerRunning = true
		}
	}

	terminals, err := c.listTerminalsLive()
	if err != nil {
		conn.Message = fmt.Sprintf("连接 hc 失败：%v", err)
	}
	machines := c.listMachinesLive()
	templates := c.listTemplatesLive()

	return Snapshot{
		Connection: conn,
		Terminals:  terminals,
		Machines:  machines,
		Templates:  templates,
		Presets:    c.presets.List(),
	}, nil
}

func (c *Client) Conversation(addr string) (AgentConversation, error) {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()

	if demoMode {
		return c.demo.Conversation(addr)
	}

	rawTerm, err := c.runHC("get", addr, "--json")
	if err != nil {
		return AgentConversation{}, err
	}
	var term Terminal
	if err := json.Unmarshal([]byte(rawTerm), &term); err != nil {
		return AgentConversation{}, fmt.Errorf("解析终端状态失败: %w", err)
	}
	enrichTerminal(&term)

	screenOut, _ := c.runHC("read", addr, "--lines", "400")
	c.mu.Lock()
	sent := append([]ChatMessage(nil), c.sentHistory[addr]...)
	c.mu.Unlock()

	messages := ParseScreenToMessages(addr, screenOut, sent, term.Status)

	allTerms, _ := c.listTerminalsLive()
	var children []Terminal
	for _, t := range allTerms {
		if t.Parent == addr {
			children = append(children, t)
		}
	}

	return AgentConversation{
		Terminal:  term,
		Messages:  messages,
		RawOutput: StripANSI(screenOut),
		Children:  children,
	}, nil
}

func (c *Client) Send(addr, text string) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return errors.New("消息不能为空")
	}

	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.Send(addr, text)
	}

	if _, err := c.runHC("send", addr, text); err != nil {
		return err
	}
	c.mu.Lock()
	c.sentHistory[addr] = append(c.sentHistory[addr], ChatMessage{
		ID:        fmt.Sprintf("%s-sent-%d", addr, time.Now().UnixMilli()),
		Role:      "user",
		Content:   text,
		Timestamp: time.Now().UnixMilli(),
		Status:    "done",
	})
	c.mu.Unlock()
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "message_updated", Address: addr})
	}
	return nil
}

func (c *Client) RespondBlocked(addr string, approve bool, note string) error {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.RespondBlocked(addr, approve, note)
	}

	if strings.TrimSpace(note) != "" {
		return c.Send(addr, strings.TrimSpace(note))
	}
	if approve {
		_, err := c.runHC("keys", addr, "y", "enter")
		if err == nil && c.onEvent != nil {
			c.onEvent(StreamEvent{Type: "terminal_updated", Address: addr})
		}
		return err
	}
	_, err := c.runHC("keys", addr, "n", "enter")
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "terminal_updated", Address: addr})
	}
	return err
}

func (c *Client) Interrupt(addr string) error {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.Interrupt(addr)
	}
	_, err := c.runHC("interrupt", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "terminal_updated", Address: addr})
	}
	return err
}

func (c *Client) Launch(req LaunchRequest) (Terminal, error) {
	c.mu.Lock()
	demoMode := c.demoMode
	costGuard := c.costGuard
	c.mu.Unlock()

	// Enforce Cost Guard on custom commands if enabled.
	if costGuard && strings.TrimSpace(req.CustomCmd) != "" {
		if expensive, label := IsExpensiveCommand(req.CustomCmd); expensive {
			return Terminal{}, fmt.Errorf("省钱守卫已拦截高价模型（%s）。请优先使用 DeepSeek 4.1 Flash、Qwen 4 35B 或 CodeBuddy (HY 4 Flash / GLM 5.3 Flash)，或在右侧关闭省钱守卫后再试。", label)
		}
	}

	if demoMode {
		return c.demo.Launch(req)
	}

	args := []string{"run", "--bg", "--json"}
	if req.KeepAlive {
		args = append(args, "--keep")
	}
	if strings.TrimSpace(req.Name) != "" {
		args = append(args, "--name", strings.TrimSpace(req.Name))
	}
	if strings.TrimSpace(req.Cwd) != "" {
		args = append(args, "--cwd", strings.TrimSpace(req.Cwd))
	}
	if strings.TrimSpace(req.Machine) != "" && req.Machine != "local" {
		args = append(args, "--on", strings.TrimSpace(req.Machine))
	}
	if req.PresetID != "" {
		args = append(args, "--label", "model="+req.PresetID)
	}

	if strings.TrimSpace(req.Template) != "" {
		args = append(args, strings.TrimSpace(req.Template))
		if strings.TrimSpace(req.Task) != "" {
			args = append(args, strings.TrimSpace(req.Task))
		}
	} else {
		cmdStr := strings.TrimSpace(req.CustomCmd)
		if cmdStr == "" {
			if preset, ok := c.presets.Find(req.PresetID); ok {
				cmdStr = preset.Command
			} else {
				cmdStr = "opencode --model deepseek-4.1-flash"
			}
		}
		args = append(args, strings.Fields(cmdStr)...)
		if strings.TrimSpace(req.Task) != "" {
			args = append(args, strings.TrimSpace(req.Task))
		}
	}

	out, err := c.runHC(args...)
	if err != nil {
		return Terminal{}, err
	}
	var res struct {
		Address  string    `json:"address"`
		Terminal *Terminal `json:"terminal"`
	}
	_ = json.Unmarshal([]byte(out), &res)
	var term Terminal
	if res.Terminal != nil {
		term = *res.Terminal
	} else if res.Address != "" {
		term.Address = res.Address
		term.Name = req.Name
	}
	enrichTerminal(&term)
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot", Address: term.Address})
	}
	return term, nil
}

func (c *Client) Kill(addr string) error {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.Kill(addr)
	}
	_, err := c.runHC("kill", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot", Address: addr})
	}
	return err
}

func (c *Client) Remove(addr string) error {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.Remove(addr)
	}
	_, err := c.runHC("rm", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return err
}

func (c *Client) PutFile(addr, filePath string) (string, error) {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return fmt.Sprintf("（演示模式）已附加文件 %s 到 %s", filepath.Base(filePath), addr), nil
	}
	out, err := c.runHC("put", addr, filePath)
	return strings.TrimSpace(out), err
}

func (c *Client) listTerminalsLive() ([]Terminal, error) {
	out, err := c.runHC("ls", "--all", "--json")
	if err != nil {
		return nil, err
	}
	var wrapper struct {
		Terminals []Terminal `json:"terminals"`
	}
	if err := json.Unmarshal([]byte(out), &wrapper); err == nil && wrapper.Terminals != nil {
		for i := range wrapper.Terminals {
			enrichTerminal(&wrapper.Terminals[i])
		}
		return wrapper.Terminals, nil
	}
	var direct []Terminal
	if err := json.Unmarshal([]byte(out), &direct); err != nil {
		return nil, err
	}
	for i := range direct {
		enrichTerminal(&direct[i])
	}
	return direct, nil
}

func (c *Client) listMachinesLive() []Machine {
	machines := []Machine{{Name: "local", Host: "localhost", Connected: true, Local: true}}
	out, err := c.runHC("machine", "ls", "--json")
	if err != nil {
		return machines
	}
	var wrapper struct {
		Machines []struct {
			Name      string `json:"name"`
			Host      string `json:"host"`
			Connected bool   `json:"connected"`
		} `json:"machines"`
	}
	if json.Unmarshal([]byte(out), &wrapper) == nil {
		for _, m := range wrapper.Machines {
			machines = append(machines, Machine{
				Name:      m.Name,
				Host:      m.Host,
				Connected: m.Connected,
				Local:     false,
			})
		}
	}
	return machines
}

func (c *Client) listTemplatesLive() []Template {
	out, err := c.runHC("templates", "--json")
	if err != nil {
		return nil
	}
	var wrapper struct {
		Templates []Template `json:"templates"`
	}
	if json.Unmarshal([]byte(out), &wrapper) == nil {
		return wrapper.Templates
	}
	var direct []Template
	if json.Unmarshal([]byte(out), &direct) == nil {
		return direct
	}
	return nil
}

func (c *Client) runHC(args ...string) (string, error) {
	c.mu.Lock()
	bin := c.hcBin
	c.mu.Unlock()
	if bin == "" {
		return "", errors.New("hc binary not found")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = strings.TrimSpace(stdout.String())
		}
		if msg == "" {
			msg = err.Error()
		}
		return "", errors.New(msg)
	}
	return stdout.String(), nil
}

func (c *Client) startEventWatcher() {
	ctx, cancel := context.WithCancel(context.Background())
	c.mu.Lock()
	c.cancelEvents = cancel
	bin := c.hcBin
	c.mu.Unlock()

	go func() {
		for {
			if ctx.Err() != nil {
				return
			}
			cmd := exec.CommandContext(ctx, bin, "events", "--json")
			stdout, err := cmd.StdoutPipe()
			if err != nil {
				time.Sleep(2 * time.Second)
				continue
			}
			if err := cmd.Start(); err != nil {
				time.Sleep(2 * time.Second)
				continue
			}
			scanner := bufio.NewScanner(stdout)
			scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
			for scanner.Scan() {
				line := strings.TrimSpace(scanner.Text())
				if line == "" {
					continue
				}
				var raw struct {
					Address  string `json:"address"`
					Terminal struct {
						Address string `json:"address"`
					} `json:"terminal"`
				}
				_ = json.Unmarshal([]byte(line), &raw)
				addr := raw.Address
				if addr == "" {
					addr = raw.Terminal.Address
				}
				if c.onEvent != nil {
					c.onEvent(StreamEvent{Type: "terminal_updated", Address: addr})
				}
			}
			_ = cmd.Wait()
			time.Sleep(1500 * time.Millisecond)
		}
	}()
}

func enrichTerminal(t *Terminal) {
	if t.Machine == "" {
		if idx := strings.Index(t.Address, "/"); idx > 0 {
			t.Machine = t.Address[:idx]
		} else {
			t.Machine = "local"
		}
	}
	if t.ModelPreset == "" && t.Labels != nil {
		t.ModelPreset = t.Labels["model"]
	}
}

func findBinary(name string) string {
	if p, err := exec.LookPath(name); err == nil {
		return p
	}
	home, _ := os.UserHomeDir()
	candidates := []string{
		filepath.Join(home, ".local", "bin", name),
		filepath.Join(home, ".cargo", "bin", name),
		"/opt/homebrew/bin/" + name,
		"/usr/local/bin/" + name,
	}
	for _, p := range candidates {
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return ""
}

func (c *Client) SavePreset(id, command string) error {
	if err := c.presets.UpdateCommand(id, command); err != nil {
		return err
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return nil
}

func (c *Client) ResetPresets() error {
	if err := c.presets.Reset(); err != nil {
		return err
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return nil
}

func (c *Client) AddMachine(req AddMachineRequest) error {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.AddMachine(req)
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return errors.New("主机名称不能为空")
	}
	args := []string{"machine", "add", name}
	if strings.TrimSpace(req.Via) != "" {
		args = append(args, "--via", strings.TrimSpace(req.Via))
	} else if strings.TrimSpace(req.Host) != "" && strings.TrimSpace(req.Host) != name {
		args = append(args, strings.TrimSpace(req.Host))
	}
	if _, err := c.runHC(args...); err != nil {
		return err
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return nil
}

func (c *Client) WorkspaceDiff(addr string) (DiffResult, error) {
	c.mu.Lock()
	demoMode := c.demoMode
	c.mu.Unlock()
	if demoMode {
		return c.demo.WorkspaceDiff(addr)
	}
	rawTerm, err := c.runHC("get", addr, "--json")
	if err != nil {
		return DiffResult{}, err
	}
	var term Terminal
	if err := json.Unmarshal([]byte(rawTerm), &term); err != nil {
		return DiffResult{}, err
	}
	enrichTerminal(&term)
	cwd := term.LastCwd
	if cwd == "" {
		cwd = term.Cwd
	}
	if cwd == "" {
		return DiffResult{Message: "该智能体没有工作目录信息"}, nil
	}

	execBase := []string{"exec"}
	if term.Machine != "" && term.Machine != "local" {
		execBase = append(execBase, "--on", term.Machine)
	}
	execBase = append(execBase, "--cwd", cwd)

	branch, _ := c.runHC(append(append([]string{}, execBase...), "git", "rev-parse", "--abbrev-ref", "HEAD")...)
	diffOut, err := c.runHC(append(append([]string{}, execBase...), "git", "diff", "--no-color")...)
	if err != nil {
		return DiffResult{Cwd: cwd, Branch: strings.TrimSpace(branch), Message: "当前目录不是 Git 仓库或无权限读取 diff"}, nil
	}
	return DiffResult{
		Cwd:    cwd,
		Branch: strings.TrimSpace(branch),
		Files:  parseUnifiedDiff(diffOut),
	}, nil
}

func parseUnifiedDiff(raw string) []DiffFile {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	chunks := strings.Split(raw, "diff --git ")
	var files []DiffFile
	for _, chunk := range chunks {
		chunk = strings.TrimSpace(chunk)
		if chunk == "" {
			continue
		}
		lines := strings.Split(chunk, "\n")
		header := lines[0]
		path := header
		if parts := strings.Split(header, " b/"); len(parts) == 2 {
			path = parts[1]
		}
		adds, dels := 0, 0
		var patchLines []string
		inHunk := false
		for _, line := range lines[1:] {
			if strings.HasPrefix(line, "@@") {
				inHunk = true
			}
			if inHunk {
				patchLines = append(patchLines, line)
				if strings.HasPrefix(line, "+") && !strings.HasPrefix(line, "+++") {
					adds++
				} else if strings.HasPrefix(line, "-") && !strings.HasPrefix(line, "---") {
					dels++
				}
			}
		}
		files = append(files, DiffFile{
			Path:      path,
			Status:    "M",
			Additions: adds,
			Deletions: dels,
			Patch:     strings.Join(patchLines, "\n"),
		})
	}
	return files
}

