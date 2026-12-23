import { shell as electronShellApi } from "electron";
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
import type {
  Editor,
  EditorPosition,
  MarkdownFileInfo,
  Menu,
  SettingDefinitionItem,
} from "obsidian";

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
  type OpenInMorzSettings,
  type OpenTarget,
} from "./core";
import { currentLocale, t } from "./i18n";

interface ElectronShell {
  openExternal(url: string): Promise<void>;
}

const MORZ_SITE = "https://morz.app";
const MORZ_DOWNLOAD = {
  zh: "https://morz.app/#download",
  en: "https://morz.app/en/#download",
} as const;

function electronShell(): ElectronShell | null {
  return electronShellApi;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function exportLabel(format: ExportFormat): string {
  const keys = {
    pdf: "format.pdf",
    docx: "format.docx",
    html: "format.html",
    markdown: "format.markdown",
  } as const;
  return t(keys[format]);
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

    this.addRibbonIcon("external-link", t("ribbon.open"), () => {
      void this.openActiveNote();
    });

    this.addCommand({
      id: "open-current-note",
      name: t("command.openCurrentNote"),
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !isMarkdownPath(file.path)) return false;
        if (!checking) void this.openActiveNote();
        return true;
      },
    });

    this.addCommand({
      id: "open-vault",
      name: t("command.openVault"),
      checkCallback: checking => {
        if (!this.vaultRoot()) return false;
        if (!checking) void this.openVaultFolder();
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note",
      name: t("command.exportCurrentNote"),
      checkCallback: checking => {
        const file = this.app.workspace.getActiveFile();
        if (!file || !isMarkdownPath(file.path)) return false;
        if (!checking) this.openExportDialog(file);
        return true;
      },
    });

    this.addCommand({
      id: "export-current-note-last",
      name: t("command.reExportCurrentNote"),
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
              .setTitle(file.isRoot() ? t("menu.openVault") : t("menu.openFolder"))
              .setIcon("external-link")
              .onClick(() => void this.openFolder(file)),
          );
          return;
        }
        if (!(file instanceof TFile) || !isMarkdownPath(file.path)) return;
        menu.addItem(item =>
          item
            .setTitle(t("menu.open"))
            .setIcon("external-link")
            .onClick(() => void this.openFile(file)),
        );
        menu.addItem(item =>
          item
            .setTitle(t("menu.export"))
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
            .setTitle(t("menu.open"))
            .setIcon("external-link")
            .onClick(() => void this.openFile(file, editor.getCursor())),
        );
        menu.addItem(item =>
          item
            .setTitle(t("menu.export"))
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
      new Notice(t("notice.openNoteFirst"));
      return;
    }
    const cursor = view?.file?.path === file.path ? view.editor.getCursor() : null;
    await this.openFile(file, cursor);
  }

  /** "Open vault in Morz": register the vault as a Morz workspace, no file. */
  async openVaultFolder(): Promise<void> {
    const root = this.vaultRoot();
    if (!root) {
      new Notice(t("notice.localVaultOnly"));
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
    const url = currentLocale() === "zh" ? MORZ_DOWNLOAD.zh : MORZ_DOWNLOAD.en;
    const shell = electronShell();
    if (shell) {
      try {
        await shell.openExternal(url);
        return;
      } catch {
        // Fall through to window.open below.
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
      new Notice(t("notice.localVaultOnly"));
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
        .setTitle(t("menu.exportAgain", { format: exportLabel(last) }))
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
    } catch {
      // Keep exporting even if saving the preference fails.
    }
    if (process.platform === "win32" && !(await this.windowsProtocolCommand())) {
      new Notice(t("notice.exportNeedsProtocol", { site: MORZ_SITE }));
      return;
    }
    const url = buildExportUrl(target, format);
    await this.launchProtocolUrl(url);
  }

  /** Validate the file, flush the active editor, and build the absolute target. */
  private async targetFor(file: TFile): Promise<OpenTarget | null> {
    const root = this.vaultRoot();
    if (!root) {
      new Notice(t("notice.localVaultOnly"));
      return null;
    }
    if (!isMarkdownPath(file.path)) {
      new Notice(t("notice.notMarkdown", { name: file.name }));
      return null;
    }

    // Flush the active editor first: Morz reads the file from disk.
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active?.file?.path === file.path) {
      try {
        await active.save();
      } catch {
        new Notice(t("notice.saveFailed", { name: file.name }));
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
            t("notice.executableNotFound", { path: configured, site: MORZ_SITE }),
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
        new Notice(t("notice.couldNotFindMorz", { site: MORZ_SITE }));
        return;
      }

      // Automatic on Windows: if neither an executable nor a protocol handler
      // exists, say so instead of relying on the OS "choose an app" dialog.
      if (process.platform === "win32" && !(await this.windowsProtocolCommand())) {
        new Notice(t("notice.morzAndProtocolMissing", { site: MORZ_SITE }));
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
      new Notice(t("notice.systemUrlUnavailable"));
      return;
    }
    try {
      await shell.openExternal(url);
    } catch (error) {
      new Notice(
        t("notice.openLinkFailed", { error: errorMessage(error), site: MORZ_SITE }),
      );
    }
  }

  private launchExecutable(exe: string, target: OpenTarget): void {
    const args = buildGotoArgs(target, this.settings);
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
        new Notice(t("notice.launchFailed", { error: error.message }));
      });
      child.unref();
    } catch (error) {
      new Notice(t("notice.launchFailed", { error: errorMessage(error) }));
    }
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
    this.titleEl.setText(t("export.title"));
    this.contentEl.createEl("p", {
      text: t("export.chooseFormat", { name: this.file.name }),
    });

    let format: ExportFormat = this.plugin.settings.lastExportFormat || "pdf";
    new Setting(this.contentEl)
      .setName(t("export.format"))
      .addDropdown(dropdown => {
        for (const item of EXPORT_FORMATS) dropdown.addOption(item.id, exportLabel(item.id));
        dropdown.setValue(format).onChange(value => {
          format = value as ExportFormat;
        });
      })
      .addButton(button =>
        button.setButtonText(t("export.button")).onClick(() => {
          this.close();
          void this.plugin.exportFile(this.file, format);
        }),
      );

    new Setting(this.contentEl)
      .setName(t("export.installName"))
      .setDesc(t("export.installDesc"))
      .addButton(button =>
        button.setButtonText(t("common.downloadMorz")).onClick(() => {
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

  getControlValue(key: string): unknown {
    return (this.plugin.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
    await this.plugin.saveSettings();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: t("settings.installName"),
        desc: t("settings.installDesc"),
        render: (setting: Setting) => {
          setting.addButton(button =>
            button.setButtonText(t("common.downloadMorz")).onClick(() => {
              void this.plugin.openDownloadPage();
            }),
          );
        },
      },
      {
        name: t("settings.launchMethodName"),
        desc: t("settings.launchMethodDesc"),
        control: {
          type: "dropdown",
          key: "launchMode",
          defaultValue: "auto",
          options: {
            auto: t("settings.launchAuto"),
            protocol: t("settings.launchProtocol"),
            executable: t("settings.launchExecutable"),
          },
        },
      },
      {
        name: t("settings.executablePathName"),
        desc: t("settings.executablePathDesc"),
        render: (setting: Setting) => {
          setting.addText(text =>
            text
              .setPlaceholder(t("settings.executablePlaceholder"))
              .setValue(this.plugin.settings.executablePath)
              .onChange(async value => {
                this.plugin.settings.executablePath = value.trim();
                await this.plugin.saveSettings();
              }),
          );
          setting.addButton(button =>
            button.setButtonText(t("settings.detectButton")).onClick(async () => {
              const found = await this.plugin.detectExecutable();
              if (!found) {
                new Notice(t("notice.detectFailed", { site: MORZ_SITE }));
                return;
              }
              this.plugin.settings.executablePath = found;
              await this.plugin.saveSettings();
              this.update();
            }),
          );
          setting.addButton(button =>
            button.setButtonText(t("settings.testButton")).onClick(() => {
              void this.plugin.openActiveNote();
            }),
          );
        },
      },
      {
        name: t("settings.extraArgsName"),
        desc: t("settings.extraArgsDesc"),
        control: {
          type: "text",
          key: "extraArgs",
          placeholder: t("settings.extraArgsPlaceholder"),
        },
      },
      {
        name: t("settings.jumpToCursorName"),
        desc: t("settings.jumpToCursorDesc"),
        control: {
          type: "toggle",
          key: "jumpToCursor",
          defaultValue: true,
        },
      },
      {
        name: t("settings.vaultContextName"),
        desc: t("settings.vaultContextDesc"),
        control: {
          type: "toggle",
          key: "openVaultContext",
          defaultValue: true,
        },
      },
    ];
  }
}
