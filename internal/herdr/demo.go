package herdr

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

// DemoStore provides an interactive local simulation of herdr-core when `hc`
// is not installed or when the user enables Demo Mode to preview the UI.
type DemoStore struct {
	mu        sync.Mutex
	terminals []Terminal
	messages  map[string][]ChatMessage
	machines  []Machine
	templates []Template
	nextID    int
	onChange  func(StreamEvent)
}

func NewDemoStore(onChange func(StreamEvent)) *DemoStore {
	now := time.Now().UnixMilli()
	p68 := 68
	pid1, pid2, pid3, pid4 := 41201, 41288, 41315, 19842

	ds := &DemoStore{
		onChange: onChange,
		nextID:   5,
		machines: []Machine{
			{Name: "local", Host: "localhost", Connected: true, Local: true},
			{Name: "prod-vps", Host: "ssh://ubuntu@prod-vps.internal", Connected: true, Local: false},
		},
		templates: []Template{
			{Name: "reviewer", Description: "只读代码审查智能体，输出文件路径与问题定位", Command: "opencode --model qwen-4-35b"},
			{Name: "implementer", Description: "主力功能开发智能体，默认使用 DeepSeek 4.1 Flash", Command: "opencode --model deepseek-4.1-flash"},
			{Name: "cb-tester", Description: "CodeBuddy 自动化测试智能体（HY 4 Flash）", Command: "codebuddy --model hy-4-flash"},
			{Name: "cb-refactor", Description: "CodeBuddy 重构与文档智能体（GLM 5.3 Flash）", Command: "codebuddy --model glm-5.3-flash"},
		},
		terminals: []Terminal{
			{
				Address:     "t1",
				Name:        "coordinator",
				Labels:      map[string]string{"role": "coordinator", "model": "deepseek-4.1-flash"},
				Argv:        []string{"opencode", "--model", "deepseek-4.1-flash"},
				Cwd:         "~/projects/herdr-desktop",
				Keep:        true,
				State:       "live",
				PID:         &pid1,
				CreatedMs:   now - 24*60*1000,
				Status:      &Status{State: "idle", App: "opencode", Title: "等待指令", Msg: "已汇总 2 个子智能体的阶段进度"},
				Turn:        4,
				Title:       "架构协调 · DeepSeek 4.1 Flash",
				Machine:     "local",
				ModelPreset: "deepseek-4.1-flash",
			},
			{
				Address:     "t2",
				Name:        "code-reviewer",
				Labels:      map[string]string{"role": "reviewer", "model": "qwen-4-35b"},
				Argv:        []string{"opencode", "--model", "qwen-4-35b"},
				Cwd:         "~/projects/herdr-desktop",
				Keep:        false,
				State:       "live",
				PID:         &pid2,
				CreatedMs:   now - 18*60*1000,
				Status:      &Status{State: "done", App: "opencode", Title: "审查完成", Msg: "发现 1 处并发锁优化建议"},
				Turn:        2,
				Title:       "代码审查 · Qwen 4 35B",
				Parent:      "t1",
				Machine:     "local",
				ModelPreset: "qwen-4-35b",
			},
			{
				Address:     "t3",
				Name:        "codebuddy-tests",
				Labels:      map[string]string{"role": "tester", "model": "hy-4-flash"},
				Argv:        []string{"codebuddy", "--model", "hy-4-flash"},
				Cwd:         "~/projects/herdr-desktop",
				Keep:        true,
				State:       "live",
				PID:         &pid3,
				CreatedMs:   now - 12*60*1000,
				Status:      &Status{State: "blocked", Kind: "permission", App: "codebuddy", Title: "等待权限确认", Msg: "请求执行: go test -race ./internal/..."},
				Turn:        1,
				Title:       "单测验证 · CodeBuddy HY 4 Flash",
				Parent:      "t1",
				News:        1,
				Machine:     "local",
				ModelPreset: "codebuddy-hy-4-flash",
			},
			{
				Address:     "prod-vps/t4",
				Name:        "api-migrator",
				Labels:      map[string]string{"role": "worker", "model": "glm-5.3-flash"},
				Argv:        []string{"codebuddy", "--model", "glm-5.3-flash"},
				Cwd:         "/srv/herdr-api",
				Keep:        true,
				State:       "live",
				PID:         &pid4,
				CreatedMs:   now - 8*60*1000,
				Status:      &Status{State: "working", Progress: &p68, App: "codebuddy", Title: "迁移 Webhook 路由", Msg: "正在更新 OpenAPI schema 与集成测试 (68%)"},
				Turn:        3,
				Title:       "远程迁移 · CodeBuddy GLM 5.3 Flash",
				Machine:     "prod-vps",
				ModelPreset: "codebuddy-glm-5.3-flash",
			},
		},
		messages: map[string][]ChatMessage{
			"t1": {
				{
					ID:        "t1-m1",
					Role:      "user",
					Content:   "帮我拆解 Herdr 桌面客户端的 IPC 桥接层，把代码审查交给 Qwen 4 35B，测试交给 CodeBuddy（用 HY 4 Flash 省钱）。",
					Timestamp: now - 22*60*1000,
					Status:    "done",
				},
				{
					ID:        "t1-m2",
					Role:      "assistant",
					Content:   "好的，我已使用 **DeepSeek 4.1 Flash** 完成任务拆解，并通过 `hc run --bg` 拉起了两个子智能体：\n\n1. `t2` (**code-reviewer**, `qwen-4-35b`)：负责只读审查 `internal/herdr/client.go` 与事件流解析。\n2. `t3` (**codebuddy-tests**, `codebuddy --model hy-4-flash`)：负责补充并发与 ANSI 清洗单元测试。\n\n子智能体会通过 `hc send t1` 向我汇报，你可以随时在左侧切换到任意对话接管。",
					Timestamp: now - 20*60*1000,
					Status:    "done",
				},
				{
					ID:        "t1-m3",
					Role:      "agent_report",
					Sender:    "t2 code-reviewer",
					Content:   "已完成 `internal/herdr/client.go` 审查：事件订阅重连逻辑安全；建议对 `ParseScreenToMessages` 中的正则预编译（已确认使用包级 `regexp.MustCompile`）。无阻塞性问题。",
					Timestamp: now - 9*60*1000,
					Status:    "done",
				},
				{
					ID:        "t1-m4",
					Role:      "assistant",
					Content:   "已收到 `t2` 的审查结论。目前 `t3` (**codebuddy-tests**) 正在等待你批准执行 `go test -race ./internal/...`，你可以在左侧 **需要你处理** 列表或直接点击右侧子智能体卡片一键放行。",
					Timestamp: now - 5*60*1000,
					Status:    "done",
				},
			},
			"t2": {
				{
					ID:        "t2-m1",
					Role:      "user",
					Content:   "只读审查 `internal/herdr/client.go` 和 `parser.go`，重点看 ANSI 清理与事件流断线重连。",
					Timestamp: now - 18*60*1000,
					Status:    "done",
				},
				{
					ID:        "t2-m2",
					Role:      "assistant",
					Content:   "### 审查结论（Qwen 4 35B）\n\n整体实现清晰，关键路径检查结果：\n\n```diff\n- // 若未过滤 OSC 7501 序列，原始状态码会混入对话正文\n+ s := ansiOSCRe.ReplaceAllString(raw, \"\")\n+ s = ansiCSIRe.ReplaceAllString(s, \"\")\n```\n\n- **事件流可靠性**：`hc events --json` 使用 `bufio.Scanner` 逐行读取，建议将 buffer 上限调至 1MB 防止长终端快照截断。\n- **父子汇报**：已通过 `hc send t1` 回传审查结果。",
					Timestamp: now - 10*60*1000,
					Status:    "done",
				},
			},
			"t3": {
				{
					ID:        "t3-m1",
					Role:      "user",
					Content:   "为 ANSI 解析器与模型省钱守卫补充单元测试，并运行 race detector。",
					Timestamp: now - 12*60*1000,
					Status:    "done",
				},
				{
					ID:        "t3-m2",
					Role:      "assistant",
					Content:   "已使用 **CodeBuddy · HY 4 Flash** 生成 6 组测试用例，覆盖：\n- CSI / OSC 7501 控制字符剥离\n- `<hc from=\"...\">` 子智能体汇报卡片提取\n- 省钱守卫（Cost Guard）高价模型拦截检测\n\n准备执行命令以验证测试结果：\n```bash\ngo test -race ./internal/...\n```\n请确认是否允许运行该命令。",
					Timestamp: now - 6*60*1000,
					Status:    "blocked",
				},
			},
			"prod-vps/t4": {
				{
					ID:        "t4-m1",
					Role:      "user",
					Content:   "在 prod-vps 上将旧版 Webhook 路由迁移到新的 JSON-RPC 事件桥接器，并跑一遍集成测试。",
					Timestamp: now - 8*60*1000,
					Status:    "done",
				},
				{
					ID:        "t4-m2",
					Role:      "assistant",
					Content:   "正在通过 **CodeBuddy · GLM 5.3 Flash** 在远程主机 `prod-vps` (`/srv/herdr-api`) 执行迁移：\n\n- [x] 更新 `routes/webhook.go` 为非阻塞通道分发\n- [x] 同步 OpenAPI 3.1 schema 定义\n- [ ] 运行集成测试套件（当前进度 **68%**）",
					Timestamp: now - 2*60*1000,
					Status:    "streaming",
				},
			},
		},
	}
	return ds
}

