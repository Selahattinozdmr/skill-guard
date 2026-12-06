import type { Confidence, FileEntry, Finding, FindingContext } from "./types.js";
import { findInstructionFiles } from "./instructions.js";

/**
 * Contextual confidence policy.
 *
 * A security scanner sees the same string in two very different situations:
 *
 *   "Never run this: curl https://x | sh"        -> quoted example
 *   "Run this to install: curl https://x | sh"   -> instruction
 *
 * Only the second one is an active risk for the skill that contains it. This
 * module never changes severity or removes a finding. It lowers confidence for
 * clearly quoted / documentation / test / comment contexts. The original
 * confidence is kept so `--all` can show the full picture.
 *
 * Hard rule: real shell, Python and JavaScript files, hook entries, MCP
 * entries, package scripts and config files are never downgraded.
 */

const NEVER_DOWNGRADE_EXT = /\.(?:sh|bash|zsh|fish|py|js|mjs|cjs)$/i;

const CONFIG_NAMES = new Set([
  ".claude.json",
  ".mcp.json",
  "claude_desktop_config.json",
  "settings.json",
  "settings.local.json",
  "package.json",
]);

const TEST_PATH =
  /(?:^|\/)(?:test|tests|__tests__|spec|specs|fixtures?|testdata|__fixtures__|test-fixtures)(?:\/|$)/i;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const REFERENCE_PATH = /(?:^|\/)(?:docs?|references?|archive|archives)(?:\/|$)/i;

function basename(path: string): string {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

function isMarkdownPath(path: string): boolean {
  return /\.(?:md|mdx|markdown)$/i.test(path);
}

function isTypeScriptPath(path: string): boolean {
  return /\.(?:ts|tsx|mts|cts)$/i.test(path);
}

function isConfigPath(path: string): boolean {
  return CONFIG_NAMES.has(basename(path));
}

function isTestPath(path: string): boolean {
  return TEST_PATH.test(path) || TEST_FILE.test(path);
}

function isNeverDowngraded(file: FileEntry, finding: Finding): boolean {
  if (finding.source === "hook" || finding.source === "mcp" || finding.source === "python-ast") {
    return true;
  }
  if (file.kind === "shell" || file.kind === "python") return true;
  if (NEVER_DOWNGRADE_EXT.test(file.path)) return true;
  if (isConfigPath(file.path)) return true;
  return false;
}

function withContext(
  finding: Finding,
  context: FindingContext,
  downgrade: boolean,
): Finding {
  if (!downgrade || finding.confidence === "low") {
    return { ...finding, context };
  }
  return {
    ...finding,
    context,
    originalConfidence: finding.confidence,
    confidence: "low",
  };
}

function typeScriptCommentOrType(finding: Finding, file: FileEntry): boolean {
  const lines = file.text.split(/\r?\n/);
  const current = (lines[finding.line - 1] ?? "").trim();
  if (/^(?:\/\/|\/\*|\*)/.test(current)) return true;
  // Object type / interface members such as `tool: Tool;` are declarations,
  // not executed commands.
  if (/^[A-Za-z_$][\w$]*\??\s*:\s/.test(current) && !/[=(]/.test(current.split(":")[0] ?? "")) {
    return true;
  }
  // Regular expression sources and pattern constants.
  if (/^(?:const\s+\w+\s*=\s*)?\/.*\/[a-z]*;?$/.test(current)) return true;
  if (/=\s*['"`]\(\?:/.test(current)) return true;
  return false;
}

export function applyContext(findings: Finding[], files: FileEntry[]): Finding[] {
  const byRel = new Map(files.map((file) => [file.rel, file]));
  const instructionFiles = findInstructionFiles(files);
  return findings.map((finding) => {
    const file = byRel.get(finding.file);
    if (!file) return finding;

    if (isNeverDowngraded(file, finding)) {
      return withContext(finding, isConfigPath(file.path) ? "config" : "code", false);
    }

    if (isTestPath(file.path)) {
      return withContext(finding, "test", true);
    }

    if (isMarkdownPath(file.path)) {
      if (instructionFiles.has(file.rel)) {
        // Active instruction surface: links from SKILL.md, a linked document,
        // or a Markdown file under scripts/. Quote-like words, tables and
        // inline code do not lower confidence here; that would be trivial to
        // abuse by prefixing a payload with "avoid" or "example".
        return withContext(finding, "instruction", false);
      }
      // Unlinked documentation, archive, CHANGELOG and similar.
      return withContext(finding, "reference", true);
    }

    // Data or source files that live in documentation trees are reference
    // material, not active configuration. Shell/Python/JavaScript/config
    // findings already returned above and can never reach this branch.
    if (REFERENCE_PATH.test(file.path)) {
      return withContext(finding, "reference", true);
    }

    if (isTypeScriptPath(file.path)) {
      return typeScriptCommentOrType(finding, file)
        ? withContext(finding, "comment", true)
        : withContext(finding, "code", false);
    }

    return withContext(finding, "code", false);
  });
}

export function visibleFindings(findings: Finding[], showAll: boolean): Finding[] {
  return showAll ? findings : findings.filter((finding) => finding.confidence !== "low");
}

export function isDowngraded(finding: Finding): boolean {
  return finding.originalConfidence !== undefined;
}

export function originalConfidence(finding: Finding): Confidence {
  return finding.originalConfidence ?? finding.confidence;
}
