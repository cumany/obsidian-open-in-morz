// Default UI messages for the plugin. Add a new locale by adding another
// dictionary with the same MessageKey set and registering it in `messages`.

export type Locale = "en" | "zh";

export type MessageParams = Record<string, string | number>;

const en = {
  "ribbon.open": "Open in Morz",
  "command.openCurrentNote": "Open current note",
  "command.openVault": "Open vault",
  "command.exportCurrentNote": "Export current note…",
  "command.reExportCurrentNote": "Re-export current note",
  "menu.open": "Open in Morz",
  "menu.export": "Export with Morz…",
  "menu.exportAgain": "Export again with Morz ({format})",
  "menu.openVault": "Open vault in Morz",
  "menu.openFolder": "Open folder in Morz",
  "format.pdf": "PDF",
  "format.docx": "Word (.docx)",
  "format.html": "HTML",
  "format.markdown": "Markdown",
  "notice.openNoteFirst": "Open in Morz: open a note first.",
  "notice.localVaultOnly": "Open in Morz only works with a local vault on desktop.",
  "notice.notMarkdown": "Open in Morz: “{name}” is not a Markdown note.",
  "notice.saveFailed": "Open in Morz: could not save “{name}” before sending it to Morz.",
  "notice.exportNeedsProtocol":
    "Open in Morz: export needs the morz:// protocol. Install Morz from {site} or enable the protocol in Morz settings.",
  "notice.executableNotFound":
    "Open in Morz: executable not found: {path}. Download Morz from {site} or set the path.",
  "notice.couldNotFindMorz":
    "Open in Morz: could not find Morz. Download it from {site} or set the executable path.",
  "notice.morzAndProtocolMissing":
    "Open in Morz: Morz was not found and the morz:// protocol is not registered. Download it from {site} or set the executable path.",
  "notice.systemUrlUnavailable":
    "Open in Morz: system URL handling is unavailable. Restart Obsidian.",
  "notice.openLinkFailed":
    "Open in Morz: could not open the link ({error}). If Morz is not installed, download it from {site}.",
  "notice.launchFailed": "Open in Morz: could not launch Morz ({error}).",
  "notice.detectFailed":
    "Open in Morz: executable not found. Download Morz from {site} or set the path manually.",
  "settings.installName": "Install Morz",
  "settings.installDesc":
    "Morz is a separate Markdown editor. Install it first; the commands need the app. " +
    "Download it from the official site: the installed build registers the morz:// protocol; " +
    "portable builds can use the executable path below.",
  "common.downloadMorz": "Download Morz",
  "settings.launchMethodName": "Launch method",
  "settings.launchMethodDesc":
    "Automatic prefers a detected executable and falls back to the URL protocol. " +
    "Use URL protocol if you do not want the plugin to start a process.",
  "settings.launchAuto": "Automatic",
  "settings.launchProtocol": "URL protocol",
  "settings.launchExecutable": "Executable",
  "settings.executablePathName": "Executable path",
  "settings.executablePathDesc":
    "Leave empty to auto-detect. Accepts a Morz binary, a .app bundle on macOS, " +
    "an install folder, or a command name on PATH.",
  "settings.executablePlaceholder": "Auto-detect",
  "settings.detectButton": "Detect",
  "settings.testButton": "Test",
  "settings.extraArgsName": "Extra arguments",
  "settings.extraArgsDesc":
    "Extra flags passed to the executable before --goto. Positional values are ignored " +
    "because they would change how Morz resolves the file.",
  "settings.extraArgsPlaceholder": "--safe-mode",
  "settings.jumpToCursorName": "Jump to cursor",
  "settings.jumpToCursorDesc": "Open the note at the same line and column you are editing.",
  "settings.vaultContextName": "Open the whole vault as a workspace",
  "settings.vaultContextDesc":
    "Passes the vault root so links, attachments and search resolve correctly. " +
    "Turn this off to open a single external tab instead.",
  "export.title": "Export with Morz",
  "export.chooseFormat":
    "Choose a format for “{name}”. Morz opens the note and its export dialog; " +
    "you pick the save location there.",
  "export.format": "Format",
  "export.button": "Export",
  "export.installName": "Morz is not installed?",
  "export.installDesc":
    "Export uses the morz:// protocol; install Morz from the official site first.",
} as const;

export type MessageKey = keyof typeof en;

