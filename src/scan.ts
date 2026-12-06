import type { ScanOptions, ScanResult } from "./types.js";
import { discover, DiscoverError } from "./discover.js";
import { extractInventory } from "./extract.js";
import { runRules, filterFindings } from "./engine.js";
import { loadRules, defaultRulesDir, packageRoot, RuleError } from "./rules.js";
import { scanPython, PY_RULES } from "./py.js";
import { gradeFindings, sortFindings } from "./score.js";
import { applyContext } from "./context.js";

export const VERSION = "0.1.0";

export { DiscoverError, RuleError };
export type { ScanOptions, ScanResult } from "./types.js";
export { loadRules } from "./rules.js";
export { scanPython, PY_RULES } from "./py.js";
export { gradeFindings } from "./score.js";
export { renderReport } from "./report/index.js";
export type { ReportFormat } from "./report/index.js";

function dedupeFindings(findings: ScanResult["findings"]): ScanResult["findings"] {
  const seen = new Set<string>();
  const out: ScanResult["findings"] = [];
  for (const finding of findings) {
    const key = `${finding.ruleId}|${finding.file}|${finding.line}|${finding.evidence}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(finding);
  }
  return out;
}

export async function scan(options: ScanOptions = {}): Promise<ScanResult> {
  const started = Date.now();
  const inventory = await discover(options);
  options.onProgress?.(
    `discovered ${inventory.files.length} files, ${inventory.skills.length} skills, ` +
      `${inventory.mcpServers.length} MCP servers, ${inventory.hooks.length} hooks`,
  );

  const units = extractInventory(inventory);
  options.onProgress?.(`extracted ${units.length} snippets`);

  const rules = loadRules(options.rulesDir ?? defaultRulesDir());
  const regexFindings = runRules(rules, units, inventory.files);

  const py = await scanPython(inventory.files, { disabled: options.skipPython });
  const pyFindings = py.findings.length > 0 ? filterFindings(py.findings, inventory.files) : [];

  const combined = [...regexFindings, ...pyFindings];
  const findings = sortFindings(dedupeFindings(applyContext(combined, inventory.files)));
  const rulesEvaluated = rules.length + (py.status === "ran" ? PY_RULES.length : 0);

  const warnings = [...inventory.warnings, ...py.warnings].slice(0, 20);

  return {
    tool: "skill-guard",
    version: VERSION,
    generatedAt: new Date().toISOString(),
    target: inventory.targetLabel,
    base: inventory.base,
    durationMs: Date.now() - started,
    filesScanned: inventory.files.length,
    findings,
    grade: gradeFindings(findings, rulesEvaluated),
    inventory: {
      skills: inventory.skills,
      mcpServers: inventory.mcpServers.length,
      hooks: inventory.hooks.length,
      warnings,
      skipped: inventory.skipped,
    },
    python: { status: py.status, files: py.files },
    formatVersion: 1,
  };
}

export { packageRoot };
