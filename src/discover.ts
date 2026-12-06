import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, isAbsolute } from "node:path";
import type {
  FileEntry,
  HookEntry,
  Inventory,
  McpServerEntry,
  ScanOptions,
} from "./types.js";

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  "dist",
  "build",
  "coverage",
  ".turbo",
  ".venv",
  "venv",
  "__pycache__",
  ".mypy_cache",
  ".pytest_cache",
  "target",
  "vendor",
]);

const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff",
  ".pdf", ".zip", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar", ".dmg",
  ".woff", ".woff2", ".ttf", ".otf", ".eot", ".mp3", ".mp4", ".mov",
  ".avi", ".wav", ".flac", ".webm", ".wasm", ".so", ".dylib", ".dll",
  ".exe", ".bin", ".class", ".jar", ".lock", ".sqlite", ".db",
]);

const SKIP_NAMES = new Set([".DS_Store", ".env", ".env.local", ".env.production"]);

const DEFAULT_MAX_FILES = 5000;
const MAX_FILE_BYTES = 1_000_000;
const MAX_CONFIG_BYTES = 8_000_000;
const MAX_WARNINGS = 20;

export class DiscoverError extends Error {}

function classify(ext: string): FileEntry["kind"] {
  switch (ext) {
    case ".md":
    case ".mdx":
    case ".markdown":
      return "markdown";
    case ".json":
      return "json";
    case ".sh":
    case ".bash":
    case ".zsh":
    case ".fish":
      return "shell";
    case ".py":
      return "python";
    case ".js":
    case ".mjs":
    case ".cjs":
    case ".jsx":
    case ".ts":
    case ".tsx":
      return "javascript";
    case ".yaml":
    case ".yml":
    case ".toml":
    case ".txt":
    case ".cfg":
    case ".ini":
    case ".conf":
    case ".xml":
    case ".html":
    case ".htm":
    case ".plist":
    case ".md.txt":
      return "text";
    default:
      return "other";
  }
}

function isGitHubTarget(target: string): boolean {
  return (
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/[^/]+\/[^/#?]+/i.test(target) ||
    /^git@github\.com:/i.test(target)
  );
}

async function walk(
  root: string,
  maxFiles: number,
  warnings: string[],
): Promise<{ paths: string[]; skipped: number }> {
  const paths: string[] = [];
  let skipped = 0;
  const stack: string[] = [root];

  while (stack.length > 0) {
    const dir = stack.pop() as string;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      if (warnings.length < MAX_WARNINGS) warnings.push(`cannot read directory: ${dir}`);
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        skipped++;
        continue;
      }
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          skipped++;
          continue;
        }
        stack.push(join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      if (SKIP_NAMES.has(entry.name)) continue;
      if (BINARY_EXT.has(extname(entry.name).toLowerCase())) {
        skipped++;
        continue;
      }
      if (paths.length >= maxFiles) {
        skipped++;
        continue;
      }
      paths.push(join(dir, entry.name));
    }
  }

  paths.sort();
  return { paths, skipped };
}

async function readEntry(
  abs: string,
  rel: string,
  limit: number,
  warnings: string[],
): Promise<FileEntry | null> {
  const ext = extname(abs).toLowerCase();
  const kind = classify(ext);
  if (kind === "other") return null;
  let size = 0;
  try {
    const stat = await fs.stat(abs);
    size = stat.size;
  } catch {
    if (warnings.length < MAX_WARNINGS) warnings.push(`cannot stat: ${rel}`);
    return null;
  }
  if (size > limit) {
    if (warnings.length < MAX_WARNINGS) warnings.push(`skipped large file (${size} bytes): ${rel}`);
    return null;
  }
  try {
    const text = await fs.readFile(abs, "utf8");
    return { path: abs, rel, kind, text };
  } catch {
    if (warnings.length < MAX_WARNINGS) warnings.push(`cannot read: ${rel}`);
    return null;
  }
}

