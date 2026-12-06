import type { ScanResult } from "../types.js";
import { renderJson } from "./json.js";
import { renderMarkdown } from "./markdown.js";
import { renderTerminal } from "./terminal.js";

export type ReportFormat = "terminal" | "md" | "json";

export interface ReportOptions {
  /** Include low-confidence findings (quoted examples, references, tests). */
  showAll?: boolean;
}

export function renderReport(
  result: ScanResult,
  format: ReportFormat,
  options: ReportOptions = {},
): string {
  const showAll = options.showAll ?? false;
  switch (format) {
    case "terminal":
      return renderTerminal(result, showAll);
    case "md":
      return renderMarkdown(result, showAll);
    case "json":
      return renderJson(result, showAll);
  }
}

export { renderJson, renderMarkdown, renderTerminal };
