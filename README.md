# Open in Morz

[English](#open-in-morz) | [中文](#中文说明)

Open the current note, the whole vault, or a folder in [Morz](https://morz.app) — at the same line.
You can also hand a note to Morz's **export** dialog (PDF, Word, HTML, Markdown).

This plugin adds an entry point inside Obsidian for people who use Morz alongside Obsidian.
It does not sync, copy, or modify notes.

## Requirements

- Obsidian **1.13.0** or later on desktop (older versions can install 0.1.1 through `versions.json`).
- Morz must be installed on the same computer. The plugin does not install it for you.

- Download (English): [morz.app/en/#download](https://morz.app/en/#download)
- 下载（中文）：[morz.app/#download](https://morz.app/#download)

## Permissions

The plugin uses two desktop-only Node capabilities, both limited to finding and launching Morz:

- `fs`: checks whether candidate Morz executable paths exist (`Morz.exe`, `Morz.app`, `PATH` entries, and an install folder chosen in settings). It does not read or write note content.
- `child_process`: launches the detected/configured Morz executable with `--goto` in executable mode, and reads the Windows `morz://` handler command from the registry (`reg query`, read-only).

No network requests, no telemetry, and no note content leaves the vault.

## Features

- **Open current note** from the command palette, the file tree context menu,
  the editor context menu, the note tab context menu, or the ribbon.
- **Open vault** to use the whole Obsidian vault as a Morz workspace.
- **Open any folder in Morz** from the file tree context menu: the folder becomes a workspace.
- **Export current note**: PDF, Word (.docx), HTML, or Markdown. Morz opens the
  note and its own export dialog; you choose the save location there.
- **Remembers the last export format**: after the first export, `Re-export current note with
  Morz` and `Export again with Morz (format)` repeat it in one click.
- **Cursor position** is passed along, so Morz opens at the same line and column.
- **Two launch paths**: the `morz://` URL protocol, or a detected Morz executable.
  The executable path also works for portable builds that did not register the protocol.
  Export always uses the URL protocol, because it needs to trigger a Morz command.
- Desktop only. No network requests, no telemetry.

## Languages

The UI follows Obsidian's language: **English** and **简体中文** are bundled. Settings, commands,
context menus, the export dialog, and notices all use the same dictionary; other languages fall
back to English. To add a locale, add a dictionary with the same keys in `src/messages.ts`.

## Install

1. Install Morz from [morz.app/en/#download](https://morz.app/en/#download).
2. Install this plugin using one of the options below.

### Community plugins

Pending review. Once listed: Settings → Community plugins → Browse → search "Open in Morz".

### BRAT

Add `cumany/obsidian-open-in-morz` as a beta plugin.

### Manual

1. Download `main.js` and `manifest.json` from the latest GitHub release.
2. Put both files in `<vault>/.obsidian/plugins/open-in-morz/`.
3. Reload Obsidian and enable "Open in Morz" in Settings → Community plugins.

## Usage

| Entry | Action |
|---|---|
| Command palette: `Open current note` | Opens the active note; cursor position is included |
| Command palette: `Open vault` | Opens the vault root as a Morz workspace |
| Command palette: `Export current note…` | Choose PDF / Word / HTML / Markdown; Morz opens the export dialog |
| Command palette: `Re-export current note` | Reuses the last export format (available after the first export) |
| File tree → right click the vault root | Opens the vault as a Morz workspace |
| File tree → right click a folder | Opens that folder as a Morz workspace |
| File tree → right click a Markdown file | Opens or exports that file |
| Note tab → right click | Open in Morz / Export with Morz… / Export again with Morz (format) |
| Editor → right click | Opens at the caret, or opens the export dialog |
| Ribbon → Open in Morz | Opens the active note |

Only `.md`, `.markdown`, `.mdown`, `.mkd`, and `.txt` are accepted.

Export formats: **PDF**, **Word (.docx)**, **HTML**, **Markdown**. Export uses the
`morz://` protocol; the executable/`--goto` path only opens notes. The last format is
remembered in the plugin settings and becomes the default in the export dialog.

## Settings

| Setting | Default | Description |
|---|---|---|
| Launch method | Automatic | `Automatic` uses a detected executable and falls back to the URL protocol. `URL protocol` never starts a process. `Executable` requires a usable executable. |
| Executable path | empty | Empty = auto-detect. Accepts a binary, a macOS `.app` bundle, an install folder, or a command name on `PATH`. |
| Extra arguments | empty | Extra flags passed before `--goto`. Positional values are ignored because they would change how Morz resolves the file. |
| Jump to cursor | on | Include the 1-based `line`/`ch` in the link or CLI argument. |
| Open the whole vault as a workspace | on | Pass the vault root so links, attachments, and search resolve correctly. Turn off to open a single external tab instead. |

`Detect` fills the executable path with the first install found. `Test` runs the current
settings against the active note. The top of the settings page also has a **Download Morz**
button that opens the official site.

Detection order: configured path → common install locations → Windows protocol registry
(`HKCU/HKLM\Software\Classes\morz\shell\open\command`) → `morz` on `PATH`.

## How it works

Morz registers the `morz://` URL scheme when installed normally. This plugin builds

```
morz://open?path=<absolute file>&vault=<vault root>&line=<n>&ch=<n>
```

and hands it to the system. The `vault` parameter makes Morz open the folder as a workspace,
which is what keeps wikilinks and attachments working. Morz's existing single-instance
handler focuses the running window and passes the request to it.

In executable mode the plugin runs the equivalent CLI:

```
morz --goto <vault root> <absolute file>:<line>:<ch>
```

Both paths end in the same Morz deep-link handler.

For export, the plugin sends:

```
morz://export?path=<absolute file>&vault=<vault root>&format=pdf|docx|html|markdown
```

Morz opens the note first, then runs the matching export command. The save location,
page size, theme, and print options still come from Morz's export dialog.

## Troubleshooting

- **Nothing happens / the OS asks which app to use**: the `morz://` protocol is not
  registered. Install Morz from [morz.app/en/#download](https://morz.app/en/#download), or
  open Morz → Settings → General → File associations and enable the protocol. In the plugin,
  either set the executable path or switch to `Executable`.
- **"Executable not found"**: use `Detect`, or paste the path to the Morz binary
  (`Morz.exe` on Windows, `Morz.app` on macOS). Portable builds keep the executable wherever
  you unpacked it. If a custom Windows install path contains non-ASCII characters, paste it
  manually — the registry fallback is decoded as UTF-8 and may not match the console code page.
- **Links in the note point to the wrong place**: keep "Open the whole vault as a workspace"
  enabled. Opening a single external tab resolves links against Morz's current workspace.
- **The first open is slow on a large vault**: Morz indexes the vault the first time, exactly
  like opening the folder manually. Later opens reuse the workspace.
- **Linux AppImage**: the URL protocol may not be registered by the AppImage integration.
  Set the executable path (or put `morz` on `PATH`).
- **Export does nothing**: export needs the `morz://` protocol. Enable it in Morz
  (Settings → General → File associations), or reinstall Morz. The executable launch path
  only opens notes; it cannot trigger an export command.

## Privacy

The plugin reads the active file's path and cursor position, checks whether candidate
executable paths exist, and asks Windows for the `morz://` handler command. It makes no
network requests and stores only the settings listed above.

## Development

```bash
npm ci
npm test          # pure helpers + a mocked Obsidian host
npm run lint      # official eslint-plugin-obsidianmd checks
npm run build     # tsc --noEmit + esbuild -> main.js
npm run dev       # watch build with inline source maps
```

To try it in Obsidian, copy or symlink `manifest.json` and `main.js` into
`<vault>/.obsidian/plugins/open-in-morz/`, then reload the app.

Release: bump the version with `npm version patch|minor`, push the matching tag (no `v`
prefix), and let `.github/workflows/release.yml` attach `main.js` + `manifest.json`.

## 中文说明

在 Obsidian 里一键用 Morz 打开当前笔记、整个库或任意文件夹：命令面板、文件右键、编辑器右键和
Ribbon 都有入口；会带上光标行/列，Morz 打开后直接续写。默认把 Obsidian 库作为 Morz
工作区打开，双链和附件解析正确。也可以把当前笔记交给 Morz 的**导出对话框**：
PDF、Word (.docx)、HTML、Markdown。

### 前置条件

- Obsidian 桌面版 **1.13.0** 及以上（更旧版本会通过 `versions.json` 安装 0.1.1）。
- Morz 是独立应用，需要先安装；插件不会替你安装 Morz。

- 官网下载（中文）：[morz.app/#download](https://morz.app/#download)
- English download: [morz.app/en/#download](https://morz.app/en/#download)

导出依赖 `morz://` 协议（可执行文件/`--goto` 只能打开，不能触发导出命令）。

### 权限

插件只使用两项桌面端 Node 能力，且都只用于找到并启动 Morz：

- `fs`：检查候选的 Morz 可执行文件是否存在（`Morz.exe`、`Morz.app`、`PATH` 条目，
  以及设置里填写的安装目录）；不读写笔记内容。
- `child_process`：可执行文件模式下用 `--goto` 启动探测到/填写的 Morz；
  在 Windows 上通过 `reg query` 只读查询 `morz://` 协议命令。

无网络请求、无遥测，笔记内容不会离开本机。

### 功能

- 命令面板、文件树右键、编辑器右键、左侧 Ribbon 四个入口；
- 打开当前笔记，带光标行/列；
- 打开整个库或任意文件夹，把 Obsidian vault/文件夹作为 Morz 工作区，双链/附件/搜索上下文正确；
- **导出**：PDF、Word (.docx)、HTML、Markdown；Morz 打开目标笔记后调用它自己的导出命令，
  保存位置/页面参数仍由 Morz 的导出对话框决定；
- **记住上次导出格式**：第一次导出后，`再次导出当前笔记`（英文界面 `Re-export current note`）和
  `Export again with Morz (格式)` 可以一键重复；
- 双通道启动：`morz://` URL 协议，或自动探测 Morz 可执行文件；导出固定走协议；
- 只支持桌面版；无网络请求、无遥测、不改笔记内容。

### 多语言

界面语言跟随 Obsidian：内置 **English** 与 **简体中文**。设置项、命令、右键菜单、导出弹窗和提示
统一走同一套语言包；其他语言目前回退英文。新增语言只需在 `src/messages.ts` 加一份同 key 的字典。

### 安装插件

1. 先按上面的地址安装 Morz。
2. 插件安装方式：
   - 社区插件市场（审核通过后）：设置 → 第三方插件 → 浏览 → 搜索 “Open in Morz”；
   - BRAT：添加 `cumany/obsidian-open-in-morz`；
   - 手动：把 `main.js` 与 `manifest.json` 放到
     `<vault>/.obsidian/plugins/open-in-morz/`，重载 Obsidian 后启用。

### 使用

| 入口 | 动作 |
|---|---|
| 命令面板：`打开当前笔记`（英文界面 `Open current note`） | 打开当前笔记，带光标位置 |
| 命令面板：`打开整个库`（`Open vault`） | 把整个库作为 Morz 工作区打开 |
| 命令面板：`导出当前笔记…`（`Export current note…`） | 选 PDF / Word / HTML / Markdown，进入 Morz 导出对话框 |
| 命令面板：`再次导出当前笔记`（`Re-export current note`） | 用上次的导出格式再次导出（首次导出后出现） |
| 文件树右键库根目录 | 把整个库作为 Morz 工作区打开 |
| 文件树右键任意文件夹 | 把该文件夹作为 Morz 工作区打开 |
| 文件树右键 Markdown 文件 | 打开或导出该文件 |
| 笔记标签页右键 | Open in Morz / Export with Morz… / Export again with Morz (格式) |
| 编辑器右键 | 打开当前笔记并定位到光标，或打开导出对话框 |
| 左侧 Ribbon：Open in Morz | 打开当前笔记 |

只接受 `.md` / `.markdown` / `.mdown` / `.mkd` / `.txt`。其他类型会提示。

导出格式：**PDF**、**Word (.docx)**、**HTML**、**Markdown**。上次选的格式会记住，
并成为导出弹窗的默认值。

### 设置

| 设置 | 默认 | 说明 |
|---|---|---|
| Launch method | Automatic | `Automatic` 先找可执行文件，找不到再退回 URL 协议；`URL protocol` 不启动子进程；`Executable` 必须找到可执行文件 |
| Executable path | 空 | 留空自动探测；可填可执行文件、macOS `.app`、安装目录，或 PATH 里的命令名 |
| Extra arguments | 空 | 传给 `--goto` 之前的额外 flag；位置参数会被忽略，避免干扰 Morz 解析文件 |
| Jump to cursor | 开 | 把光标行/列写进 URL 或 CLI 参数 |
| Open the whole vault as a workspace | 开 | 传 vault 根目录，双链/附件/搜索才正确；关闭则作为单文件外部 tab 打开 |

设置页顶部有中英文说明和 **Download Morz / 下载 Morz** 按钮，未安装 Morz 时可直接打开官网下载页。
`Detect` 会把第一个探测到的安装路径填进设置，`Test` 对当前笔记执行一次。

探测顺序：设置路径 → 常见安装目录 → Windows 协议注册表
（`HKCU/HKLM\Software\Classes\morz\shell\open\command`）→ PATH 里的 `morz`。

### 故障排查

- **没反应 / 系统问用哪个应用打开**：`morz://` 协议未注册。先安装 Morz，或在
  Morz → 设置 → 通用 → 文件关联里启用协议；也可以在插件里填可执行文件路径。
- **提示找不到可执行文件**：点 `Detect`，或手动填 `Morz.exe` / `Morz.app` 的路径。
  绿色版在解压目录里；Windows 自定义路径含中文时建议手动粘贴（注册表回退按 UTF-8 解码）。
- **笔记里的双链/附件不对**：保持「Open the whole vault as a workspace」开启；单文件外部 tab
  会按 Morz 当前工作区解析链接。
- **大库第一次打开慢**：Morz 首次会索引整个库，和手动「打开文件夹」一致；之后复用工作区。
- **Linux AppImage**：协议可能没有注册，填可执行文件路径或把 `morz` 放进 PATH。
- **导出没反应**：导出必须用 `morz://` 协议；在 Morz → 设置 → 通用 → 文件关联里启用协议，
  或重新安装 Morz。可执行文件路径只能打开笔记，不能触发导出命令。

### 隐私

插件只读取当前文件路径、光标位置、候选可执行文件是否存在，以及 Windows 的 `morz://`
注册表命令；不联网、不上报、不读写笔记内容。

### 开发

```bash
npm ci
npm test          # 纯逻辑 + 假 Obsidian 宿主
npm run lint      # 官方 eslint-plugin-obsidianmd 检查
npm run build     # tsc --noEmit + esbuild -> main.js
npm run dev       # watch 构建
```

发布：`npm version patch|minor` 后推对应 tag（不带 `v`），
`.github/workflows/release.yml` 会附上 `main.js` + `manifest.json`。

## Keywords / 关键词

Obsidian, Morz, open in Morz, open vault, workspace, export, export note, re-export, PDF, Word,
DOCX, HTML, Markdown, 打开, 打开为工作区, 导出, 再次导出, 导出 PDF, 导出 Word, 导出 Markdown,
工作区, 笔记库, 标签页.

## License

MIT