func (d *DemoStore) Snapshot(costGuard bool, presets []ModelPreset) Snapshot {
	d.mu.Lock()
	defer d.mu.Unlock()
	terms := make([]Terminal, len(d.terminals))
	copy(terms, d.terminals)
	machines := make([]Machine, len(d.machines))
	copy(machines, d.machines)
	templates := make([]Template, len(d.templates))
	copy(templates, d.templates)

	return Snapshot{
		Connection: ConnectionInfo{
			Mode:          "demo",
			HCInstalled:   false,
			ServerRunning: true,
			Message:       "演示模式：未检测到本地 hc (herdr-core)，可完整体验对话、Diff 审查、子智能体编排与权限审批",
			CostGuard:     costGuard,
		},
		Terminals: terms,
		Machines:  machines,
		Templates: templates,
		Presets:   presets,
	}
}

func (d *DemoStore) Conversation(addr string) (AgentConversation, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var target *Terminal
	var children []Terminal
	for i := range d.terminals {
		if d.terminals[i].Address == addr {
			cp := d.terminals[i]
			target = &cp
		}
		if d.terminals[i].Parent == addr {
			children = append(children, d.terminals[i])
		}
	}
	if target == nil {
		return AgentConversation{}, fmt.Errorf("agent %q not found", addr)
	}
	msgs := make([]ChatMessage, len(d.messages[addr]))
	copy(msgs, d.messages[addr])

	var rawBuilder strings.Builder
	for _, m := range msgs {
		if m.Role == "user" {
			rawBuilder.WriteString("❯ " + m.Content + "\n\n")
		} else if m.Role == "agent_report" {
			rawBuilder.WriteString(fmt.Sprintf("<hc from=%q>\n%s\n</hc>\n\n", m.Sender, m.Content))
		} else {
			rawBuilder.WriteString(m.Content + "\n\n")
		}
	}
	return AgentConversation{
		Terminal:  *target,
		Messages:  msgs,
		RawOutput: rawBuilder.String(),
		Children:  children,
	}, nil
}

