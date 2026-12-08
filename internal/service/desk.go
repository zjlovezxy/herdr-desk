package service

import (
	"github.com/egoist/mygo"
	"herdr-desktop/internal/herdr"
)

// AgentUpdated notifies all open windows when an agent's status, output, or list changes.
var AgentUpdated = mygo.NewEvent[herdr.StreamEvent]("herdr:updated")

// Desk is the Go service bound to the MyGo TypeScript frontend.
type Desk struct {
	client *herdr.Client
}

// NewDesk initializes the Herdr Desk service and starts watching events when hc is available.
func NewDesk() *Desk {
	d := &Desk{}
	d.client = herdr.NewClient(func(ev herdr.StreamEvent) {
		_ = AgentUpdated.Broadcast(ev)
	})
	return d
}

// Close stops background watchers cleanly.
func (d *Desk) Close() {
	if d.client != nil {
		d.client.Close()
	}
}

// StartServer starts the local `hc` core daemon (`hc server start`).
func (d *Desk) StartServer() error {
	return d.client.StartServer()
}

// RefreshBinary re-scans PATH and standard install directories for `hc`.
func (d *Desk) RefreshBinary() {
	d.client.RefreshBinary()
}

// GetSnapshot returns the current connection state, all live/finished terminals, machines, and templates.
func (d *Desk) GetSnapshot() (herdr.Snapshot, error) {
	return d.client.Snapshot()
}

// GetConversation returns the parsed conversational timeline and live facts for one agent.
func (d *Desk) GetConversation(address string) (herdr.AgentConversation, error) {
	return d.client.Conversation(address)
}

// SendMessage sends a conversational message to an agent via `hc send`.
func (d *Desk) SendMessage(address string, text string) error {
	return d.client.Send(address, text)
}

// RespondBlocked approves or denies a blocked permission/question prompt on an agent.
func (d *Desk) RespondBlocked(address string, approve bool, note string) error {
	return d.client.RespondBlocked(address, approve, note)
}

// InterruptAgent stops an agent's current turn (`hc interrupt`).
func (d *Desk) InterruptAgent(address string) error {
	return d.client.Interrupt(address)
}

// LaunchAgent spawns a new coding agent or terminal in the background (`hc run --bg`).
func (d *Desk) LaunchAgent(req herdr.LaunchRequest) (herdr.Terminal, error) {
	return d.client.Launch(req)
}

// KillAgent terminates a running agent (`hc kill`).
func (d *Desk) KillAgent(address string) error {
	return d.client.Kill(address)
}

// RemoveAgent removes a finished agent from the list (`hc rm`).
func (d *Desk) RemoveAgent(address string) error {
	return d.client.Remove(address)
}

// PickAndPutFile opens a native file picker and uploads the selected file beside the agent via `hc put`.
func (d *Desk) PickAndPutFile(address string) (string, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Title: "选择要发送给智能体的文件",
	})
	if err != nil || len(paths) == 0 {
		return "", err
	}
	return d.client.PutFile(address, paths[0])
}

// GetWorkspaceDiff returns git diff changes in the selected agent's working directory.
func (d *Desk) GetWorkspaceDiff(address string) (herdr.DiffResult, error) {
	return d.client.WorkspaceDiff(address)
}

// AddMachine registers a remote SSH or custom-via machine with `hc machine add`.
func (d *Desk) AddMachine(req herdr.AddMachineRequest) error {
	return d.client.AddMachine(req)
}
