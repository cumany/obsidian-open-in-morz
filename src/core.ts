// Pure helpers for the Open in Morz plugin.
// No Obsidian imports here: every export is unit-testable under plain Node.

import * as nodePath from "node:path";

export type LaunchMode = "auto" | "protocol" | "executable";

/** Formats accepted by `morz://export`; the Morz side whitelists the same set. */
export type ExportFormat = "pdf" | "docx" | "html" | "markdown";

export const EXPORT_FORMATS: ReadonlyArray<{ id: ExportFormat; label: string }> = [
  { id: "pdf", label: "PDF" },
  { id: "docx", label: "Word (.docx)" },
  { id: "html", label: "HTML" },
  { id: "markdown", label: "Markdown" },
];

export interface OpenInMorzSettings {
  launchMode: LaunchMode;
  /** Empty means auto-detect. */
  executablePath: string;
  extraArgs: string;
  jumpToCursor: boolean;
  openVaultContext: boolean;
  debugLogging: boolean;
  /** Last format chosen in the export dialog; empty until the first export. */
  lastExportFormat: ExportFormat | "";
}

export const DEFAULT_SETTINGS: OpenInMorzSettings = {
  launchMode: "auto",
  executablePath: "",
  extraArgs: "",
  jumpToCursor: true,
  openVaultContext: true,
  debugLogging: false,
  lastExportFormat: "",
};

export interface OpenTarget {
  vaultRoot: string;
  /** Absolute path. Empty when only the vault should be opened. */
  filePath?: string;
  /** 1-based line, only when the caller has a cursor. */
  line?: number;
  /** 1-based column. */
  ch?: number;
}

export type SettingsSlice = Pick<OpenInMorzSettings, "jumpToCursor" | "openVaultContext">;

/** Merge persisted data with defaults; unknown/invalid values fall back. */
export function normalizeSettings(raw: unknown): OpenInMorzSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const mode = data.launchMode;
  return {
    launchMode: mode === "protocol" || mode === "executable" ? mode : "auto",
    executablePath: typeof data.executablePath === "string" ? data.executablePath.trim() : "",
    extraArgs: typeof data.extraArgs === "string" ? data.extraArgs : "",
    jumpToCursor:
      typeof data.jumpToCursor === "boolean" ? data.jumpToCursor : DEFAULT_SETTINGS.jumpToCursor,
    openVaultContext:
      typeof data.openVaultContext === "boolean"
        ? data.openVaultContext
        : DEFAULT_SETTINGS.openVaultContext,
    debugLogging:
      typeof data.debugLogging === "boolean" ? data.debugLogging : DEFAULT_SETTINGS.debugLogging,
    lastExportFormat:
      data.lastExportFormat === "pdf" ||
      data.lastExportFormat === "docx" ||
      data.lastExportFormat === "html" ||
      data.lastExportFormat === "markdown"
        ? data.lastExportFormat
        : "",
  };
}

/** Same extensions Morz accepts from the OS (`is_document` in src-tauri/src/lib.rs). */
export function isMarkdownPath(filePath: string): boolean {
  return /\.(md|markdown|mdown|mkd|txt)$/i.test(filePath);
}

interface Position {
  line?: number;
  ch?: number;
}

function positionFor(target: OpenTarget, jumpToCursor: boolean): Position {
  if (!jumpToCursor || !target.line || target.line < 1) return {};
  const line = Math.floor(target.line);
  const ch = target.ch && target.ch > 0 ? Math.floor(target.ch) : undefined;
  return ch ? { line, ch } : { line };
}

/**
 * Build `morz://open?...` with per-value encoding. We do not use URLSearchParams:
 * it serialises spaces as `+`, while Morz's URL parser accepts both — but keeping
 * one canonical form makes copied links and tests easier to reason about.
 */
export function buildOpenUrl(target: OpenTarget, settings: SettingsSlice): string {
  const parts: string[] = [];
  if (target.filePath) parts.push(`path=${encodeURIComponent(target.filePath)}`);
  // A vault-only request without `vault` would just focus Morz, so the command
  // "Open vault in Morz" always carries the root even when single-tab mode is on.
  if (settings.openVaultContext || !target.filePath) {
    parts.push(`vault=${encodeURIComponent(target.vaultRoot)}`);
  }
  const position = positionFor(target, settings.jumpToCursor);
  if (position.line) parts.push(`line=${position.line}`);
  if (position.ch) parts.push(`ch=${position.ch}`);
  return `morz://open?${parts.join("&")}`;
}

/**
 * Build `morz://export?path=…&vault=…&format=…`.
 * Export always carries the vault root so links and attachments in the exported
 * document resolve against the same workspace.
 */
export function buildExportUrl(target: OpenTarget, format: ExportFormat): string {
  if (!target.filePath) throw new Error("Export needs a file path.");
  const parts = [
    `path=${encodeURIComponent(target.filePath)}`,
    `vault=${encodeURIComponent(target.vaultRoot)}`,
    `format=${format}`,
  ];
  return `morz://export?${parts.join("&")}`;
}

/**
 * `morz --goto <vault> <file>:<line>:<ch>`.
 * With no file (vault command) the folder is the only positional argument, which
 * Morz's startup path already treats as "open this folder as a workspace".
 */