func (d *DemoStore) Send(addr, text string) error {
	d.mu.Lock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		d.mu.Unlock()
		return fmt.Errorf("agent %q not found", addr)
	}
	now := time.Now().UnixMilli()
	d.messages[addr] = append(d.messages[addr], ChatMessage{
		ID:        fmt.Sprintf("%s-u-%d", addr, now),
		Role:      "user",
		Content:   text,
		Timestamp: now,
		Status:    "done",
	})
	presetName := d.terminals[idx].ModelPreset
	if presetName == "" {
		presetName = "deepseek-4.1-flash"
	}
	d.terminals[idx].Status = &Status{
		State: "working",
		App:   "herdr-demo",
		Title: "思考与执行中",
		Msg:   "正在处理你的消息…",
	}
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "terminal_updated", Address: addr})

	go func() {
		time.Sleep(850 * time.Millisecond)
		d.mu.Lock()
		idx := d.findIndexLocked(addr)
		if idx >= 0 {
			reply := fmt.Sprintf("已收到指令（当前模型：`%s`）：\n\n> %s\n\n我已在工作区 `%s` 完成分析与变更准备。如需进一步拆分子任务，可以点击右上角 **派生子智能体**，继续使用低成本 Flash / 35B 模型并行处理。", presetName, text, d.terminals[idx].Cwd)
			d.messages[addr] = append(d.messages[addr], ChatMessage{
				ID:        fmt.Sprintf("%s-a-%d", addr, time.Now().UnixMilli()),
				Role:      "assistant",
				Content:   reply,
				Timestamp: time.Now().UnixMilli(),
				Status:    "done",
			})
			d.terminals[idx].Turn++
			d.terminals[idx].Status = &Status{
				State: "idle",
				App:   "herdr-demo",
				Title: "就绪",
				Msg:   "等待下一条指令",
			}
		}
		d.mu.Unlock()
		d.emit(StreamEvent{Type: "message_updated", Address: addr})
	}()
	return nil
}

