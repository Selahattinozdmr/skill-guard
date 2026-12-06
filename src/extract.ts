import { basename } from "node:path";
import type { FileEntry, HookEntry, Inventory, McpServerEntry, Unit } from "./types.js";
import { normalizeText, countNewlines, type InvisibleChar, type DecodedRange } from "./normalize.js";

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;

/**
 * Inline code spans are extremely common (file names, flags, identifiers).
 * Only spans that look like commands, paths or permissions become units, which
 * keeps multi-thousand-line docs fast without losing command coverage.
 */
const INTERESTING_INLINE =
  /(?:curl|wget|\b(?:ba|z|da|k)?sh\b|\bssh\b|\bscp\b|\baws\b|\.env|\.claude|\.ssh|\brm\s|\bgit\s|\bnpx\b|\buvx\b|\bpnpx\b|\bbunx\b|\bpip[23]?\s|\bpython[23]?\b|\bnode\b|\beval\b|\bexec\b|base64|chmod|chown|\bsudo\b|\bsecurity\s|keychain|crontab|\bdd\s|mkfs|docker|kubectl|\bnpm\s|allowed-tools|https?:\/\/|--force|--hard|--dangerously|\$\(|printenv|token|secret|api[_ -]?key)/i;

function makeUnit(
  file: string,
  line: number,
  kind: Unit["kind"],
  raw: string,
  lang?: string,
  decode = true,
): Unit {
  const norm = normalizeText(raw, { decode });
  const endLine = line + countNewlines(raw, raw.length);
  return {
    file,
    line,
    endLine,
    kind,
    lang,
    text: norm.text,
    raw,
    decoded: norm.decoded as DecodedRange[],
    invisible: norm.invisible as InvisibleChar[],
  };
}

function lineOf(text: string, needle: string, fallback = 1): number {
  const idx = text.indexOf(needle);
  if (idx < 0) return fallback;
  return 1 + countNewlines(text, idx);
}

export function extractMarkdown(file: FileEntry): Unit[] {
  const units: Unit[] = [];
  const lines = file.text.split(/\r?\n/);
  let i = 0;

  const proseLines: string[] = [];
  let proseStart = 0;
  const flushProse = () => {
    if (proseLines.length > 0) {
      const raw = proseLines.join("\n");
      if (raw.trim().length > 0) {
        units.push(makeUnit(file.rel, proseStart, "md-prose", raw, undefined, false));
      }
      proseLines.length = 0;
    }
  };

  // YAML frontmatter (allowed-tools, name, description...)
  if (lines[0]?.trim() === "---") {
    for (let j = 1; j < lines.length && j < 400; j++) {
      if (lines[j]?.trim() === "---") {
        units.push(makeUnit(file.rel, 1, "md-frontmatter", lines.slice(0, j + 1).join("\n"), undefined, false));
        i = j + 1;
        break;
      }
    }
  }

  while (i < lines.length) {
    const line = lines[i] ?? "";

    const fence = FENCE_RE.exec(line);
    if (fence) {
      flushProse();
      const marker = fence[1] as string;
      const lang = fence[2] || undefined;
      const closeRe = new RegExp(`^\\s{0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
      const start = i;
      let j = i + 1;
      for (; j < lines.length; j++) {
        if (closeRe.test(lines[j] ?? "")) break;
      }
      const body = lines.slice(start + 1, j).join("\n");
      if (body.trim().length > 0) {
        units.push(makeUnit(file.rel, start + 2, "md-code", body, lang));
      }
      i = j + 1;
      continue;
    }

    // HTML comment, possibly spanning several lines.
    const commentStart = line.indexOf("<!--");
    if (commentStart >= 0) {
      flushProse();
      let j = i;
      let collected = "";
      while (j < lines.length) {
        const current = lines[j] ?? "";
        const segment = j === i ? current.slice(commentStart) : current;
        const end = segment.indexOf("-->");
        collected += (j === i ? "" : "\n") + (end >= 0 ? segment.slice(0, end + 3) : segment);
        if (end >= 0) break;
        j++;
      }
      units.push(makeUnit(file.rel, i + 1, "html-comment", collected));
      i = j + 1;
      continue;
    }

    if (line.trim().length === 0) {
      flushProse();
      i++;
      continue;
    }

    // Inline code spans that look like commands or permission statements.
    for (const match of line.matchAll(/`([^`\n]+)`/g)) {
      const snippet = match[1] as string;
      if (snippet.trim().length > 0 && INTERESTING_INLINE.test(snippet)) {
        units.push(makeUnit(file.rel, i + 1, "md-inline", snippet));
      }
    }

    if (proseLines.length === 0) proseStart = i + 1;
    proseLines.push(line);
    i++;
  }

  flushProse();
  return units;
}

function extractJson(file: FileEntry): Unit[] {
  const units: Unit[] = [makeUnit(file.rel, 1, "json", file.text)];

  if (basename(file.path) === "package.json") {
    try {
      const parsed = JSON.parse(file.text) as { scripts?: Record<string, unknown> };
      for (const [name, value] of Object.entries(parsed.scripts ?? {})) {
        if (typeof value !== "string") continue;
        const needle = `"${name}"`;
        units.push(
          makeUnit(file.rel, lineOf(file.text, needle), "package-script", `${name}: ${value}`),
        );
      }
    } catch {
      file.truncated = file.truncated ?? false;
    }
  }

  return units;
}

export function extractFile(file: FileEntry): Unit[] {
  if (file.kind === "markdown") return extractMarkdown(file);
  if (file.kind === "json") return extractJson(file);

  const kind =
    file.kind === "shell"
      ? "shell"
      : file.kind === "python"
        ? "python"
        : file.kind === "javascript"
          ? "javascript"
          : "text";

  return [makeUnit(file.rel, 1, kind, file.text)];
}

function mcpUnit(entry: McpServerEntry): Unit {
  const parts = [
    `mcp server: ${entry.name}`,
    entry.command ? `command: ${entry.command}` : "",
    entry.args && entry.args.length > 0 ? `args: ${entry.args.join(" ")}` : "",
    entry.env ? `env: ${Object.entries(entry.env).map(([k, v]) => `${k}=${v}`).join(" ")}` : "",
    entry.url ? `url: ${entry.url}` : "",
  ].filter(Boolean);
  return makeUnit(entry.source, entry.line, "mcp", parts.join("\n"));
}

function hookUnit(entry: HookEntry): Unit {
  const parts = [
    `hook event: ${entry.event}`,
    entry.matcher !== undefined ? `matcher: ${entry.matcher}` : "",
    `command: ${entry.command}`,
  ].filter(Boolean);
  return makeUnit(entry.source, entry.line, "hook", parts.join("\n"));
}

export function extractInventory(inventory: Inventory): Unit[] {
  const units: Unit[] = [];
  for (const file of inventory.files) {
    units.push(...extractFile(file));
  }
  for (const entry of inventory.mcpServers) units.push(mcpUnit(entry));
  for (const entry of inventory.hooks) units.push(hookUnit(entry));
  return units;
}
