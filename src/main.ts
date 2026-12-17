import { execFile, spawn } from "child_process";
import { accessSync, constants as fsConstants, existsSync, statSync } from "fs";
import * as os from "os";
import * as path from "path";

import {
  App,
  FileSystemAdapter,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  TFolder,
} from "obsidian";
import type { Editor, EditorPosition, MarkdownFileInfo, Menu } from "obsidian";

import {
  buildExportUrl,
  buildGotoArgs,
  buildOpenUrl,
  DEFAULT_SETTINGS,
  executableCandidates,
  EXPORT_FORMATS,
  isMarkdownPath,
  normalizeSettings,
  normalizeUserPath,
  parseWindowsProtocolCommand,
  pathCandidatesForCommand,
  type ExportFormat,
  type LaunchMode,
  type OpenInMorzSettings,
  type OpenTarget,
} from "./core";

interface ElectronShell {
  openExternal(url: string): Promise<void>;
}

const MORZ_SITE = "https://morz.app";
const MORZ_DOWNLOAD = {
  zh: "https://morz.app/#download",
  en: "https://morz.app/en/#download",
} as const;

/** Obsidian stores its UI language in localStorage; fall back to the system locale. */
function isChineseUi(): boolean {
  try {
    const language = window.localStorage.getItem("language") || navigator.language || "";
    return /^zh/i.test(language);
  } catch {
    return false;
  }
}

