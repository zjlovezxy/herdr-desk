# Herdr Desk

基于 [MyGo](https://mygo.run/zh/docs) (`github.com/egoist/mygo@v1.0.0-beta.6`) 构建的 **Herdr / herdr-core** 对话式桌面客户端，界面体验参考 [Orca](https://github.com/stablyai/orca)，将后台运行的编码智能体（`hc`）呈现为清晰的多轮对话流，而不是原始终端窗格。

## 核心特性

- **对话优先（非终端界面）**：通过 `hc read` + ANSI/OSC 7501 清洗解析，把智能体输出转换为 Markdown、代码块、Diff 高亮与 `<hc from="...">` 子智能体汇报卡片；仅保留可选的只读“查看原文”抽屉用于诊断。
- **需要你处理（Needs You）队列**：实时订阅 `hc events --json`，自动置顶处于 `blocked`（`permission` / `question` / `auth`）或 `error` 状态的智能体，支持在对话内一键 **批准执行 (`y + enter`)** 或 **拒绝 (`n + enter`)**。
- **多主机 & 父子智能体编排**：左侧按本机与 SSH 远程主机（`hc machine ls` / `--on`）分组，并以父子层级展示协调者与派生子智能体；右侧检查器支持一键派生子智能体。
- **内置省钱守卫（Cost Guard）与低成本模型预设**：
  - `DeepSeek 4.1 Flash` (`opencode --model deepseek-4.1-flash`)
  - `Qwen 4 35B` (`opencode --model qwen-4-35b`)
  - `CodeBuddy · HY 4 Flash` (`codebuddy --model hy-4-flash`)
  - `CodeBuddy · GLM 5.3 Flash` (`codebuddy --model glm-5.3-flash`)
  - 开启省钱守卫时，自定义命令如包含高价模型（如 Opus / Sonnet / o1 / o3 / GPT-5 等）会被自动拦截提醒。
- **无缝演示模式**：本机未安装 `hc` 时自动进入可交互 Demo 模式，点击顶部状态胶囊即可随时切换 Live / Demo 模式。

## 快速开始

### 前置条件

- Go 1.27.3+（项目已在 `go.mod` 中声明 `go 1.27.4` 与 `tool github.com/egoist/mygo/cmd/mygo`）
- [Bun](https://bun.sh)
- （实时模式）安装 [herdr-core (`hc`)](https://github.com/herdrdev/herdr-core)：
  ```bash
  curl -fsSL https://releases.herdr.dev/core/install.sh | sh
  ```

### 开发与构建

```bash
# 安装前端依赖
bun install

# 生成 Go -> TypeScript 类型绑定 (src/mygo.ts)
go tool mygo generate

# 开发模式（热重载 Go + Vite）
bun run dev

# 构建当前平台桌面安装包（输出到 build/）
bun run build

# 跨平台打包（无需 cgo）
go tool mygo build -platform darwin/universal,windows/amd64,linux/amd64
```
