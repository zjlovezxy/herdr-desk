package herdr

import (
	"strings"
	"testing"
)

func TestStripANSI(t *testing.T) {
	raw := "\x1b]7501;state=working:progress=50\x1b\\\x1b[32mHello\x1b[0m\r\nWorld"
	got := StripANSI(raw)
	want := "Hello\nWorld"
	if got != want {
		t.Fatalf("StripANSI mismatch: got %q, want %q", got, want)
	}
}

func TestParseScreenToMessagesExtractsAgentReportsAndTurns(t *testing.T) {
	raw := "❯ 请审查 parser.go\n好的，正在分析。\n<hc from=\"t2 reviewer\">\n发现 1 个边界条件问题。\n</hc>\n已汇总审查结果。"
	msgs := ParseScreenToMessages("t1", raw, nil, &Status{State: "working"})
	if len(msgs) != 4 {
		t.Fatalf("expected 4 messages, got %d: %#v", len(msgs), msgs)
	}
	if msgs[0].Role != "user" || msgs[0].Content != "请审查 parser.go" {
		t.Fatalf("unexpected msg[0]: %#v", msgs[0])
	}
	if msgs[2].Role != "agent_report" || msgs[2].Sender != "t2 reviewer" {
		t.Fatalf("unexpected msg[2]: %#v", msgs[2])
	}
	if msgs[3].Status != "streaming" {
		t.Fatalf("expected last assistant message to be streaming, got %q", msgs[3].Status)
	}
}

func TestCostGuardAndPresets(t *testing.T) {
	presets := DefaultModelPresets()
	if len(presets) != 4 {
		t.Fatalf("expected 4 economy presets, got %d", len(presets))
	}
	for _, id := range []string{"deepseek-4.1-flash", "qwen-4-35b", "codebuddy-hy-4-flash", "codebuddy-glm-5.3-flash"} {
		if _, ok := FindPreset(id); !ok {
			t.Fatalf("missing expected preset %q", id)
		}
	}
	if expensive, label := IsExpensiveCommand("claude --model claude-4-opus"); !expensive || !strings.Contains(label, "Opus") {
		t.Fatalf("expected opus command to be flagged expensive, got %v %q", expensive, label)
	}
	if expensive, _ := IsExpensiveCommand("codebuddy --model hy-4-flash"); expensive {
		t.Fatalf("expected hy-4-flash to pass Cost Guard")
	}
}

func TestPresetStoreAndUnifiedDiff(t *testing.T) {
	dir := t.TempDir()
	ps := NewPresetStore(dir)
	if err := ps.UpdateCommand("deepseek-4.1-flash", "pi --model deepseek-4.1-flash"); err != nil {
		t.Fatalf("UpdateCommand failed: %v", err)
	}
	reloaded := NewPresetStore(dir)
	p, ok := reloaded.Find("deepseek-4.1-flash")
	if !ok || p.Command != "pi --model deepseek-4.1-flash" {
		t.Fatalf("expected persisted command, got %#v (ok=%v)", p, ok)
	}

	rawDiff := "diff --git a/main.go b/main.go\nindex 111..222 100644\n--- a/main.go\n+++ b/main.go\n@@ -1,2 +1,3 @@\n-old\n+new1\n+new2\n"
	files := parseUnifiedDiff(rawDiff)
	if len(files) != 1 || files[0].Path != "main.go" || files[0].Additions != 2 || files[0].Deletions != 1 {
		t.Fatalf("unexpected parsed diff: %#v", files)
	}
}
