import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildExportUrl,
  buildGotoArgs,
  buildOpenUrl,
  DEFAULT_SETTINGS,
  executableCandidates,
  formatLocation,
  isMarkdownPath,
  normalizeSettings,
  normalizeUserPath,
  parseWindowsProtocolCommand,
  pathCandidatesForCommand,
  splitExtraArgs,
  type OpenInMorzSettings,
} from "../src/core.ts";

function settings(overrides: Partial<OpenInMorzSettings> = {}): OpenInMorzSettings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

test("buildExportUrl always carries the vault and format", () => {
  const target = { vaultRoot: "C:\\笔记 库", filePath: "C:\\笔记 库\\a #1.md" };
  assert.equal(
    buildExportUrl(target, "pdf"),
    "morz://export?path=C%3A%5C%E7%AC%94%E8%AE%B0%20%E5%BA%93%5Ca%20%231.md" +
      "&vault=C%3A%5C%E7%AC%94%E8%AE%B0%20%E5%BA%93&format=pdf",
  );
  assert.ok(buildExportUrl(target, "docx").endsWith("&format=docx"));
  assert.throws(() => buildExportUrl({ vaultRoot: "/v" }, "pdf"), /file path/);
});

test("buildOpenUrl encodes paths, vault and position", () => {
  const url = buildOpenUrl(
    {
      vaultRoot: "C:\\笔记 库",
      filePath: "C:\\笔记 库\\a #1+2.md",
      line: 12,
      ch: 3,
    },
    settings(),
  );
  assert.equal(
    url,
    "morz://open?path=C%3A%5C%E7%AC%94%E8%AE%B0%20%E5%BA%93%5Ca%20%231%2B2.md" +
      "&vault=C%3A%5C%E7%AC%94%E8%AE%B0%20%E5%BA%93&line=12&ch=3",
  );
});

test("buildOpenUrl honors the vault and cursor switches", () => {
  const target = { vaultRoot: "/v", filePath: "/v/a.md", line: 2, ch: 4 };
  assert.equal(buildOpenUrl(target, settings({ openVaultContext: false })), "morz://open?path=%2Fv%2Fa.md&line=2&ch=4");
  assert.equal(buildOpenUrl(target, settings({ jumpToCursor: false })), "morz://open?path=%2Fv%2Fa.md&vault=%2Fv");
});

test("buildOpenUrl opens only the vault when there is no file", () => {
  assert.equal(
    buildOpenUrl({ vaultRoot: "D:\\Notes" }, settings()),
    "morz://open?vault=D%3A%5CNotes",
  );
  assert.equal(
    buildOpenUrl({ vaultRoot: "D:\\Notes" }, settings({ openVaultContext: false })),
    "morz://open?vault=D%3A%5CNotes",
  );
});

test("buildOpenUrl drops a column without a line", () => {
  assert.equal(
    buildOpenUrl({ vaultRoot: "/v", filePath: "/v/a.md", ch: 9 }, settings()),
    "morz://open?path=%2Fv%2Fa.md&vault=%2Fv",
  );
});

test("buildGotoArgs mirrors the open URL semantics", () => {
  const target = { vaultRoot: "/v", filePath: "/v/a b.md", line: 2, ch: 4 };
  assert.deepEqual(buildGotoArgs(target, settings()), ["--goto", "/v", "/v/a b.md:2:4"]);
  assert.deepEqual(buildGotoArgs(target, settings({ openVaultContext: false })), ["--goto", "/v/a b.md:2:4"]);
  assert.deepEqual(buildGotoArgs(target, settings({ jumpToCursor: false })), ["--goto", "/v", "/v/a b.md"]);
  assert.deepEqual(buildGotoArgs({ vaultRoot: "/v" }, settings()), ["/v"]);
});

test("buildGotoArgs keeps only flag-like extra arguments", () => {
  const target = { vaultRoot: "/v", filePath: "/v/a.md" };
  const args = buildGotoArgs(target, settings({ extraArgs: '--safe-mode "two words" stray' }));
  assert.deepEqual(args, ["--safe-mode", "--goto", "/v", "/v/a.md"]);
});

test("splitExtraArgs groups quotes and preserves backslashes", () => {
  assert.deepEqual(splitExtraArgs('--a  --b "c d" e'), ["--a", "--b", "c d", "e"]);
  assert.deepEqual(splitExtraArgs('"C:\\Program Files\\Morz"'), ["C:\\Program Files\\Morz"]);
  assert.deepEqual(splitExtraArgs(""), []);
  assert.deepEqual(splitExtraArgs("   "), []);
});