function displayPath(base: string, abs: string): string {
  const rel = relative(base, abs);
  if (rel === "" || rel.startsWith("..")) return abs;
  return rel;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function approxLine(text: string, needle: string): number {
  const idx = text.indexOf(needle);
  if (idx < 0) return 1;
  let line = 1;
  for (let i = 0; i < idx; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function collectMcpServers(
  node: unknown,
  source: string,
  text: string,
  out: McpServerEntry[],
  depth = 0,
): void {
  if (depth > 10) return;
  const obj = recordOf(node);
  if (!obj) return;

  const servers = recordOf(obj.mcpServers);
  if (servers) {
    for (const [name, raw] of Object.entries(servers)) {
      const server = recordOf(raw);
      if (!server) continue;
      const args = Array.isArray(server.args)
        ? server.args.filter((a): a is string => typeof a === "string")
        : undefined;
      const env = recordOf(server.env);
      out.push({
        name,
        command: typeof server.command === "string" ? server.command : undefined,
        args,
        env: env
          ? Object.fromEntries(
              Object.entries(env).filter((e): e is [string, string] => typeof e[1] === "string"),
            )
          : undefined,
        url: typeof server.url === "string" ? server.url : undefined,
        source,
        line: approxLine(text, `"${name}"`),
      });
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    if (key === "mcpServers") continue;
    if (Array.isArray(value)) {
      for (const item of value) collectMcpServers(item, source, text, out, depth + 1);
    } else if (recordOf(value)) {
      collectMcpServers(value, source, text, out, depth + 1);
    }
  }
}

function collectHooks(
  node: unknown,
  source: string,
  text: string,
  out: HookEntry[],
  depth = 0,
): void {
  if (depth > 10) return;
  const obj = recordOf(node);
  if (!obj) return;

  const hooks = recordOf(obj.hooks);
  if (hooks) {
    for (const [event, rawList] of Object.entries(hooks)) {
      if (!Array.isArray(rawList)) continue;
      for (const rawItem of rawList) {
        const item = recordOf(rawItem);
        if (!item) continue;
        const matcher = typeof item.matcher === "string" ? item.matcher : undefined;
        const commands: string[] = [];
        if (typeof item.command === "string") commands.push(item.command);
        if (Array.isArray(item.hooks)) {
          for (const inner of item.hooks) {
            const ih = recordOf(inner);
            if (ih && typeof ih.command === "string") commands.push(ih.command);
          }
        }
        for (const command of commands) {
          out.push({
            event,
            matcher,
            command,
            source,
            line: approxLine(text, command.slice(0, 40)),
          });
        }
      }
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    if (key === "hooks") continue;
    if (Array.isArray(value)) {
      for (const item of value) collectHooks(item, source, text, out, depth + 1);
    } else if (recordOf(value)) {
      collectHooks(value, source, text, out, depth + 1);
    }
  }
}

function parseConfig(
  file: FileEntry,
  mcpServers: McpServerEntry[],
  hooks: HookEntry[],
  warnings: string[],
): void {
  const name = basename(file.path);
  const isConfig =
    name === ".claude.json" ||
    name === ".mcp.json" ||
    name === "claude_desktop_config.json" ||
    /^settings(\.local)?\.json$/.test(name);
  if (!isConfig && name !== "package.json") return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(file.text);
  } catch {
    if (isConfig && warnings.length < MAX_WARNINGS) {
      warnings.push(`invalid JSON, skipped structure extraction: ${file.rel}`);
    }
    return;
  }
  if (name !== "package.json") {
    collectMcpServers(parsed, file.rel, file.text, mcpServers);
  }
  if (/^settings(\.local)?\.json$/.test(name)) {
    collectHooks(parsed, file.rel, file.text, hooks);
  }
}

/** Removes duplicate MCP/hook entries that appear both at top level and in projects. */
function dedupeEntries<T extends { source: string; line: number }>(entries: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const entry of entries) {
    const k = `${entry.source}:${entry.line}:${key(entry)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(entry);
  }
  return out;
}

export async function discover(options: ScanOptions = {}): Promise<Inventory> {
  const started = Date.now();
  const warnings: string[] = [];
  const home = resolve(options.home ?? homedir());
  const cwd = resolve(options.cwd ?? process.cwd());
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;

  let targetLabel = "default Claude locations";
  let base = home;
  let rootDirs: string[] = [];
  let singleFile: string | null = null;
  const extraFiles = new Set<string>();

  if (options.target) {
    const target = options.target.trim();
    if (isGitHubTarget(target)) {
      throw new DiscoverError(
        "Remote GitHub targets are disabled: skill-guard never uses the network or runs git clone. " +
          "Clone the repository yourself and pass the local path instead.",
      );
    }
    const abs = resolve(cwd, target);
    let stat;
    try {
      stat = await fs.stat(abs);
    } catch {
      throw new DiscoverError(`target not found: ${target}`);
    }
    targetLabel = options.targetLabel ?? target;
    if (stat.isFile()) {
      singleFile = abs;
      base = dirname(abs);
    } else if (stat.isDirectory()) {
      base = abs;
      rootDirs = [abs];
    } else {
      throw new DiscoverError(`target is not a regular file or directory: ${target}`);
    }
  } else {
    const skillRoots = [
      join(home, ".claude", "skills"),
      join(cwd, ".claude", "skills"),
      join(home, ".claude", "plugins"),
      join(cwd, ".claude", "plugins"),
    ];
    rootDirs = [...new Set(skillRoots)];
    const configCandidates = [
      join(home, ".claude.json"),
      join(home, ".claude", "settings.json"),
      join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json"),
      join(cwd, ".claude.json"),
      join(cwd, ".mcp.json"),
      join(cwd, "claude_desktop_config.json"),
      join(cwd, ".claude", "settings.json"),
      join(cwd, ".claude", "settings.local.json"),
    ];
    for (const candidate of configCandidates) {
      try {
        const stat = await fs.stat(candidate);
        if (stat.isFile()) extraFiles.add(candidate);
      } catch {
        // absent is fine
      }
    }
  }

  const paths = new Set<string>();
  let skipped = 0;

  if (singleFile) {
    paths.add(singleFile);
  } else {
    for (const dir of rootDirs) {
      try {
        const stat = await fs.stat(dir);
        if (!stat.isDirectory()) continue;
      } catch {
        continue;
      }
      const walked = await walk(dir, maxFiles, warnings);
      skipped += walked.skipped;
      for (const p of walked.paths) paths.add(p);
      if (paths.size >= maxFiles) {
        warnings.push(`file cap reached (${maxFiles}); remaining files were skipped`);
        break;
      }
    }
    for (const extra of extraFiles) paths.add(extra);
  }

  const sorted = [...paths].sort();
  const files: FileEntry[] = [];
  const batchSize = 32;
  for (let i = 0; i < sorted.length; i += batchSize) {
    const batch = sorted.slice(i, i + batchSize);
    const entries = await Promise.all(
      batch.map((abs) => {
        const limit = basename(abs) === ".claude.json" ? MAX_CONFIG_BYTES : MAX_FILE_BYTES;
        return readEntry(abs, displayPath(base, abs), limit, warnings);
      }),
    );
    for (const entry of entries) if (entry) files.push(entry);
  }

  const mcpServers: McpServerEntry[] = [];
  const hooks: HookEntry[] = [];
  const skills = new Set<string>();
  for (const file of files) {
    parseConfig(file, mcpServers, hooks, warnings);
    if (basename(file.path) === "SKILL.md") {
      const dir = dirname(file.path);
      skills.add(displayPath(base, dir));
    }
  }

  const inventory: Inventory = {
    base,
    targetLabel,
    files,
    mcpServers: dedupeEntries(mcpServers, (e) => e.name),
    hooks: dedupeEntries(hooks, (e) => `${e.event}:${e.matcher ?? ""}:${e.command}`),
    skills: [...skills].sort(),
    warnings: warnings.slice(0, MAX_WARNINGS),
    skipped,
    durationMs: Date.now() - started,
  };
  return inventory;
}

export function resolvePath(cwd: string, p: string): string {
  return isAbsolute(p) ? p : resolve(cwd, p);
}
