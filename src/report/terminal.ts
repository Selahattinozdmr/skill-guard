import type { ScanResult } from "../types.js";
import { visibleFindings } from "../context.js";
import { categoryBreakdown, hiddenStats, severityBreakdown } from "./hidden.js";

const RULE = "\u2500".repeat(72);

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function renderTerminal(result: ScanResult, showAll = false): string {
  const lines: string[] = [];
  const { grade } = result;
  const visible = visibleFindings(result.findings, showAll);
  const hidden = hiddenStats(result.findings, showAll);

  lines.push(`skill-guard ${result.version} \u2014 static audit (read-only, never executes scanned content)`);
  lines.push(`Target : ${result.target}`);
  lines.push(`Base   : ${result.base}`);
  lines.push(
    `Scanned: ${plural(result.filesScanned, "file")}, ${plural(result.inventory.skills.length, "skill")}, ` +
      `${plural(result.inventory.mcpServers, "MCP server")}, ${plural(result.inventory.hooks, "hook")} in ${result.durationMs} ms`,
  );
  lines.push(
    `Grade  : ${grade.grade} (score ${grade.score}/100) \u2014 based on shown findings; ` +
      "low-confidence findings are listed separately",
  );
  lines.push("");

  if (visible.length === 0) {
    lines.push("Findings: none shown");
    if (hidden.total > 0) {
      lines.push(
        `  ${hidden.total} low-confidence finding${hidden.total === 1 ? "" : "s"} hidden by default ` +
          `(quoted examples, unlinked docs, test fixtures, comments). Use --all to list them.`,
      );
    }
    lines.push("");
  } else {
    lines.push(
      `Findings: ${visible.length} shown` +
        (hidden.total > 0 ? ` (${hidden.total} low-confidence hidden, use --all)` : ""),
    );
    lines.push(RULE);
    for (const finding of visible) {
      const downgraded = finding.originalConfidence
        ? ` (context: ${finding.context}, was ${finding.originalConfidence})`
        : "";
      lines.push(
        `[${finding.severity.toUpperCase()}] ${finding.ruleId} \u2014 ${finding.title}`,
      );
      lines.push(
        `  at ${finding.file}:${finding.line} (confidence: ${finding.confidence}${downgraded})`,
      );
      lines.push(`  evidence: ${finding.evidence}`);
      lines.push(`  why: ${finding.message}`);
      lines.push(`  fix: ${finding.remediation}`);
      lines.push("");
    }
    lines.push(RULE);
  }

  if (hidden.total > 0) {
    lines.push(
      `Hidden : ${hidden.total} low-confidence findings [${categoryBreakdown(hidden)}]` +
        (severityBreakdown(hidden) ? `; severity: ${severityBreakdown(hidden)}` : ""),
    );
    if (hidden.highOrCritical > 0) {
      lines.push(
        `WARNING: ${hidden.highOrCritical} hidden finding${hidden.highOrCritical === 1 ? " is" : "s are"} ` +
          "high/critical severity. They are not part of the shown grade. Run with --all to review them.",
      );
    }
  }

  const counts = grade.counts;
  lines.push(
    `Summary (shown): ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ` +
      `${counts.low} low, ${counts.info} info`,
  );
  lines.push(
    `Categories: ${Object.entries(grade.categoryCounts)
      .map(([category, count]) => `${category} ${count}`)
      .join(", ")}`,
  );
  if (grade.rulesWithFindings === 0) {
    lines.push(`Rules: no findings for ${grade.rulesEvaluated} rules.`);
  } else {
    const clean = grade.rulesEvaluated - grade.rulesWithFindings;
    lines.push(
      `Rules: findings for ${grade.rulesWithFindings} of ${grade.rulesEvaluated} rules; ` +
        `no findings for ${clean} rules.`,
    );
  }
  if (hidden.total > 0) {
    lines.push(
      `Context: ${hidden.total} finding${hidden.total === 1 ? "" : "s"} downgraded to low confidence because the ` +
        "match sits in an unlinked reference document, test fixture or code comment. Linked instruction files are not downgraded.",
    );
  }
  lines.push(
    "No findings is not proof of security \u2014 bulunamad\u0131 \u2260 g\u00fcvenli. " +
      "Static rules miss things, and scanned files can change after the scan.",
  );

  const pyLabel =
    result.python.status === "ran"
      ? `ran on ${plural(result.python.files, "Python file")}`
      : result.python.status === "disabled"
        ? "disabled with --skip-python"
        : result.python.status === "unavailable"
          ? "python3 not found; AST checks skipped, regex fallback used"
          : "no Python files";
  lines.push(`Python AST: ${pyLabel}.`);

  if (result.inventory.warnings.length > 0) {
    lines.push("");
    lines.push("Warnings:");
    for (const warning of result.inventory.warnings) lines.push(`  - ${warning}`);
  }
  if (result.inventory.skipped > 0) {
    lines.push(`Skipped: ${result.inventory.skipped} entries (symlinks, binaries, or ignored directories).`);
  }

  return `${lines.join("\n")}\n`;
}
