package herdr

import "testing"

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

func TestParseUnifiedDiff(t *testing.T) {
	rawDiff := "diff --git a/main.go b/main.go\nindex 111..222 100644\n--- a/main.go\n+++ b/main.go\n@@ -1,2 +1,3 @@\n-old\n+new1\n+new2\n"
	files := parseUnifiedDiff(rawDiff)
	if len(files) != 1 || files[0].Path != "main.go" || files[0].Additions != 2 || files[0].Deletions != 1 {
		t.Fatalf("unexpected parsed diff: %#v", files)
	}
}
