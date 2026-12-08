# Herdr Desk

基于 [MyGo](https://mygo.run/zh/docs) (`github.com/egoist/mygo@v1.0.0-beta.6`) 构建的 **Herdr / herdr-core** 对话式桌面客户端，参考 [herdr-app](https://github.com/herdrdev/herdr-app) 的智能体状态模型与 [Orca](https://github.com/stablyai/orca) 的主题系统与对话交互设计。

## 核心特性

- **对话优先（非终端界面）**：通过 `hc read` + ANSI/OSC 7501 清洗解析，将智能体输出转换为 Markdown、代码块、Diff 高亮与 `<hc from="...">` 子智能体汇报卡片；仅保留默认收起的只读 `hc read` 诊断抽屉。
- **严格对齐 Orca 主题模式**：复刻 Orca 的 App-Rail Shell（`--shell-frame` 外框与浮起的圆角 `--chat-canvas` 对话画布）、中性色板（Light / Dark / Auto）及状态语义色（Working 琥珀黄、Needs you 橙色、未读 Done 蓝色、Idle 绿色）。
- **对齐 herdr-app 智能体视图**：
  - 左侧支持 **优先级视图（Needs you → Done → Working → Idle）** 与 **按主机分组视图（含父子层级）** 一键切换。
  - 点开处于 `done` 状态的智能体后自动标记为已读（转为 `idle`），并清理标题中的旋转状态符、展示状态持续时间。
- **Diff 审查与批注回传**：读取工作区 `git diff`，支持对单个变更文件填写审查意见并一键回传给当前智能体。
- **零模型绑定**：不预设或限制任何模型，直接通过 `hc templates` 模板、任意 CLI 命令或默认 Shell 启动，并支持 `hc machine add` 纳管远程 SSH 主机。

## 开发与构建

```bash
bun install
go tool mygo generate
bun run dev
bun run build
```