export function buildGotoArgs(target: OpenTarget, settings: OpenInMorzSettings): string[] {
  const args = splitExtraArgs(settings.extraArgs).filter(arg => arg.startsWith("-"));
  if (!target.filePath) {
    args.push(target.vaultRoot);
    return args;
  }
  args.push("--goto");
  if (settings.openVaultContext) args.push(target.vaultRoot);
  args.push(formatLocation(target, settings.jumpToCursor) ?? target.filePath);
  return args;
}

/**
 * Split extra arguments on whitespace, keeping quoted groups together.
 * Backslashes are preserved: Windows paths must not be treated as escapes.
 */
export function splitExtraArgs(raw: string): string[] {
  const args: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  for (const char of raw) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        args.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }
  if (current) args.push(current);
  return args;
}

/** Expand `~`, strip wrapping quotes, and resolve a directory to the binary inside. */
export function normalizeUserPath(raw: string, platform: NodeJS.Platform, homeDir: string): string {
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  if (value === "~") return homeDir;
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    const rest = value.slice(2);
    return platform === "win32"
      ? nodePath.win32.join(homeDir, rest)
      : nodePath.posix.join(homeDir, rest);
  }
  const trimmed = value.replace(/[\\/]+$/, "");
  if (platform === "darwin" && trimmed.endsWith(".app")) return trimmed;
  return value;
}

/** Common install locations, highest priority first. Existence is checked by the caller. */
export function executableCandidates(
  platform: NodeJS.Platform,
  env: Record<string, string | undefined>,
  homeDir: string,
): string[] {
  const out: string[] = [];
  const add = (value?: string) => {
    if (value) out.push(value);
  };
  if (platform === "win32") {
    const local = env.LOCALAPPDATA;
    add(local && nodePath.win32.join(local, "Programs", "Morz", "Morz.exe"));
    add(local && nodePath.win32.join(local, "Morz", "Morz.exe"));
    add(env.ProgramFiles && nodePath.win32.join(env.ProgramFiles, "Morz", "Morz.exe"));
    add(
      env["ProgramFiles(x86)"] &&
        nodePath.win32.join(env["ProgramFiles(x86)"] as string, "Morz", "Morz.exe"),
    );
    for (const dir of pathEntries(env, platform)) {
      add(nodePath.win32.join(dir, "morz.exe"));
      add(nodePath.win32.join(dir, "Morz.exe"));
    }
  } else if (platform === "darwin") {
    add("/Applications/Morz.app/Contents/MacOS/morz");
    add("/Applications/Morz.app/Contents/MacOS/Morz");
    add(nodePath.posix.join(homeDir, "Applications", "Morz.app", "Contents", "MacOS", "morz"));
    for (const dir of pathEntries(env, platform)) add(nodePath.posix.join(dir, "morz"));
  } else {
    add("/usr/bin/morz");
    add("/usr/local/bin/morz");
    add("/opt/Morz/morz");
    add("/opt/morz/morz");
    add(nodePath.posix.join(homeDir, ".local", "bin", "morz"));
    for (const dir of pathEntries(env, platform)) add(nodePath.posix.join(dir, "morz"));
  }
  return [...new Set(out)];
}

/** Resolve a bare command name against PATH; returns candidates for the caller to stat. */
export function pathCandidatesForCommand(
  name: string,
  envPath: string | undefined,
  platform: NodeJS.Platform,
): string[] {
  if (!name || name.includes("/") || name.includes("\\")) return [];
  const suffixes = platform === "win32" && !/\.[a-z0-9]+$/i.test(name) ? [".exe"] : [""];
  const out: string[] = [];
  for (const dir of (envPath ?? "").split(platform === "win32" ? ";" : ":")) {
    const clean = dir.trim().replace(/^"(.*)"$/, "$1");
    if (!clean) continue;
    for (const suffix of suffixes) {
      out.push(
        platform === "win32"
          ? nodePath.win32.join(clean, name + suffix)
          : nodePath.posix.join(clean, name + suffix),
      );
    }
  }
  return [...new Set(out)];
}

function pathEntries(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform,
): string[] {
  const raw = platform === "win32" ? env.PATH ?? env.Path : env.PATH;
  return (raw ?? "")
    .split(platform === "win32" ? ";" : ":")
    .map(entry => entry.trim().replace(/^"(.*)"$/, "$1"))
    .filter(Boolean);
}

/**
 * Extract the executable from `reg query ...\morz\shell\open\command /ve`.
 * Handles both `"C:\path\morz.exe" "%1"` and an unquoted command line.
 */
export function parseWindowsProtocolCommand(output: string): string | null {
  const match = /REG_(?:EXPAND_)?SZ\s+(.+)/im.exec(output);
  if (!match) return null;
  const value = match[1].trim();
  if (!value) return null;
  if (value.startsWith('"')) {
    const end = value.indexOf('"', 1);
    return end > 1 ? value.slice(1, end) : null;
  }
  const token = value.split(/\s+/)[0];
  return token || null;
}

/** Format the `<file>:<line>:<ch>` positional Morz's `--goto` expects. */
export function formatLocation(target: OpenTarget, jumpToCursor: boolean): string | null {
  if (!target.filePath) return null;
  const position = positionFor(target, jumpToCursor);
  return position.line
    ? `${target.filePath}:${position.line}${position.ch ? `:${position.ch}` : ""}`
    : target.filePath;
}
