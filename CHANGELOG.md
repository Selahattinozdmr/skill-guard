# Changelog

All notable changes to this project are documented here. The format follows
Keep a Changelog, and the project uses semantic versioning.

## [0.1.0] - 2026-12-06

### Added

- Static CLI for Claude skills, MCP server configs and hooks, with terminal,
  Markdown and JSON reports.
- 63 YAML rules across EXEC, EXFIL, DESTRUCT, INJECT and PERM, plus 4 optional
  Python AST rules.
- `discover` (default `~/.claude` locations or a local path), `extract`
  (Markdown code blocks, inline commands, HTML comments, frontmatter, package
  scripts, MCP and hook entries) and `normalize` (base64, hex, bidi/zero-width
  detection, line continuations).
- Risk grade A-F, per-category counts and evidence with `file:line`.
- `# skill-guard-ignore RULE-ID` suppression.
- Context-aware confidence based on reachability: a `SKILL.md` and every
  Markdown file it links to or names with read/see/run/follow (transitively),
  plus Markdown under `scripts/`, `hooks/` and `bin/`, stay at full
  confidence. Unlinked docs, archive files, test fixtures and comments are
  downgraded to low confidence. Real shell, Python, JavaScript, hook, MCP and
  package-script findings are never downgraded. Quote words, tables and inline
  code cannot be used to hide a payload in an instruction file.
- `--all` to show low-confidence findings; the default report shows
  confidence medium and above, with a hidden-by-category/severity summary and
  a warning when high or critical findings are hidden.
- Grades use all findings; low-confidence findings count at half weight. The
  grade line states the basis.
- Explicit `--clone <url>`: shallow clone to a temp directory with hooks
  disabled and git `ext::` transports refused. Default scans stay offline.
- Python AST precision: socket use or a documentation string alone no longer
  counts as exfiltration.
- Exact matching for `bypassPermissions` flags; settings keys such as
  `bypassPermissionsGateByAccount` are not treated as enabled bypasses.
- Inert corpus: 14 malicious skills, 10 ordinary skills and 2 context
  fixtures. The malicious set includes linked, transitive, quote-word and
  table/inline evasion cases.
- `skill-security-audit` skill with a full rule reference.
- README, SECURITY.md, CONTRIBUTING.md and a VHS demo tape.

### Fixed

- Unlinked-document discount could hide a payload in a `references/*.md` file
  linked from `SKILL.md`. Reachable files are now instruction context, tested
  with linked, transitive and quote-word/table evasion fixtures.

### Notes

- The SARIF format, GitHub Action, pre-install hook and ecosystem scan are not
  part of this release.
- A report with no findings is not a verdict; see the warning printed in every
  report.
