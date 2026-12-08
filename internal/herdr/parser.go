package herdr

import (
	"fmt"
	"regexp"
	"strings"
)

var (
	// Strips ANSI CSI, OSC, and single-char escape sequences.
	ansiCSIRe = regexp.MustCompile(`\x1b\[[0-?]*[ -/]*[@-~]`)
	ansiOSCRe = regexp.MustCompile(`\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)`)
	ansiEscRe = regexp.MustCompile(`\x1b[@-Z\\-_]`)
	// Matches herdr-core inter-agent messages: <hc from="t7 review">...</hc>
	hcMsgRe = regexp.MustCompile(`(?s)<hc\s+from="([^"]+)"[^>]*>(.*?)</hc>`)
	// Matches common interactive CLI prompt lines so we can split turns cleanly.
	promptLineRe = regexp.MustCompile(`^(?:❯|›|>|»|user:|You:)\s+(.+)$`)
)

// StripANSI removes terminal escape sequences and normalizes CRLF.
func StripANSI(raw string) string {
	s := ansiOSCRe.ReplaceAllString(raw, "")
	s = ansiCSIRe.ReplaceAllString(s, "")
	s = ansiEscRe.ReplaceAllString(s, "")
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "")
	return s
}

// ParseScreenToMessages converts raw `hc read` output plus locally recorded user sends
// into a clean conversational timeline (never exposing raw terminal chrome).
func ParseScreenToMessages(address string, raw string, sentHistory []ChatMessage, status *Status) []ChatMessage {
	clean := strings.TrimSpace(StripANSI(raw))
	if clean == "" && len(sentHistory) == 0 {
		return []ChatMessage{}
	}

	var messages []ChatMessage
	msgIndex := 0
	nextID := func(prefix string) string {
		msgIndex++
		return fmt.Sprintf("%s-%s-%d", address, prefix, msgIndex)
	}

	// First extract any <hc from="..."> inter-agent reports and replace them with markers.
	type extractedReport struct {
		marker string
		sender string
		body   string
	}
	var reports []extractedReport
	marked := hcMsgRe.ReplaceAllStringFunc(clean, func(match string) string {
		sub := hcMsgRe.FindStringSubmatch(match)
		if len(sub) < 3 {
			return match
		}
		marker := fmt.Sprintf("__HC_REPORT_%d__", len(reports))
		reports = append(reports, extractedReport{
			marker: marker,
			sender: strings.TrimSpace(sub[1]),
			body:   strings.TrimSpace(sub[2]),
		})
		return "\n" + marker + "\n"
	})

	lines := strings.Split(marked, "\n")
	var currentRole string
	var currentLines []string

	flush := func() {
		body := strings.TrimSpace(strings.Join(currentLines, "\n"))
		if body == "" {
			currentLines = nil
			return
		}
		role := currentRole
		if role == "" {
			role = "assistant"
		}
		messages = append(messages, ChatMessage{
			ID:      nextID(role),
			Role:    role,
			Content: body,
			Status:  "done",
		})
		currentLines = nil
	}

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)

		// Check if line is an extracted <hc> report marker
		isReport := false
		for _, r := range reports {
			if trimmed == r.marker {
				flush()
				messages = append(messages, ChatMessage{
					ID:      nextID("report"),
					Role:    "agent_report",
					Sender:  r.sender,
					Content: r.body,
					Status:  "done",
				})
				currentRole = "assistant"
				isReport = true
				break
			}
		}
		if isReport {
			continue
		}

		// Skip noisy box-drawing divider lines from CLI TUIs
		if isTUIChromeLine(trimmed) {
			continue
		}

		if m := promptLineRe.FindStringSubmatch(trimmed); len(m) == 2 {
			flush()
			messages = append(messages, ChatMessage{
				ID:      nextID("user"),
				Role:    "user",
				Content: strings.TrimSpace(m[1]),
				Status:  "done",
			})
			currentRole = "assistant"
			continue
		}

		if currentRole == "" {
			currentRole = "assistant"
		}
		currentLines = append(currentLines, line)
	}
	flush()

	// If the screen hasn't echoed the most recent user message yet, append pending sent messages.
	if len(sentHistory) > 0 {
		for _, sent := range sentHistory {
			found := false
			for _, m := range messages {
				if m.Role == "user" && strings.Contains(m.Content, sent.Content) {
					found = true
					break
				}
			}
			if !found {
				messages = append(messages, sent)
			}
		}
	}

	// Mark the last assistant message as streaming if the agent is currently working.
	if status != nil && status.State == "working" && len(messages) > 0 {
		last := &messages[len(messages)-1]
		if last.Role == "assistant" {
			last.Status = "streaming"
		}
	}

	return messages
}

func isTUIChromeLine(line string) bool {
	if line == "" {
		return false
	}
	chromeChars := "─━═┌┐└┘├┤┬┴┼╭╮╰╯│┃▀▄█░▒▓"
	count := 0
	total := 0
	for _, r := range line {
		total++
		if strings.ContainsRune(chromeChars, r) || r == ' ' {
			count++
		}
	}
	return total >= 8 && count == total
}