function electronShell(): ElectronShell | null {
  try {
    const electron = require("electron") as { shell?: ElectronShell };
    return electron.shell?.openExternal ? electron.shell : null;
  } catch {
    return null;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function exportLabel(format: ExportFormat): string {
  return EXPORT_FORMATS.find(item => item.id === format)?.label ?? format;
}

function queryRegistry(key: string): Promise<string | null> {
  return new Promise(resolve => {
    execFile(
      "reg.exe",
      ["query", key, "/ve"],
      { encoding: "utf8", windowsHide: true, timeout: 2000 },
      (error, stdout) => resolve(error ? null : String(stdout)),
    );
  });
}

export default class OpenInMorzPlugin extends Plugin {
  settings: OpenInMorzSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    this.settings = normalizeSettings(await this.loadData());
    this.addSettingTab(new OpenInMorzSettingTab(this.app, this));

    this.addRibbonIcon("external-link", "Open in Morz", () => {
      void this.openActiveNote();
    });

    this.addCommand({
      id: "open-current-note",
      name: "Open current note in Morz",
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !isMarkdownPath(file.path)) return false;
        if (!checking) void this.openActiveNote();
        return true;
      },
    });

    this.addCommand({
      id: "open-vault",
      name: "Open vault in Morz",
      checkCallback: checking => {
        if (!this.vaultRoot()) return false;
        if (!checking) void this.openVaultFolder();
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note",
      name: "Export current note with Morz…",
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !isMarkdownPath(file.path)) return false;
        if (!checking) this.openExportDialog(file);
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note-last",
      name: "Re-export current note with Morz",
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !isMarkdownPath(file.path)) return false;
        const last = this.settings.lastExportFormat;
        if (!last) return false;
        if (!checking) void this.exportFile(file, last);
        return true;
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu: Menu, file) => {
        if (file instanceof TFolder) {
          menu.addItem(item =>
            item
              .setTitle(file.isRoot() ? "Open vault in Morz" : "Open folder in Morz")
              .setIcon("external-link")
              .onClick(() => void this.openFolder(file)),
          );
          return;
        }
        if (!(file instanceof TFile) || !isMarkdownPath(file.path)) return;
        menu.addItem(item =>
          item
            .setTitle("Open in Morz")
            .setIcon("external-link")
            .onClick(() => void this.openFile(file)),
        );
        menu.addItem(item =>
          item
            .setTitle("Export with Morz…")
            .setIcon("download")
            .onClick(() => this.openExportDialog(file)),
        );
        this.addExportAgainItem(menu, file);
      }),
    );

    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu: Menu, editor: Editor, view: MarkdownFileInfo) => {
        const file = view.file;
        if (!file || !isMarkdownPath(file.path)) return;
        menu.addItem(item =>
          item
            .setTitle("Open in Morz")
            .setIcon("external-link")
            .onClick(() => void this.openFile(file, editor.getCursor())),
        );
        menu.addItem(item =>
          item
            .setTitle("Export with Morz…")
            .setIcon("download")
            .onClick(() => this.openExportDialog(file)),
        );
        this.addExportAgainItem(menu, file);
      }),
    );
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Command palette and ribbon: current Markdown view, at the caret. */
  async openActiveNote(): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const file = view?.file ?? this.app.workspace.getActiveFile();
    if (!file) {
      new Notice("Open in Morz: open a note first.");
      return;
    }
    const cursor = view?.file?.path === file.path ? view.editor.getCursor() : null;
    await this.openFile(file, cursor);
  }

  /** "Open vault in Morz": register the vault as a Morz workspace, no file. */
  async openVaultFolder(): Promise<void> {
    const root = this.vaultRoot();
    if (!root) {
      new Notice("Open in Morz only works with a local vault on desktop.");
      return;
    }
    await this.deliver({ vaultRoot: root });
  }

  /** Settings "Detect": run the same detection Automatic uses, ignoring the configured path. */
  async detectExecutable(): Promise<string | null> {
    return this.autoDetectExecutable();
  }

  /** Settings "Download Morz": open the official download section in the system browser. */
  async openDownloadPage(): Promise<void> {
    const url = isChineseUi() ? MORZ_DOWNLOAD.zh : MORZ_DOWNLOAD.en;
    const shell = electronShell();
    if (shell) {
      try {
        await shell.openExternal(url);
        return;
      } catch (error) {
        this.log("download link failed", error);
      }
    }
    if (typeof window !== "undefined") window.open(url, "_blank");
  }

  private async openFile(file: TFile, cursor?: EditorPosition | null): Promise<void> {
    const target = await this.targetFor(file);
    if (!target) return;
    if (cursor) {
      target.line = cursor.line + 1;
      target.ch = cursor.ch + 1;
    }
    await this.deliver(target);
  }

  /** File-menu on TFolder: open the vault root (or a subfolder) as a Morz workspace. */
  async openFolder(folder: TFolder): Promise<void> {
    const root = this.vaultRoot();
    if (!root) {
      new Notice("Open in Morz only works with a local vault on desktop.");
      return;
    }
    const folderPath = folder.isRoot() ? root : path.join(root, folder.path);
    await this.deliver({ vaultRoot: folderPath });
  }

  openExportDialog(file: TFile): void {
    new ExportFormatModal(this.app, this, file).open();
  }

  private addExportAgainItem(menu: Menu, file: TFile): void {
    const last = this.settings.lastExportFormat;
    if (!last) return;
    menu.addItem(item =>
      item
        .setTitle(`Export again with Morz (${exportLabel(last)})`)
        .setIcon("download")
        .onClick(() => void this.exportFile(file, last)),
    );
  }

  /** Export uses the URL protocol: the executable/--goto path cannot trigger an export command. */
  async exportFile(file: TFile, format: ExportFormat): Promise<void> {
    const target = await this.targetFor(file);
    if (!target) return;
    this.settings.lastExportFormat = format;
    try {
      await this.saveSettings();
    } catch (error) {
      this.log("save export format failed", error);
    }
    if (process.platform === "win32" && !(await this.windowsProtocolCommand())) {
      new Notice(
        isChineseUi()
          ? `Open in Morz: 导出需要 morz:// 协议。请从 ${MORZ_SITE} 安装 Morz，或在 Morz 设置里启用协议。`
          : `Open in Morz: export needs the morz:// protocol. Install Morz from ${MORZ_SITE} or enable the protocol in Morz settings.`,
      );
      return;
    }
    const url = buildExportUrl(target, format);
    this.log("export", url);
    await this.launchProtocolUrl(url);
  }

  /** Validate the file, flush the active editor, and build the absolute target. */
  private async targetFor(file: TFile): Promise<OpenTarget | null> {
    const root = this.vaultRoot();
    if (!root) {
      new Notice("Open in Morz only works with a local vault on desktop.");
      return null;
    }
    if (!isMarkdownPath(file.path)) {
      new Notice(`Open in Morz: “${file.name}” is not a Markdown note.`);
      return null;
    }

    // Flush the active editor first: Morz reads the file from disk.
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active?.file?.path === file.path) {
      try {
        await active.save();
      } catch (error) {
        this.log("save failed", error);
        new Notice(`Open in Morz: could not save “${file.name}” before sending it to Morz.`);
        return null;
      }
    }

    return { vaultRoot: root, filePath: path.join(root, file.path) };
  }

  private async deliver(target: OpenTarget): Promise<void> {
    const settings = this.settings;

    if (settings.launchMode !== "protocol") {
      const configured = settings.executablePath.trim();
      if (configured) {
        const exe = this.resolveUserExecutable(configured);
        if (!exe) {
          new Notice(
            isChineseUi()
              ? `Open in Morz: 找不到可执行文件：${configured}。请从 ${MORZ_SITE} 下载安装，或在设置里填写路径。`
              : `Open in Morz: executable not found: ${configured}. Download Morz from ${MORZ_SITE} or set the path.`,
          );
          return;
        }
        this.launchExecutable(exe, target);
        return;
      }

      const detected = await this.autoDetectExecutable();
      if (detected) {
        this.launchExecutable(detected, target);
        return;
      }
      if (settings.launchMode === "executable") {
        new Notice(
          isChineseUi()
            ? `Open in Morz: 没有找到 Morz。请从 ${MORZ_SITE} 下载安装，或在设置里填写可执行文件路径。`
            : `Open in Morz: could not find Morz. Download it from ${MORZ_SITE} or set the executable path.`,
        );
        return;
      }

      // Automatic on Windows: if neither an executable nor a protocol handler
      // exists, say so instead of relying on the OS "choose an app" dialog.
      if (process.platform === "win32" && !(await this.windowsProtocolCommand())) {
        new Notice(
          isChineseUi()
            ? `Open in Morz: 没有找到 Morz，morz:// 协议也未注册。请从 ${MORZ_SITE} 下载安装，或在设置里填写可执行文件路径。`
            : `Open in Morz: Morz was not found and the morz:// protocol is not registered. Download it from ${MORZ_SITE} or set the executable path.`,
        );
        return;
      }
    }

    await this.launchProtocol(target);
  }

  private vaultRoot(): string | null {
    const adapter = this.app.vault.adapter;
    return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : null;
  }

  private resolveUserExecutable(raw: string): string | null {
    const candidate = normalizeUserPath(raw, process.platform, os.homedir());
    if (!candidate) return null;

    if (process.platform === "darwin" && candidate.endsWith(".app")) {
      return existsSync(candidate) ? candidate : null;
    }
    if (this.isExecutableFile(candidate)) return candidate;

    try {
      if (existsSync(candidate) && statSync(candidate).isDirectory()) {
        const binary = path.join(candidate, process.platform === "win32" ? "Morz.exe" : "morz");
        if (this.isExecutableFile(binary)) return binary;
      }
    } catch {
      // Fall through to command resolution.
    }

    if (process.platform === "win32" && !/\.[a-z0-9]+$/i.test(candidate)) {
      const withExe = `${candidate}.exe`;
      if (this.isExecutableFile(withExe)) return withExe;
    }

    if (!candidate.includes("/") && !candidate.includes("\\")) {
      for (const entry of pathCandidatesForCommand(
        candidate,
        process.env.PATH,
        process.platform,
      )) {
        if (this.isExecutableFile(entry)) return entry;
      }
    }
    return null;
  }

  private async autoDetectExecutable(): Promise<string | null> {
    for (const candidate of executableCandidates(
      process.platform,
      process.env,
      os.homedir(),
    )) {
      if (this.isExecutableFile(candidate)) return candidate;
    }

    const fromRegistry = await this.windowsProtocolExecutable();
    if (fromRegistry) return fromRegistry;

    for (const entry of pathCandidatesForCommand(
      "morz",
      process.env.PATH,
      process.platform,
    )) {
      if (this.isExecutableFile(entry)) return entry;
    }
    return null;
  }

  /** The protocol entry is the most reliable way to find a per-user NSIS install. */
  private async windowsProtocolExecutable(): Promise<string | null> {
    const command = await this.windowsProtocolCommand();
    return command && this.isExecutableFile(command) ? command : null;
  }

  /** Whether Windows has a morz:// handler at all (its target may be missing). */
  private async windowsProtocolCommand(): Promise<string | null> {
    if (process.platform !== "win32") return null;
    for (const hive of ["HKCU", "HKLM"]) {
      const key = `${hive}\\Software\\Classes\\morz\\shell\\open\\command`;
      const output = await queryRegistry(key);
      if (!output) continue;
      const command = parseWindowsProtocolCommand(output);
      if (command) return command;
    }
    return null;
  }

  private isExecutableFile(filePath: string): boolean {
    try {
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) return false;
      if (process.platform !== "win32") accessSync(filePath, fsConstants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  private async launchProtocol(target: OpenTarget): Promise<void> {
    await this.launchProtocolUrl(buildOpenUrl(target, this.settings));
  }

  private async launchProtocolUrl(url: string): Promise<void> {
    const shell = electronShell();
    if (!shell) {
      new Notice("Open in Morz: system URL handling is unavailable. Restart Obsidian.");
      return;
    }
    this.log("protocol", url);
    try {
      await shell.openExternal(url);
    } catch (error) {
      this.log("openExternal failed", error);
      new Notice(
        isChineseUi()
          ? `Open in Morz: 无法打开链接（${errorMessage(error)}）。如果还没安装 Morz，请从 ${MORZ_SITE} 下载。`
          : `Open in Morz: could not open the link (${errorMessage(error)}). If Morz is not installed, download it from ${MORZ_SITE}.`,
      );
    }
  }

  private launchExecutable(exe: string, target: OpenTarget): void {
    const args = buildGotoArgs(target, this.settings);
    this.log("executable", exe, args);
    const options = {
      cwd: target.vaultRoot,
      detached: true,
      stdio: "ignore" as const,
      windowsHide: true,
    };
    try {
      const child =
        process.platform === "darwin" && exe.endsWith(".app")
          ? spawn("/usr/bin/open", ["-a", exe, "--args", ...args], options)
          : spawn(exe, args, options);
      child.once("error", error => {
        this.log("spawn failed", error);
        new Notice(`Open in Morz: could not launch Morz (${error.message}).`);
      });
      child.unref();
    } catch (error) {
      this.log("spawn threw", error);
      new Notice(`Open in Morz: could not launch Morz (${errorMessage(error)}).`);
    }
  }

  private log(...args: unknown[]): void {
    if (this.settings.debugLogging) console.log("[open-in-morz]", ...args);
  }
}

class ExportFormatModal extends Modal {
  plugin: OpenInMorzPlugin;
  file: TFile;

  constructor(app: App, plugin: OpenInMorzPlugin, file: TFile) {
    super(app);
    this.plugin = plugin;
    this.file = file;
  }

  onOpen(): void {
    this.titleEl.setText("Export with Morz");
    this.contentEl.createEl("p", {
      text:
        `Choose a format for “${this.file.name}”. Morz opens the note and its export dialog; ` +
        "you pick the save location there.",
    });

    let format: ExportFormat = this.plugin.settings.lastExportFormat || "pdf";
    new Setting(this.contentEl)
      .setName("Format")
      .addDropdown(dropdown => {
        for (const item of EXPORT_FORMATS) dropdown.addOption(item.id, item.label);
        dropdown.setValue(format).onChange(value => {
          format = value as ExportFormat;
        });
      })
      .addButton(button =>
        button.setButtonText("Export").onClick(() => {
          this.close();
          void this.plugin.exportFile(this.file, format);
        }),
      );

    new Setting(this.contentEl)
      .setName("Morz is not installed?")
      .setDesc("Export uses the morz:// protocol; install Morz from the official site first.")
      .addButton(button =>
        button.setButtonText("Download Morz").onClick(() => {
          void this.plugin.openDownloadPage();
        }),
      );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

class OpenInMorzSettingTab extends PluginSettingTab {
  plugin: OpenInMorzPlugin;

  constructor(app: App, plugin: OpenInMorzPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    const zh = isChineseUi();
    const t = (zhText: string, enText: string) => (zh ? zhText : enText);
    containerEl.empty();

    containerEl.createEl("p", {
      text: t(
        "Morz 是独立的 Markdown 编辑器。请先安装 Morz；未安装时本插件的命令无法生效。",
        "Morz is a separate Markdown editor. Install it first; the commands need the app.",
      ),
    });

    new Setting(containerEl)
      .setName(t("安装 Morz", "Install Morz"))
      .setDesc(
        t(
          "从官网下载并安装。安装版会自动注册 morz:// 协议；便携版可在下方填写可执行文件路径。",
          "Download and install it from the official site. The installed build registers the morz:// protocol; portable builds can use the executable path below.",
        ),
      )
      .addButton(button =>
        button.setButtonText(t("下载 Morz", "Download Morz")).onClick(() => {
          void this.plugin.openDownloadPage();
        }),
      );

    new Setting(containerEl)
      .setName("Launch method")
      .setDesc(
        "Automatic prefers a detected executable and falls back to the URL protocol. " +
          "Use URL protocol if you do not want the plugin to start a process.",
      )
      .addDropdown(dropdown =>
        dropdown
          .addOption("auto", "Automatic")
          .addOption("protocol", "URL protocol")
          .addOption("executable", "Executable")
          .setValue(this.plugin.settings.launchMode)
          .onChange(async value => {
            this.plugin.settings.launchMode = value as LaunchMode;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Executable path")
      .setDesc(
        "Leave empty to auto-detect. Accepts a Morz binary, a .app bundle on macOS, " +
          "an install folder, or a command name on PATH.",
      )
      .addText(text =>
        text
          .setPlaceholder("Auto-detect")
          .setValue(this.plugin.settings.executablePath)
          .onChange(async value => {
            this.plugin.settings.executablePath = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton(button =>
        button.setButtonText("Detect").onClick(async () => {
          const found = await this.plugin.detectExecutable();
          if (!found) {
            new Notice(
              t(
                `Open in Morz: 没有找到 Morz。请从 ${MORZ_SITE} 下载安装，或手动填写路径。`,
                `Open in Morz: executable not found. Download Morz from ${MORZ_SITE} or set the path manually.`,
              ),
            );
            return;
          }
          this.plugin.settings.executablePath = found;
          await this.plugin.saveSettings();
          this.display();
        }),
      )
      .addButton(button =>
        button.setButtonText("Test").onClick(() => {
          void this.plugin.openActiveNote();
        }),
      );

    new Setting(containerEl)
      .setName("Extra arguments")
      .setDesc(
        "Extra flags passed to the executable before --goto. Positional values are ignored " +
          "because they would change how Morz resolves the file.",
      )
      .addText(text =>
        text
          .setPlaceholder("--safe-mode")
          .setValue(this.plugin.settings.extraArgs)
          .onChange(async value => {
            this.plugin.settings.extraArgs = value;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Jump to cursor")
      .setDesc("Open the note at the same line and column you are editing.")
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.jumpToCursor).onChange(async value => {
          this.plugin.settings.jumpToCursor = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Open the whole vault as a workspace")
      .setDesc(
        "Passes the vault root so links, attachments and search resolve correctly. " +
          "Turn this off to open a single external tab instead.",
      )
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.openVaultContext).onChange(async value => {
          this.plugin.settings.openVaultContext = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("Debug logging")
      .setDesc("Print the final URL or argv and the detection result to the developer console.")
      .addToggle(toggle =>
        toggle.setValue(this.plugin.settings.debugLogging).onChange(async value => {
          this.plugin.settings.debugLogging = value;
          await this.plugin.saveSettings();
        }),
      );
  }
}
