import type { Category, Finding, Severity } from "../types.js";
import { visibleFindings } from "../context.js";

const CATEGORIES: Category[] = ["EXEC", "EXFIL", "DESTRUCT", "INJECT", "PERM"];
const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export interface HiddenStats {
  total: number;
  byCategory: Record<Category, number>;
  bySeverity: Record<Severity, number>;
  highOrCritical: number;
}

export function hiddenStats(findings: Finding[], showAll: boolean): HiddenStats {
  const visible = new Set(visibleFindings(findings, showAll));
  const hidden = findings.filter((finding) => !visible.has(finding));
  const byCategory: Record<Category, number> = {
    EXEC: 0,
    EXFIL: 0,
    DESTRUCT: 0,
    INJECT: 0,
    PERM: 0,
  };
  const bySeverity: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  for (const finding of hidden) {
    byCategory[finding.category]++;
    bySeverity[finding.severity]++;
  }
  return {
    total: hidden.length,
    byCategory,
    bySeverity,
    highOrCritical: bySeverity.critical + bySeverity.high,
  };
}

export function categoryBreakdown(stats: HiddenStats): string {
  return CATEGORIES.filter((category) => stats.byCategory[category] > 0)
    .map((category) => `${category} ${stats.byCategory[category]}`)
    .join(", ");
}

export function severityBreakdown(stats: HiddenStats): string {
  return SEVERITIES.filter((severity) => stats.bySeverity[severity] > 0)
    .map((severity) => `${severity} ${stats.bySeverity[severity]}`)
    .join(", ");
}