test("normalizeSettings merges defaults and rejects invalid values", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ launchMode: "bogus", jumpToCursor: "yes" }), DEFAULT_SETTINGS);
  assert.equal(normalizeSettings({ lastExportFormat: "image" }).lastExportFormat, "");

  const custom = normalizeSettings({
    launchMode: "executable",
    executablePath: "  C:\\Morz\\Morz.exe  ",
    extraArgs: "--safe-mode",
    jumpToCursor: false,
    openVaultContext: false,
    debugLogging: true,
    lastExportFormat: "docx",
  });
  assert.deepEqual(custom, {
    launchMode: "executable",
    executablePath: "C:\\Morz\\Morz.exe",
    extraArgs: "--safe-mode",
    jumpToCursor: false,
    openVaultContext: false,
    debugLogging: true,
    lastExportFormat: "docx",
  });
});

test("parseWindowsProtocolCommand reads quoted and unquoted values", () => {
  const quoted =
    "\r\nHKEY_CURRENT_USER\\Software\\Classes\\morz\\shell\\open\\command\r\n" +
    '    (Default)    REG_SZ    "C:\\Users\\me\\AppData\\Local\\Programs\\Morz\\Morz.exe" "%1"\r\n';
  assert.equal(
    parseWindowsProtocolCommand(quoted),
    "C:\\Users\\me\\AppData\\Local\\Programs\\Morz\\Morz.exe",
  );

  const unquoted = "    (Default)    REG_SZ    C:\\Morz\\Morz.exe \"%1\"";
  assert.equal(parseWindowsProtocolCommand(unquoted), "C:\\Morz\\Morz.exe");
  assert.equal(parseWindowsProtocolCommand("not a registry value"), null);
  assert.equal(parseWindowsProtocolCommand("    (Default)    REG_SZ    "), null);
});

test("executableCandidates covers the per-platform install locations", () => {
  const win = executableCandidates(
    "win32",
    {
      LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local",
      ProgramFiles: "C:\\Program Files",
      PATH: "C:\\Tools;C:\\Users\\me\\AppData\\Local\\Programs\\Morz",
    },
    "C:\\Users\\me",
  );
  assert.ok(win.includes("C:\\Users\\me\\AppData\\Local\\Programs\\Morz\\Morz.exe"));
  assert.ok(win.includes("C:\\Program Files\\Morz\\Morz.exe"));
  assert.equal(new Set(win).size, win.length);

  const mac = executableCandidates("darwin", { PATH: "/usr/local/bin:/opt/homebrew/bin" }, "/Users/me");
  assert.ok(mac.includes("/Applications/Morz.app/Contents/MacOS/morz"));
  assert.ok(mac.includes("/Users/me/Applications/Morz.app/Contents/MacOS/morz"));
  assert.ok(mac.includes("/usr/local/bin/morz"));

  const linux = executableCandidates("linux", { PATH: "/usr/bin:/home/me/bin" }, "/home/me");
  assert.ok(linux.includes("/usr/bin/morz"));
  assert.ok(linux.includes("/home/me/.local/bin/morz"));
  assert.ok(linux.includes("/home/me/bin/morz"));
});

test("pathCandidatesForCommand resolves bare names against PATH", () => {
  assert.deepEqual(pathCandidatesForCommand("morz", "C:\\A;C:\\B", "win32"), [
    "C:\\A\\morz.exe",
    "C:\\B\\morz.exe",
  ]);
  assert.deepEqual(pathCandidatesForCommand("morz", "/a:/b", "linux"), ["/a/morz", "/b/morz"]);
  assert.deepEqual(pathCandidatesForCommand("C:\\Morz\\Morz.exe", "C:\\A", "win32"), []);
});

test("normalizeUserPath expands home and strips wrapping quotes", () => {
  assert.equal(normalizeUserPath("~", "linux", "/home/me"), "/home/me");
  assert.equal(normalizeUserPath("~/bin/morz", "linux", "/home/me"), "/home/me/bin/morz");
  assert.equal(normalizeUserPath('"C:\\Morz\\Morz.exe"', "win32", "C:\\Users\\me"), "C:\\Morz\\Morz.exe");
  assert.equal(
    normalizeUserPath("/Applications/Morz.app/", "darwin", "/Users/me"),
    "/Applications/Morz.app",
  );
});

test("formatLocation matches the CLI positional", () => {
  assert.equal(
    formatLocation({ vaultRoot: "/v", filePath: "/v/a.md", line: 3, ch: 1 }, true),
    "/v/a.md:3:1",
  );
  assert.equal(formatLocation({ vaultRoot: "/v", filePath: "/v/a.md" }, true), "/v/a.md");
  assert.equal(formatLocation({ vaultRoot: "/v" }, true), null);
});

test("isMarkdownPath accepts the extensions Morz opens", () => {
  for (const name of ["a.md", "a.MD", "a.markdown", "a.mdown", "a.mkd", "a.txt"]) {
    assert.equal(isMarkdownPath(name), true, name);
  }
  for (const name of ["a.canvas", "a.png", "a.md.bak", "a"]) {
    assert.equal(isMarkdownPath(name), false, name);
  }
});
