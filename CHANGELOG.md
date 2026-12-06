# Changelog

All notable changes to this project are documented here. The format follows
Keep a Changelog, and the project uses semantic versioning.

## [0.1.0] - 2026-12-06

### Added

- Static CLI for Claude skills, MCP server configs and hooks, with terminal,
  Markdown and JSON reports.
- 65 YAML rules across EXEC, EXFIL, DESTRUCT, INJECT and PERM, plus 4 optional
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
- Grades use the shown findings (confidence medium and above); low-confidence
  findings are excluded and listed separately. A high finding caps the grade
  at C. The grade line states the basis.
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
- False positives measured against two public benign repositories:
  `curl | sh` now requires a real URL, `--eval` is not treated as eval,
  hidden-comment matching ignores "ignored"/machine markers, `bash -c` needs a
  real URL or upload, SSH/AWS and metadata findings need a read/command,
  `.env.example` is ignored, stdin uploads and multipart API uploads no longer
  rate as file exfiltration, `-F`/local design-server posts are informational,
  quote/defense prose no longer trips INJECT rules, JSON feature-flag values
  are not prompt-injection input, `git reset --hard` and `--force` are medium,
  and unpinned package runners are informational unless they run with `-y` in
  an MCP/hook. Each change has a positive/negative regression fixture.
- `PERM-008` now covers hook/config bypass flags; `PERM-013` flags unpinned
  auto-approved MCP/hook packages.
- Python AST no longer treats `os.environ` plus a network call as
  exfiltration; a secret file path is required.

### Notes

- The SARIF format, GitHub Action, pre-install hook and ecosystem scan are not
  part of this release.
- A report with no findings is not a verdict; see the warning printed in every
  report.
