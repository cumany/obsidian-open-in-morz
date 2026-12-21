"use strict";

// Minimal Obsidian runtime mock for the plugin integration test.
// Only the APIs used by src/main.ts are implemented.

const notices = [];

class App {}

class Notice {
  constructor(message) {
    notices.push(String(message));
  }
}

class TFile {
  constructor(filePath) {
    this.path = filePath;
    this.name = filePath.split("/").pop() || filePath;
  }
}

class TFolder {
  constructor(folderPath) {
    this.path = folderPath;
    this.name = folderPath === "/" ? "/" : folderPath.split("/").pop() || folderPath;
  }

  isRoot() {
    return this.path === "/";
  }
}

class MarkdownView {
  constructor(file, cursor) {
    this.file = file;
    this.editor = {
      getCursor: () => cursor ?? { line: 0, ch: 0 },
    };
  }

  async save() {}
}

class FileSystemAdapter {
  constructor(basePath) {
    this.basePath = basePath;
  }

  getBasePath() {
    return this.basePath;
  }
}

class Plugin {
  constructor(app, manifest) {
    this.app = app;
    this.manifest = manifest;
    this.commands = new Map();
    this.ribbonItems = [];
    this.settingTabs = [];
    this.registeredEvents = [];
  }

  addCommand(command) {
    this.commands.set(command.id, command);
  }

  addRibbonIcon(icon, title, callback) {
    this.ribbonItems.push({ icon, title, callback });
  }

  addSettingTab(tab) {
    this.settingTabs.push(tab);
  }

  registerEvent(event) {
    this.registeredEvents.push(event);
  }

  async loadData() {
    return this.data ?? null;
  }

  async saveData(data) {
    this.data = data;
  }
}

class PluginSettingTab {
  constructor(app, plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = {
      empty() {},
      createEl() {
        return {};
      },
    };
  }

  update() {}
}

function getLanguage() {
  return "en";
}

class Modal {
  constructor(app) {
    this.app = app;
    this.titleEl = { setText() {} };
    this.contentEl = {
      empty() {},
      createEl() {
        return {};
      },
    };
  }

  open() {
    this.onOpen?.();
  }

  close() {
    this.onClose?.();
  }
}

function chainable() {
  const value = {};
  for (const name of [
    "addOption",
    "setValue",
    "onChange",
    "setPlaceholder",
    "setButtonText",
    "onClick",
    "setDisabled",
    "setTooltip",
  ]) {
    value[name] = () => value;
  }
  return value;
}

class Setting {
  setName() {
    return this;
  }

  setDesc() {
    return this;
  }

  addDropdown(callback) {
    callback(chainable());
    return this;
  }

  addText(callback) {
    callback(chainable());
    return this;
  }

  addButton(callback) {
    callback(chainable());
    return this;
  }

  addToggle(callback) {
    callback(chainable());
    return this;
  }
}

function resetNotices() {
  notices.length = 0;
}

module.exports = {
  App,
  FileSystemAdapter,
  getLanguage,
  MarkdownView,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  TFolder,
  notices,
  resetNotices,
};