const zh: Record<MessageKey, string> = {
  "ribbon.open": "在 Morz 中打开",
  "command.openCurrentNote": "打开当前笔记",
  "command.openVault": "打开整个库",
  "command.exportCurrentNote": "导出当前笔记…",
  "command.reExportCurrentNote": "再次导出当前笔记",
  "menu.open": "在 Morz 中打开",
  "menu.export": "用 Morz 导出…",
  "menu.exportAgain": "用 Morz 再次导出（{format}）",
  "menu.openVault": "在 Morz 中打开整个库",
  "menu.openFolder": "在 Morz 中打开此文件夹",
  "format.pdf": "PDF",
  "format.docx": "Word (.docx)",
  "format.html": "HTML",
  "format.markdown": "Markdown",
  "notice.openNoteFirst": "Open in Morz：请先打开一篇笔记。",
  "notice.localVaultOnly": "Open in Morz 仅支持桌面端的本地库。",
  "notice.notMarkdown": "Open in Morz：“{name}”不是 Markdown 笔记。",
  "notice.saveFailed": "Open in Morz：发送给 Morz 前无法保存“{name}”。",
  "notice.exportNeedsProtocol":
    "Open in Morz：导出需要 morz:// 协议。请从 {site} 安装 Morz，或在 Morz 设置里启用协议。",
  "notice.executableNotFound":
    "Open in Morz：找不到可执行文件：{path}。请从 {site} 下载安装，或在设置里填写路径。",
  "notice.couldNotFindMorz":
    "Open in Morz：没有找到 Morz。请从 {site} 下载安装，或在设置里填写可执行文件路径。",
  "notice.morzAndProtocolMissing":
    "Open in Morz：没有找到 Morz，morz:// 协议也未注册。请从 {site} 下载安装，或在设置里填写可执行文件路径。",
  "notice.systemUrlUnavailable": "Open in Morz：系统 URL 处理不可用，请重启 Obsidian。",
  "notice.openLinkFailed":
    "Open in Morz：无法打开链接（{error}）。如果还没安装 Morz，请从 {site} 下载。",
  "notice.launchFailed": "Open in Morz：无法启动 Morz（{error}）。",
  "notice.detectFailed": "Open in Morz：没有找到 Morz。请从 {site} 下载安装，或手动填写路径。",
  "settings.installName": "安装 Morz",
  "settings.installDesc":
    "Morz 是独立的 Markdown 编辑器。请先安装 Morz；未安装时本插件的命令无法生效。" +
    "从官网下载并安装：安装版会自动注册 morz:// 协议；便携版可在下方填写可执行文件路径。",
  "common.downloadMorz": "下载 Morz",
  "settings.launchMethodName": "启动方式",
  "settings.launchMethodDesc":
    "自动模式优先使用探测到的可执行文件，找不到再退回 URL 协议。" +
    "不想让插件启动进程时可选 URL 协议。",
  "settings.launchAuto": "自动",
  "settings.launchProtocol": "URL 协议",
  "settings.launchExecutable": "可执行文件",
  "settings.executablePathName": "可执行文件路径",
  "settings.executablePathDesc":
    "留空自动探测。可填 Morz 可执行文件、macOS 的 .app、安装目录，或 PATH 里的命令名。",
  "settings.executablePlaceholder": "自动探测",
  "settings.detectButton": "检测",
  "settings.testButton": "测试",
  "settings.extraArgsName": "额外参数",
  "settings.extraArgsDesc":
    "传给可执行文件、位于 --goto 之前的额外 flag。位置参数会被忽略，" +
    "因为它们会改变 Morz 解析文件的方式。",
  "settings.extraArgsPlaceholder": "--safe-mode",
  "settings.jumpToCursorName": "跳转到光标",
  "settings.jumpToCursorDesc": "打开笔记时定位到相同的行和列。",
  "settings.vaultContextName": "将整个库作为工作区打开",
  "settings.vaultContextDesc":
    "传入 vault 根目录，确保双链、附件和搜索解析正确。关闭后改为打开单个外部标签页。",
  "export.title": "用 Morz 导出",
  "export.chooseFormat":
    "选择“{name}”的导出格式。Morz 会打开笔记并弹出它自己的导出对话框，保存位置在那里选择。",
  "export.format": "格式",
  "export.button": "导出",
  "export.installName": "还没安装 Morz？",
  "export.installDesc": "导出依赖 morz:// 协议，请先从官网安装 Morz。",
};

export const messages: Record<Locale, Record<MessageKey, string>> = { en, zh };

/** Map an Obsidian language code to a bundled locale; unknown codes use English. */
export function localeForLanguage(language: string): Locale {
  return /^zh/i.test(language) ? "zh" : "en";
}

/** Translate a message and interpolate `{name}` placeholders. */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: MessageParams,
): string {
  const template = messages[locale]?.[key] ?? en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}
