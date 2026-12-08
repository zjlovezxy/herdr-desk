package herdr

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// DefaultModelPresets returns the cost-effective model presets prioritized by the user:
// - DeepSeek 4.1 Flash
// - Qwen 4 35B
// - CodeBuddy with HY 4 Flash
// - CodeBuddy with GLM 5.3 Flash
func DefaultModelPresets() []ModelPreset {
	return []ModelPreset{
		{
			ID:          "deepseek-4.1-flash",
			Name:        "DeepSeek 4.1 Flash",
			Agent:       "opencode",
			Model:       "deepseek-4.1-flash",
			Command:     "opencode --model deepseek-4.1-flash",
			Tier:        "economy",
			Badge:       "极低成本",
			Description: "默认主力省钱模型，响应极快，适合日常编码、重构与子智能体协作。",
			Recommended: true,
		},
		{
			ID:          "qwen-4-35b",
			Name:        "Qwen 4 35B",
			Agent:       "opencode",
			Model:       "qwen-4-35b",
			Command:     "opencode --model qwen-4-35b",
			Tier:        "economy",
			Badge:       "高性价比",
			Description: "35B 均衡代码推理模型，适合复杂架构设计、代码审查与多步任务。",
			Recommended: true,
		},
		{
			ID:          "codebuddy-hy-4-flash",
			Name:        "CodeBuddy · HY 4 Flash",
			Agent:       "codebuddy",
			Model:       "hy-4-flash",
			Command:     "codebuddy --model hy-4-flash",
			Tier:        "economy",
			Badge:       "CodeBuddy 省钱",
			Description: "CodeBuddy 搭配混元 4 Flash，超低成本、高并发友好的轻量执行智能体。",
			Recommended: true,
		},
		{
			ID:          "codebuddy-glm-5.3-flash",
			Name:        "CodeBuddy · GLM 5.3 Flash",
			Agent:       "codebuddy",
			Model:       "glm-5.3-flash",
			Command:     "codebuddy --model glm-5.3-flash",
			Tier:        "economy",
			Badge:       "CodeBuddy 省钱",
			Description: "CodeBuddy 搭配 GLM 5.3 Flash，中文理解与工具调用表现稳定且费用极低。",
			Recommended: true,
		},
	}
}

// PresetStore persists user-customized CLI commands for each model preset.
type PresetStore struct {
	mu      sync.Mutex
	path    string
	presets []ModelPreset
}

func NewPresetStore(dataDir string) *PresetStore {
	ps := &PresetStore{
		presets: DefaultModelPresets(),
	}
	if dataDir != "" {
		ps.path = filepath.Join(dataDir, "presets.json")
		if raw, err := os.ReadFile(ps.path); err == nil && len(raw) > 0 {
			var loaded []ModelPreset
			if json.Unmarshal(raw, &loaded) == nil && len(loaded) > 0 {
				ps.presets = loaded
			}
		}
	}
	return ps
}

func (ps *PresetStore) List() []ModelPreset {
	ps.mu.Lock()
	defer ps.mu.Unlock()
	out := make([]ModelPreset, len(ps.presets))
	copy(out, ps.presets)
	return out
}

func (ps *PresetStore) Find(id string) (ModelPreset, bool) {
	ps.mu.Lock()
	defer ps.mu.Unlock()
	for _, p := range ps.presets {
		if p.ID == id {
			return p, true
		}
	}
	return ModelPreset{}, false
}

func (ps *PresetStore) UpdateCommand(id, command string) error {
	command = strings.TrimSpace(command)
	ps.mu.Lock()
	defer ps.mu.Unlock()
	for i := range ps.presets {
		if ps.presets[i].ID == id {
			ps.presets[i].Command = command
			fields := strings.Fields(command)
			if len(fields) > 0 {
				ps.presets[i].Agent = fields[0]
			}
			break
		}
	}
	return ps.saveLocked()
}

func (ps *PresetStore) Reset() error {
	ps.mu.Lock()
	defer ps.mu.Unlock()
	ps.presets = DefaultModelPresets()
	return ps.saveLocked()
}

func (ps *PresetStore) saveLocked() error {
	if ps.path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(ps.path), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(ps.presets, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(ps.path, data, 0o644)
}

// FindPreset locates a default preset by ID.
func FindPreset(id string) (ModelPreset, bool) {
	for _, p := range DefaultModelPresets() {
		if p.ID == id {
			return p, true
		}
	}
	return ModelPreset{}, false
}

// IsExpensiveCommand checks whether a custom command appears to invoke a high-cost frontier model
// so Cost Guard can warn the user before launching.
func IsExpensiveCommand(cmd string) (bool, string) {
	lower := strings.ToLower(cmd)
	expensiveTokens := []struct {
		token string
		label string
	}{
		{"opus", "Claude Opus"},
		{"sonnet", "Claude Sonnet"},
		{"o1", "OpenAI o1"},
		{"o3", "OpenAI o3"},
		{"gpt-5", "GPT-5"},
		{"gpt-4.5", "GPT-4.5"},
		{"gemini-2.5-pro", "Gemini Pro"},
		{"claude-4", "Claude 4"},
	}
	for _, item := range expensiveTokens {
		if strings.Contains(lower, item.token) {
			return true, item.label
		}
	}
	return false, ""
}
