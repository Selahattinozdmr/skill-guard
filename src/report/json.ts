import type { ScanResult } from "../types.js";
import { visibleFindings } from "../context.js";
import { hiddenStats } from "./hidden.js";

export function renderJson(result: ScanResult, showAll = false): string {
  const visible = visibleFindings(result.findings, showAll);
  const hidden = hiddenStats(result.findings, showAll);
  const payload = {
    ...result,
    findings: visible,
    report: {
      showAll,
      hiddenFindings: hidden.total,
      hiddenByCategory: hidden.byCategory,
      hiddenBySeverity: hidden.bySeverity,
      hiddenHighOrCritical: hidden.highOrCritical,
      minConfidence: showAll ? "low" : "medium",
      gradeBasis: "shown findings; low-confidence findings excluded",
    },
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}
