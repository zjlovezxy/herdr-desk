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
	"runtime"
	"strings"
	"sync"
	"time"
)

// Client communicates directly with the local `hc` (herdr-core) binary and daemon.
type Client struct {
	mu           sync.Mutex
	hcBin        string
	herdrBin     string
	sentHistory  map[string][]ChatMessage
	onEvent      func(StreamEvent)
	cancelEvents context.CancelFunc
}

func NewClient(onEvent func(StreamEvent)) *Client {
	hcBin := findBinary("hc")
	herdrBin := findBinary("herdr")
	c := &Client{
		hcBin:       hcBin,
		herdrBin:    herdrBin,
		sentHistory: make(map[string][]ChatMessage),
		onEvent:     onEvent,
	}
	if c.hcBin != "" {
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

// RefreshBinary re-scans PATH and standard install locations for `hc` and `herdr`.
func (c *Client) RefreshBinary() {
	hcBin := findBinary("hc")
	herdrBin := findBinary("herdr")
	c.mu.Lock()
	c.hcBin = hcBin
	c.herdrBin = herdrBin
	needWatch := c.hcBin != "" && c.cancelEvents == nil
	c.mu.Unlock()
	if needWatch {
		c.startEventWatcher()
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
}

// StartServer ensures the local `hc` core daemon is running.
func (c *Client) StartServer() error {
	c.RefreshBinary()
	if _, err := c.runHC("server", "start"); err != nil {
		return err
	}
	c.mu.Lock()
	needWatch := c.hcBin != "" && c.cancelEvents == nil
	c.mu.Unlock()
	if needWatch {
		c.startEventWatcher()
	}
	if c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return nil
}

func (c *Client) Snapshot() (Snapshot, error) {
	c.mu.Lock()
	hcBin := c.hcBin
	herdrBin := c.herdrBin
	c.mu.Unlock()

	if hcBin == "" {
		hcBin = findBinary("hc")
		herdrBin = findBinary("herdr")
		c.mu.Lock()
		c.hcBin = hcBin
		c.herdrBin = herdrBin
		needWatch := hcBin != "" && c.cancelEvents == nil
		c.mu.Unlock()
		if needWatch {
			c.startEventWatcher()
		}
	}

	conn := ConnectionInfo{
		HCInstalled:    hcBin != "",
		HCPath:         hcBin,
		HerdrInstalled: herdrBin != "",
	}
	if hcBin == "" {
		conn.Error = "未在 PATH 或默认目录找到 hc (herdr-core) 可执行文件"
		return Snapshot{Connection: conn}, nil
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

	terminals, machines, err := c.listTerminalsAndMachinesLive()
	if err != nil {
		conn.Error = err.Error()
	} else {
		conn.ServerRunning = true
	}
	if len(machines) == 0 {
		machines = c.listMachinesLive()
	}
	templates := c.listTemplatesLive()

	return Snapshot{
		Connection: conn,
		Terminals:  terminals,
		Machines:   machines,
		Templates:  templates,
	}, nil
}

func (c *Client) Conversation(addr string) (AgentConversation, error) {
	rawTerm, err := c.runHC("get", addr, "--json")
	if err != nil {
		return AgentConversation{}, err
	}
	var term Terminal
	if err := json.Unmarshal([]byte(rawTerm), &term); err != nil {
		return AgentConversation{}, fmt.Errorf("解析终端状态失败: %w", err)
	}
	enrichTerminal(&term)

	screenText := c.readTerminalText(addr, 400)
	c.mu.Lock()
	sent := append([]ChatMessage(nil), c.sentHistory[addr]...)
	c.mu.Unlock()

	messages := ParseScreenToMessages(addr, screenText, sent, term.Status)

	allTerms, _, _ := c.listTerminalsAndMachinesLive()
	var children []Terminal
	for _, t := range allTerms {
		if t.Parent == addr {
			children = append(children, t)
		}
	}

	return AgentConversation{
		Terminal:  term,
		Messages:  messages,
		RawOutput: StripANSI(screenText),
		Children:  children,
	}, nil
}

func (c *Client) readTerminalText(addr string, lines int) string {
	out, err := c.runHC("read", addr, "--lines", fmt.Sprintf("%d", lines), "--json")
	if err == nil {
		var res struct {
			Text string `json:"text"`
		}
		if json.Unmarshal([]byte(out), &res) == nil {
			return res.Text
		}
		return out
	}
	plain, _ := c.runHC("read", addr, "--lines", fmt.Sprintf("%d", lines))
	return plain
}

func (c *Client) Send(addr, text string) error {
	text = strings.TrimSpace(text)
	if text == "" {
		return errors.New("消息不能为空")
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
	_, err := c.runHC("interrupt", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "terminal_updated", Address: addr})
	}
	return err
}

func (c *Client) Launch(req LaunchRequest) (Terminal, error) {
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
	if strings.TrimSpace(req.ParentAddr) != "" {
		args = append(args, "--parent", strings.TrimSpace(req.ParentAddr))
	}

	if strings.TrimSpace(req.Template) != "" {
		args = append(args, strings.TrimSpace(req.Template))
		if strings.TrimSpace(req.Task) != "" {
			args = append(args, strings.TrimSpace(req.Task))
		}
	} else if cmdStr := strings.TrimSpace(req.Command); cmdStr != "" {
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
	_, err := c.runHC("kill", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot", Address: addr})
	}
	return err
}

func (c *Client) Remove(addr string) error {
	_, err := c.runHC("rm", addr)
	if err == nil && c.onEvent != nil {
		c.onEvent(StreamEvent{Type: "snapshot"})
	}
	return err
}

func (c *Client) PutFile(addr, filePath string) (string, error) {
	out, err := c.runHC("put", addr, filePath)
	return strings.TrimSpace(out), err
}

func (c *Client) AddMachine(req AddMachineRequest) error {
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
		return DiffResult{Message: "该终端没有工作目录信息"}, nil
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

func (c *Client) listTerminalsAndMachinesLive() ([]Terminal, []Machine, error) {
	out, err := c.runHC("ls", "--all", "--json")
	if err != nil {
		return nil, nil, err
	}
	var wrapper struct {
		Terminals []Terminal `json:"terminals"`
		Machines  []struct {
			Name   string `json:"name"`
			Target string `json:"target"`
			State  string `json:"state"`
			Line   string `json:"line"`
		} `json:"machines"`
	}
	if err := json.Unmarshal([]byte(out), &wrapper); err == nil && wrapper.Terminals != nil {
		for i := range wrapper.Terminals {
			enrichTerminal(&wrapper.Terminals[i])
		}
		machines := []Machine{{Name: "local", Host: "localhost", Connected: true, Local: true}}
		for _, m := range wrapper.Machines {
			connected := m.State == "connected" || m.Line == "connected" || m.Line == "up" || m.State == ""
			machines = append(machines, Machine{
				Name:      m.Name,
				Host:      m.Target,
				Connected: connected,
				Local:     false,
			})
		}
		return wrapper.Terminals, machines, nil
	}
	var direct []Terminal
	if err := json.Unmarshal([]byte(out), &direct); err != nil {
		return nil, nil, err
	}
	for i := range direct {
		enrichTerminal(&direct[i])
	}
	return direct, []Machine{{Name: "local", Host: "localhost", Connected: true, Local: true}}, nil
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
			Target    string `json:"target"`
			Host      string `json:"host"`
			Connected bool   `json:"connected"`
		} `json:"machines"`
	}
	if json.Unmarshal([]byte(out), &wrapper) == nil {
		for _, m := range wrapper.Machines {
			host := m.Target
			if host == "" {
				host = m.Host
			}
			machines = append(machines, Machine{
				Name:      m.Name,
				Host:      host,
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
}

func findBinary(name string) string {
	if p, err := exec.LookPath(name); err == nil {
		return p
	}
	home, _ := os.UserHomeDir()
	var candidates []string
	if runtime.GOOS == "windows" {
		localAppData := os.Getenv("LOCALAPPDATA")
		candidates = []string{
			filepath.Join(localAppData, "Programs", "herdr-core", name+".exe"),
			filepath.Join(localAppData, "Programs", "herdr-app", name+".exe"),
			filepath.Join(localAppData, "herdr-core", name+".exe"),
			filepath.Join(home, ".local", "bin", name+".exe"),
			filepath.Join(home, ".cargo", "bin", name+".exe"),
		}
	} else {
		candidates = []string{
			filepath.Join(home, ".local", "bin", name),
			filepath.Join(home, ".cargo", "bin", name),
			"/opt/homebrew/bin/" + name,
			"/usr/local/bin/" + name,
		}
	}
	for _, p := range candidates {
		if p == "" {
			continue
		}
		if info, err := os.Stat(p); err == nil && !info.IsDir() {
			return p
		}
	}
	return ""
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
