import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, test } from "node:test";

const require = createRequire(import.meta.url);
const Module = require("node:module");
const childProcess = require("node:child_process");
const esbuild = require("esbuild");
const mock = require("./obsidian-mock.cjs");

const bundlePath = path.resolve("tests/.build/main.cjs");
const realSpawn = childProcess.spawn;
const shellCalls = [];
let originalLoad;

before(async () => {
  mkdirSync(path.dirname(bundlePath), { recursive: true });
  await esbuild.build({
    entryPoints: ["src/main.ts"],
    bundle: true,
    external: ["obsidian", "electron"],
    format: "cjs",
    platform: "node",
    target: "es2018",
    outfile: bundlePath,
    logLevel: "silent",
  });

  originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "obsidian") return mock;
    if (request === "electron") {
      return {
        shell: {
          openExternal: async url => {
            shellCalls.push(url);
          },
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
});

after(() => {
  Module._load = originalLoad;
  childProcess.spawn = realSpawn;
});

async function loadPlugin({ basePath = "/vault", file = null, cursor = null } = {}) {
  const { default: PluginClass } = require(bundlePath);
  const state = { file, view: file ? new mock.MarkdownView(file, cursor) : null };
  const app = {
    vault: { adapter: basePath ? new mock.FileSystemAdapter(basePath) : {} },
    workspace: {
      getActiveFile: () => state.file,
      getActiveViewOfType: klass => (state.view instanceof klass ? state.view : null),
      on: (name, callback) => ({ name, callback }),
    },
  };
  const plugin = new PluginClass(app, {});
  await plugin.onload();
  return { plugin, state };
}

function trigger(plugin, name, ...args) {
  for (const event of plugin.registeredEvents) {
    if (event.name === name) event.callback(...args);
  }
}

function mockMenu() {
  const items = [];
  return {
    items,
    addItem(callback) {
      const item = {
        title: "",
        icon: "",
        click: null,
        setTitle(title) {
          this.title = title;
          return this;
        },
        setIcon(icon) {
          this.icon = icon;
          return this;
        },
        onClick(handler) {
          this.click = handler;
          return this;
        },
      };
      callback(item);
      items.push(item);
    },
  };
}

test("registers commands, ribbon, menus and settings", async () => {
  const { plugin } = await loadPlugin({ file: new mock.TFile("notes/a.md") });
  assert.ok(plugin.commands.has("open-current-note"));
  assert.ok(plugin.commands.has("open-vault"));
  assert.ok(plugin.commands.has("export-current-note"));
  assert.ok(plugin.commands.has("export-current-note-last"));
  assert.equal(plugin.ribbonItems.length, 1);
  assert.equal(plugin.ribbonItems[0].title, "Open in Morz");
  assert.equal(plugin.settingTabs.length, 1);
  assert.equal(plugin.registeredEvents.length, 2);
});

test("file and editor menus expose open and export", async () => {
  const file = new mock.TFile("notes/a.md");
  const { plugin } = await loadPlugin({ basePath: "/vault", file });

  const fileMenu = mockMenu();
  trigger(plugin, "file-menu", fileMenu, file, "file-explorer");
  assert.deepEqual(fileMenu.items.map(item => item.title), ["Open in Morz", "Export with Morz…"]);

  const editorMenu = mockMenu();
  trigger(plugin, "editor-menu", editorMenu, { getCursor: () => ({ line: 4, ch: 2 }) }, { file });
  assert.deepEqual(editorMenu.items.map(item => item.title), ["Open in Morz", "Export with Morz…"]);
});

test("folder menu opens the vault root as a workspace", async () => {
  const { plugin } = await loadPlugin({ basePath: "/vault" });
  plugin.settings.launchMode = "protocol";
  const menu = mockMenu();
  trigger(plugin, "file-menu", menu, new mock.TFolder("/"), "file-explorer");
  assert.deepEqual(menu.items.map(item => item.title), ["Open vault in Morz"]);

  shellCalls.length = 0;
  menu.items[0].click();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(shellCalls, [`morz://open?vault=${encodeURIComponent("/vault")}`]);
});

test("subfolder menu opens that folder", async () => {
  const { plugin } = await loadPlugin({ basePath: "/vault" });
  plugin.settings.launchMode = "protocol";
  const menu = mockMenu();
  trigger(plugin, "file-menu", menu, new mock.TFolder("notes"), "file-explorer");
  assert.deepEqual(menu.items.map(item => item.title), ["Open folder in Morz"]);

  shellCalls.length = 0;
  menu.items[0].click();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(shellCalls, [
    `morz://open?vault=${encodeURIComponent(path.join("/vault", "notes"))}`,
  ]);
});

test("export sends the whitelisted export URL", async () => {
  const file = new mock.TFile("notes/a.md");
  const { plugin } = await loadPlugin({ basePath: "/vault", file, cursor: { line: 4, ch: 2 } });
  plugin.settings.launchMode = "protocol";
  shellCalls.length = 0;

  await plugin.exportFile(file, "docx");
  assert.equal(plugin.settings.lastExportFormat, "docx");

  const absolute = path.join("/vault", "notes/a.md");
  assert.deepEqual(shellCalls, [
    `morz://export?path=${encodeURIComponent(absolute)}` +
      `&vault=${encodeURIComponent("/vault")}&format=docx`,
  ]);
});

test("remembers the last export format and re-exports", async () => {
  const file = new mock.TFile("notes/a.md");

  const fresh = await loadPlugin({ basePath: "/vault", file });
  assert.equal(fresh.plugin.settings.lastExportFormat, "");
  assert.equal(
    fresh.plugin.commands.get("export-current-note-last").checkCallback(true),
    false,
  );

  const { plugin } = await loadPlugin({ basePath: "/vault", file });
  plugin.settings.lastExportFormat = "docx";
  const quick = plugin.commands.get("export-current-note-last");
  assert.equal(quick.checkCallback(true), true);

  const menu = mockMenu();
  trigger(plugin, "file-menu", menu, file, "tab-header");
  assert.deepEqual(menu.items.map(item => item.title), [
    "Open in Morz",
    "Export with Morz…",
    "Export again with Morz (Word (.docx))",
  ]);
  assert.equal(typeof menu.items[2].click, "function");

  const calls = [];
  const original = plugin.exportFile;
  plugin.exportFile = async (target, format) => {
    calls.push({ path: target.path, format });
  };
  try {
    quick.checkCallback(false);
    menu.items[2].click();
    await new Promise(resolve => setTimeout(resolve, 0));
  } finally {
    plugin.exportFile = original;
  }
  assert.deepEqual(calls, [
    { path: "notes/a.md", format: "docx" },
    { path: "notes/a.md", format: "docx" },
  ]);
});

test("export dialog opens without Obsidian-specific failures", async () => {
  const file = new mock.TFile("notes/a.md");
  const { plugin } = await loadPlugin({ basePath: "/vault", file });
  assert.doesNotThrow(() => plugin.openExportDialog(file));
});

test("settings definitions expose controls and render rows", async () => {
  const { plugin } = await loadPlugin({ file: new mock.TFile("notes/a.md") });
  const tab = plugin.settingTabs[0];
  const defs = tab.getSettingDefinitions();
  assert.equal(defs.length, 6);
  for (const def of defs) {
    assert.equal(typeof def.name, "string");
    if (def.control) assert.equal(typeof def.control.key, "string");
    if (def.render) assert.doesNotThrow(() => def.render(new mock.Setting(), null));
  }
  assert.equal(tab.getControlValue("launchMode"), "auto");
  await tab.setControlValue("launchMode", "protocol");
  assert.equal(plugin.settings.launchMode, "protocol");
  assert.equal(tab.getControlValue("launchMode"), "protocol");
});

test("download link points to the official site", async () => {
  const { plugin } = await loadPlugin({ basePath: "/vault" });
  shellCalls.length = 0;
  await plugin.openDownloadPage();
  assert.deepEqual(shellCalls, ["https://morz.app/en/#download"]);
});

test("checkCallback is enabled only for Markdown notes", async () => {
  const markdown = await loadPlugin({ file: new mock.TFile("notes/a.md") });
  const command = markdown.plugin.commands.get("open-current-note");
  assert.equal(command.checkCallback(true), true);

  const canvas = await loadPlugin({ file: new mock.TFile("boards/a.canvas") });
  assert.equal(canvas.plugin.commands.get("open-current-note").checkCallback(true), false);
});

test("protocol mode sends the note URL with cursor", async () => {
  const file = new mock.TFile("notes/a.md");
  const { plugin } = await loadPlugin({
    basePath: "/vault",
    file,
    cursor: { line: 4, ch: 2 },
  });
  plugin.settings.launchMode = "protocol";
  shellCalls.length = 0;

  await plugin.openActiveNote();

  const absolute = path.join("/vault", "notes/a.md");
  assert.deepEqual(shellCalls, [
    `morz://open?path=${encodeURIComponent(absolute)}` +
      `&vault=${encodeURIComponent("/vault")}&line=5&ch=3`,
  ]);
});

test("vault command sends only the vault", async () => {
  const { plugin } = await loadPlugin({ basePath: "/vault" });
  plugin.settings.launchMode = "protocol";
  shellCalls.length = 0;

  await plugin.openVaultFolder();

  assert.deepEqual(shellCalls, [`morz://open?vault=${encodeURIComponent("/vault")}`]);
});

test("executable mode passes --goto and flag arguments", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "open-in-morz-"));
  const exe = path.join(dir, process.platform === "win32" ? "Morz.exe" : "morz");
  writeFileSync(exe, "");
  chmodSync(exe, 0o755);

  const file = new mock.TFile("notes/a.md");
  const { plugin } = await loadPlugin({
    basePath: "/vault",
    file,
    cursor: { line: 4, ch: 2 },
  });
  plugin.settings.launchMode = "executable";
  plugin.settings.executablePath = exe;
  plugin.settings.openVaultContext = false;
  plugin.settings.extraArgs = "--safe-mode";

  const calls = [];
  childProcess.spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return { once() {}, unref() {} };
  };
  try {
    await plugin.openActiveNote();
  } finally {
    childProcess.spawn = realSpawn;
  }

  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, exe);
  assert.deepEqual(calls[0].args, [
    "--safe-mode",
    "--goto",
    `${path.join("/vault", "notes/a.md")}:5:3`,
  ]);
  assert.equal(calls[0].options.detached, true);
  assert.equal(calls[0].options.stdio, "ignore");
});

test("reports a missing active note and non-Markdown files", async () => {
  mock.resetNotices();
  const empty = await loadPlugin({ basePath: "/vault" });
  await empty.plugin.openActiveNote();
  assert.ok(mock.notices.some(message => message.includes("open a note first")));

  mock.resetNotices();
  const canvas = await loadPlugin({ basePath: "/vault", file: new mock.TFile("boards/a.canvas") });
  await canvas.plugin.openActiveNote();
  assert.ok(mock.notices.some(message => message.includes("not a Markdown note")));
});