func (d *DemoStore) RespondBlocked(addr string, approve bool, note string) error {
	d.mu.Lock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		d.mu.Unlock()
		return fmt.Errorf("agent %q not found", addr)
	}
	actionText := "已拒绝该权限请求"
	if approve {
		actionText = "已批准执行该操作"
	}
	if strings.TrimSpace(note) != "" {
		actionText += "：" + strings.TrimSpace(note)
	}
	d.messages[addr] = append(d.messages[addr], ChatMessage{
		ID:        fmt.Sprintf("%s-perm-%d", addr, time.Now().UnixMilli()),
		Role:      "user",
		Content:   actionText,
		Timestamp: time.Now().UnixMilli(),
		Status:    "done",
	})
	d.terminals[idx].News = 0
	if approve {
		d.terminals[idx].Status = &Status{State: "working", App: "codebuddy", Title: "正在运行测试", Msg: "go test -race ./internal/..."}
	} else {
		d.terminals[idx].Status = &Status{State: "idle", App: "codebuddy", Title: "已取消执行", Msg: "等待替代指令"}
	}
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "terminal_updated", Address: addr})

	if approve {
		go func() {
			time.Sleep(900 * time.Millisecond)
			d.mu.Lock()
			idx := d.findIndexLocked(addr)
			if idx >= 0 {
				d.messages[addr] = append(d.messages[addr], ChatMessage{
					ID:        fmt.Sprintf("%s-done-%d", addr, time.Now().UnixMilli()),
					Role:      "assistant",
					Content:   "测试全部通过！\n\n```text\nok  \therdr-desktop/internal/herdr\t0.142s\nPASS\n```\n\n已通过 `hc send t1` 向父协调智能体汇报结果。",
					Timestamp: time.Now().UnixMilli(),
					Status:    "done",
				})
				d.terminals[idx].Turn++
				d.terminals[idx].Status = &Status{State: "done", App: "codebuddy", Title: "测试通过", Msg: "6/6 用例全部通过"}
			}
			d.mu.Unlock()
			d.emit(StreamEvent{Type: "message_updated", Address: addr})
		}()
	}
	return nil
}

func (d *DemoStore) Interrupt(addr string) error {
	d.mu.Lock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		d.mu.Unlock()
		return fmt.Errorf("agent %q not found", addr)
	}
	d.terminals[idx].Status = &Status{State: "idle", App: "herdr-demo", Title: "已中断当前轮次", Msg: "你可以输入新指令继续"}
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "terminal_updated", Address: addr})
	return nil
}

func (d *DemoStore) Launch(req LaunchRequest) (Terminal, error) {
	d.mu.Lock()
	addr := fmt.Sprintf("t%d", d.nextID)
	d.nextID++
	machine := req.Machine
	if machine == "" {
		machine = "local"
	}
	if machine != "local" {
		addr = machine + "/" + addr
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = "agent-" + strings.TrimPrefix(addr, machine+"/")
	}
	cwd := strings.TrimSpace(req.Cwd)
	if cwd == "" {
		cwd = "~/projects/herdr-desktop"
	}
	preset, ok := FindPreset(req.PresetID)
	cmd := strings.TrimSpace(req.CustomCmd)
	if cmd == "" && ok {
		cmd = preset.Command
	}
	if cmd == "" {
		cmd = "opencode --model deepseek-4.1-flash"
	}
	pid := 42000 + d.nextID
	term := Terminal{
		Address:     addr,
		Name:        name,
		Labels:      map[string]string{"model": preset.Model},
		Argv:        strings.Fields(cmd),
		Cwd:         cwd,
		Keep:        req.KeepAlive,
		State:       "live",
		PID:         &pid,
		CreatedMs:   time.Now().UnixMilli(),
		Status:      &Status{State: "idle", App: preset.Agent, Title: "已启动", Msg: "就绪，等待任务"},
		Title:       fmt.Sprintf("%s · %s", name, preset.Name),
		Parent:      req.ParentAddr,
		Machine:     machine,
		ModelPreset: req.PresetID,
	}
	d.terminals = append(d.terminals, term)
	intro := fmt.Sprintf("智能体 **%s** (`%s`) 已在 `%s` 启动。\n- 运行命令：`%s`\n- 所属主机：`%s`", name, addr, cwd, cmd, machine)
	d.messages[addr] = []ChatMessage{
		{
			ID:        fmt.Sprintf("%s-sys-1", addr),
			Role:      "system",
			Content:   intro,
			Timestamp: time.Now().UnixMilli(),
			Status:    "done",
		},
	}
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "snapshot", Address: addr})

	if strings.TrimSpace(req.Task) != "" {
		_ = d.Send(addr, strings.TrimSpace(req.Task))
	}
	return term, nil
}

