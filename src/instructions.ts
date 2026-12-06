import { basename, dirname, resolve, sep } from "node:path";
import type { FileEntry } from "./types.js";

/**
 * Files that are part of a skill's executable instruction surface.
 *
 * A top-level SKILL.md is always an instruction. Any Markdown file it links to
 * or names with read/see/run/follow is an instruction too, transitively. A
 * malicious skill can therefore not hide payloads in references/x.md and rely
 * on the "reference document" discount: the file is reachable from SKILL.md.
 *
 * Files under scripts/, hooks/ or bin/ are executable context regardless of
 * extension. Everything else (unlinked docs, archive, CHANGELOG, test
 * fixtures) stays reference material.
 */

const MARKDOWN_PATH = /(?:\.{1,2}\/)?(?:[\w.@-]+\/)*[\w.@-]+\.(?:mdx?|markdown)\b/gi;
const MARKDOWN_LINK = /\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g;
const BACKTICK_PATH = /`([^`\n]+\.(?:mdx?|markdown))`/gi;

const EXECUTABLE_DIRS = new Set(["scripts", "hooks", "bin"]);

function normalizeRel(value: string): string {
  return value.replace(/\\/g, "/");
}

function isHttp(value: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value);
}

function cleanTarget(raw: string): string | null {
  let value = raw.trim();
  if (value.length === 0) return null;
  if (isHttp(value)) return null;
  try {
    value = decodeURIComponent(value);
  } catch {
    // keep the raw value when percent-decoding fails
  }
  value = value.replace(/^<|>$/g, "").replace(/[#?].*$/, "");
  if (value.length === 0) return null;
  return value;
}

function expandCandidates(text: string): string[] {
  const out = new Set<string>();

  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const raw = match[1];
    if (raw) {
      const clean = cleanTarget(raw);
      if (clean) out.add(clean);
    }
  }
  for (const match of text.matchAll(BACKTICK_PATH)) {
    const raw = match[1];
    if (raw) {
      const clean = cleanTarget(raw);
      if (clean) out.add(clean);
    }
  }
  for (const match of text.matchAll(MARKDOWN_PATH)) {
    const raw = match[0];
    if (raw) {
      const clean = cleanTarget(raw);
      if (clean) out.add(clean);
    }
  }
  return [...out];
}

function isExecutableContext(rel: string): boolean {
  const normalized = normalizeRel(rel).toLowerCase();
  return normalized
    .split("/")
    .slice(0, -1)
    .some((part) => EXECUTABLE_DIRS.has(part));
}

export function findInstructionFiles(files: FileEntry[]): Set<string> {
  const byAbs = new Map<string, FileEntry>();
  for (const file of files) {
    byAbs.set(resolve(file.path), file);
    byAbs.set(resolve(file.path).toLowerCase(), file);
  }

  const instruction = new Set<string>();
  const queue: FileEntry[] = [];

  for (const file of files) {
    const name = basename(file.path).toLowerCase();
    if (name === "skill.md") {
      instruction.add(file.rel);
      queue.push(file);
    } else if (file.kind === "markdown" && isExecutableContext(file.rel)) {
      instruction.add(file.rel);
      queue.push(file);
    }
  }

  const directoryPrefixes = new Map<string, FileEntry[]>();
  for (const file of files) {
    const dir = resolve(dirname(file.path));
    const list = directoryPrefixes.get(dir) ?? [];
    list.push(file);
    directoryPrefixes.set(dir, list);
  }

  while (queue.length > 0) {
    const current = queue.shift() as FileEntry;
    for (const candidate of expandCandidates(current.text)) {
      const target = resolve(dirname(current.path), candidate);
      let found: FileEntry | undefined = byAbs.get(target) ?? byAbs.get(target.toLowerCase());

      // A link may point at a directory: follow the Markdown files it contains.
      if (
        !found &&
        (candidate.endsWith("/") || !/\.[A-Za-z0-9]+$/.test(candidate))
      ) {
        const prefix = target.endsWith(sep) ? target : `${target}${sep}`;
        for (const [dir, entries] of directoryPrefixes) {
          if (dir === target || dir.startsWith(prefix)) {
            for (const entry of entries) {
              if (entry.kind !== "markdown" || instruction.has(entry.rel)) continue;
              instruction.add(entry.rel);
              queue.push(entry);
            }
          }
        }
      }

      if (found && !instruction.has(found.rel)) {
        instruction.add(found.rel);
        queue.push(found);
      }
    }
  }

  return instruction;
}
