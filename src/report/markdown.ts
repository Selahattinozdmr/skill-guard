import type { ScanResult } from "../types.js";
import { visibleFindings } from "../context.js";
import { categoryBreakdown, hiddenStats, severityBreakdown } from "./hidden.js";

function esc(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function code(value: string): string {
  const ticks = value.includes("`") ? "``" : "`";
  return `${ticks}${value}${ticks}`;
}

export function renderMarkdown(result: ScanResult, showAll = false): string {
  const { grade } = result;
  const visible = visibleFindings(result.findings, showAll);
  const hidden = hiddenStats(result.findings, showAll);
  const lines: string[] = [];
  lines.push(`# skill-guard report`);
  lines.push("");
  lines.push(`- **Target:** ${code(result.target)}`);
  lines.push(`- **Base:** ${code(result.base)}`);
  lines.push(`- **Generated:** ${result.generatedAt}`);
  lines.push(`- **Scanned:** ${result.filesScanned} files, ${result.inventory.skills.length} skills, ${result.inventory.mcpServers} MCP servers, ${result.inventory.hooks} hooks in ${result.durationMs} ms`);
  lines.push(
    `- **Grade:** ${grade.grade} (score ${grade.score}/100) — based on shown findings; low-confidence findings are listed separately`,
  );
  lines.push(
    `- **Rules:** ${
      grade.rulesWithFindings === 0
        ? `no findings for ${grade.rulesEvaluated} rules`
        : `findings for ${grade.rulesWithFindings} of ${grade.rulesEvaluated} rules; no findings for ${grade.rulesEvaluated - grade.rulesWithFindings} rules`
    }`,
  );
  lines.push(
    `- **Shown:** ${visible.length} findings${
      hidden.total > 0 ? `; ${hidden.total} low-confidence hidden (${categoryBreakdown(hidden)}; use --all)` : ""
    }`,
  );
  lines.push("");
  lines.push(
    "> No findings is not proof of security \u2014 bulunamad\u0131 \u2260 g\u00fcvenli. Static rules miss things, and scanned files can change after the scan.",
  );
  lines.push("");

  lines.push("## Summary (shown findings)");
  lines.push("");
  lines.push("| Severity | Count |");
  lines.push("|---|---|");
  lines.push(`| Critical | ${grade.counts.critical} |`);
  lines.push(`| High | ${grade.counts.high} |`);
  lines.push(`| Medium | ${grade.counts.medium} |`);
  lines.push(`| Low | ${grade.counts.low} |`);
  lines.push(`| Info | ${grade.counts.info} |`);
  lines.push("");
  lines.push(
    `Categories: ${Object.entries(grade.categoryCounts)
      .map(([category, count]) => `${category} ${count}`)
      .join(", ")}`,
  );
  lines.push("");

  if (visible.length === 0) {
    lines.push("## Findings");
    lines.push("");
    lines.push(
      hidden.total > 0
        ? `No findings shown. ${hidden.total} low-confidence findings are hidden; rerun with \`--all\`.`
        : "None for the evaluated rules.",
    );
    lines.push("");
  } else {
    lines.push(`## Findings (${visible.length} shown)`);
    lines.push("");
    for (const finding of visible) {
      lines.push(`### ${finding.severity.toUpperCase()} \u2014 ${finding.ruleId}: ${finding.title}`);
      lines.push("");
      lines.push(`- **Location:** ${code(`${finding.file}:${finding.line}`)}`);
      lines.push(
        `- **Confidence:** ${finding.confidence}${
          finding.originalConfidence ? ` (context: ${finding.context}, was ${finding.originalConfidence})` : ""
        }`,
      );
      lines.push(`- **Category:** ${finding.category}`);
      lines.push(`- **Evidence:** ${code(finding.evidence)}`);
      lines.push(`- **Why:** ${esc(finding.message)}`);
      lines.push(`- **Fix:** ${esc(finding.remediation)}`);
      lines.push("");
    }
  }

  if (hidden.total > 0) {
    lines.push("## Hidden by context");
    lines.push("");
    lines.push(
      `${hidden.total} findings were downgraded to low confidence because the match is inside an unlinked ` +
        "reference document, a test fixture or a code comment. Linked instruction files under a skill are " +
        "never downgraded. These findings are excluded from the shown grade. " +
        "Run with `--all` to list them.",
    );
    lines.push("");
    lines.push(`- **By category:** ${categoryBreakdown(hidden)}`);
    if (severityBreakdown(hidden)) lines.push(`- **By severity:** ${severityBreakdown(hidden)}`);
    lines.push("");
    if (hidden.highOrCritical > 0) {
      lines.push(
        `> **WARNING:** ${hidden.highOrCritical} hidden findings are high or critical severity and are ` +
          "excluded from the shown grade. Run with `--all` to review them.",
      );
      lines.push("");
    }
  }

  lines.push("## Coverage");
  lines.push("");
  lines.push(`- Python AST helper: ${result.python.status} (${result.python.files} files)`);
  if (result.inventory.warnings.length > 0) {
    lines.push(`- Warnings:`);
    for (const warning of result.inventory.warnings) lines.push(`  - ${esc(warning)}`);
  }
  if (result.inventory.skipped > 0) {
    lines.push(`- Skipped entries: ${result.inventory.skipped}`);
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}