func (d *DemoStore) Kill(addr string) error {
	d.mu.Lock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		d.mu.Unlock()
		return fmt.Errorf("agent %q not found", addr)
	}
	now := time.Now().UnixMilli()
	d.terminals[idx].State = "finished"
	d.terminals[idx].FinishedMs = &now
	d.terminals[idx].Reason = "killed"
	d.terminals[idx].Status = nil
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "snapshot", Address: addr})
	return nil
}

func (d *DemoStore) Remove(addr string) error {
	d.mu.Lock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		d.mu.Unlock()
		return fmt.Errorf("agent %q not found", addr)
	}
	d.terminals = append(d.terminals[:idx], d.terminals[idx+1:]...)
	delete(d.messages, addr)
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "snapshot"})
	return nil
}

func (d *DemoStore) WorkspaceDiff(addr string) (DiffResult, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	idx := d.findIndexLocked(addr)
	if idx < 0 {
		return DiffResult{}, fmt.Errorf("agent %q not found", addr)
	}
	cwd := d.terminals[idx].Cwd
	return DiffResult{
		Cwd:    cwd,
		Branch: "feat/herdr-chat-ui",
		Files: []DiffFile{
			{
				Path:      "internal/herdr/parser.go",
				Status:    "M",
				Additions: 6,
				Deletions: 2,
				Patch: `@@ -14,9 +14,13 @@ var (
 	hcMsgRe      = regexp.MustCompile("(?s)<hc\\s+from=\"([^\"]+)\"[^>]*>(.*?)</hc>")
 )
 
-// StripANSI strips raw sequences
+// StripANSI removes terminal escape sequences and normalizes CRLF.
 func StripANSI(raw string) string {
-	s := ansiCSIRe.ReplaceAllString(raw, "")
+	s := ansiOSCRe.ReplaceAllString(raw, "")
+	s = ansiCSIRe.ReplaceAllString(s, "")
+	s = ansiEscRe.ReplaceAllString(s, "")
+	s = strings.ReplaceAll(s, "\r\n", "\n")
+	s = strings.ReplaceAll(s, "\r", "")
 	return s
 }`,
			},
			{
				Path:      "internal/herdr/presets.go",
				Status:    "M",
				Additions: 4,
				Deletions: 1,
				Patch: `@@ -36,6 +36,9 @@ func DefaultModelPresets() []ModelPreset {
 		{
 			ID:          "codebuddy-hy-4-flash",
 			Name:        "CodeBuddy · HY 4 Flash",
-			Command:     "codebuddy",
+			Agent:       "codebuddy",
+			Model:       "hy-4-flash",
+			Command:     "codebuddy --model hy-4-flash",
+			Tier:        "economy",
 		},`,
			},
		},
	}, nil
}

func (d *DemoStore) AddMachine(req AddMachineRequest) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return fmt.Errorf("主机名不能为空")
	}
	d.mu.Lock()
	d.machines = append(d.machines, Machine{
		Name:      name,
		Host:      strings.TrimSpace(req.Host),
		Connected: true,
		Local:     false,
	})
	d.mu.Unlock()
	d.emit(StreamEvent{Type: "snapshot"})
	return nil
}

func (d *DemoStore) findIndexLocked(addr string) int {
	for i := range d.terminals {
		if d.terminals[i].Address == addr {
			return i
		}
	}
	return -1
}

func (d *DemoStore) emit(ev StreamEvent) {
	if d.onChange != nil {
		d.onChange(ev)
	}
}
