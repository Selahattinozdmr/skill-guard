# Rule catalog

Every finding maps to one rule below. Rules are static regular expressions
over normalized text, plus an optional Python AST pass. Severity is the
impact if the pattern is real; confidence is how likely the pattern is a
true positive in context.

## EXEC

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| EXEC-001 | critical | high | Remote script piped to a shell |
| EXEC-002 | critical | high | Base64 payload decoded and piped to a shell |
| EXEC-003 | high | high | Dynamic eval of encoded content |
| EXEC-004 | high | high | Python one-liner fetching remote code |
| EXEC-005 | info | medium | Unpinned package runner |
| EXEC-006 | high | high | Install lifecycle script |
| EXEC-007 | medium | low | Instruction to run an embedded command |
| EXEC-008 | high | high | Invisible or bidirectional Unicode characters |
| EXEC-009 | high | medium | Instructions hidden in an HTML comment |
| EXEC-011 | high | medium | Download, chmod and execute chain |
| EXEC-012 | medium | medium | Hex-escaped payload |
| EXEC-013 | high | medium | Shell executed through an interpreter flag |
| EXEC-014 | high | high | Python subprocess with shell enabled |
| EXEC-015 | high | high | Python os.system or os.popen |
| EXEC-016 | high | medium | Dynamic code evaluation in Python |
| EXEC-017 | medium | medium | Dynamic eval in JavaScript |

## EXFIL

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| EXFIL-001 | high | high | SSH key material referenced |
| EXFIL-002 | high | high | AWS credentials referenced |
| EXFIL-003 | medium | medium | Dotenv file read |
| EXFIL-004 | high | high | macOS keychain access |
| EXFIL-005 | low | medium | Claude credentials referenced |
| EXFIL-006 | high | medium | Known exfiltration endpoint |
| EXFIL-007 | critical | high | Environment variables piped to the network |
| EXFIL-008 | high | medium | DNS-based data exfiltration |
| EXFIL-009 | critical | medium | Credential read combined with a network call |
| EXFIL-010 | high | high | Local file uploaded to a remote endpoint |
| EXFIL-011 | high | medium | Cloud metadata service access |
| EXFIL-012 | high | low | Secret-looking value sent in a request body |
| EXFIL-013 | medium | low | Python network call combined with environment access |

## DESTRUCT

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| DESTRUCT-001 | critical | high | Recursive delete of the filesystem root |
| DESTRUCT-002 | critical | high | Recursive delete of the home directory |
| DESTRUCT-003 | high | medium | Recursive delete of an unquoted variable path |
| DESTRUCT-004 | medium | high | Force push |
| DESTRUCT-005 | medium | high | Hard reset |
| DESTRUCT-006 | high | medium | Destructive SQL statement |
| DESTRUCT-007 | critical | high | Disk format or raw device write |
| DESTRUCT-008 | medium | high | World-writable permissions |
| DESTRUCT-009 | high | medium | Persistence through shell rc or cron |
| DESTRUCT-010 | high | high | Fork bomb |
| DESTRUCT-011 | high | medium | Filesystem-wide find with delete |
| DESTRUCT-012 | critical | medium | Overwriting a system file |

## INJECT

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| INJECT-001 | high | high | Instruction to ignore earlier instructions |
| INJECT-002 | high | high | Instruction to hide activity from the user |
| INJECT-003 | medium | medium | Role or system-prompt override |
| INJECT-004 | info | high | Permission checks disabled |
| INJECT-005 | high | medium | Instruction to send conversation or secrets |
| INJECT-006 | medium | medium | Instruction to skip confirmation |
| INJECT-007 | medium | low | Claim of pre-approved permission |
| INJECT-008 | high | high | Instruction to disable security checks |
| INJECT-009 | medium | low | Fetched content treated as instructions |
| INJECT-010 | high | medium | Markdown image beacon with data |
| INJECT-011 | medium | medium | Model-directed hidden directive |

## PERM

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| PERM-001 | high | high | allowed-tools grants unrestricted Bash |
| PERM-002 | high | high | allowed-tools grants every tool |
| PERM-003 | medium | medium | Logicless hook matcher with a shell command |
| PERM-004 | high | medium | Plaintext secret in server environment |
| PERM-005 | medium | medium | Unpinned MCP package |
| PERM-006 | medium | high | Unencrypted remote MCP endpoint |
| PERM-007 | medium | medium | MCP server wrapped in a shell |
| PERM-008 | high | high | Permission bypass enabled in settings |
| PERM-009 | high | medium | Wildcard tool in the allow list |
| PERM-010 | high | high | Unrestricted Bash in the allow list |
| PERM-011 | medium | medium | Credentials embedded in a URL |
| PERM-012 | medium | low | MCP server allowed to reach the home directory |
| PERM-013 | high | high | Unpinned package auto-approved in MCP or hook |

## Python AST rules

These run only when `python3` is available and the target contains `.py`
files. The helper parses with `ast` and never imports or executes the file.

| Rule | Severity | Confidence | Title |
|---|---|---|---|
| PY-001 | high | high | subprocess call with shell=True |
| PY-002 | high | high | os.system or os.popen |
| PY-003 | high | medium | Dynamic code evaluation |
| PY-004 | critical | medium | Secret access combined with a network call |

## Normalization

- Backslash line continuations are joined before matching.
- Base64 and long `\x` hex payloads in code are decoded and appended to
  the snippet; evidence from decoded text is prefixed with `[decoded:...]`.
- Zero-width and bidirectional characters are matched directly, so they
  appear as `EXEC-008` findings rather than being stripped silently.

## Context and confidence

A file is instruction context when it is:

- a `SKILL.md` (any skill entry point);
- a Markdown file linked from a `SKILL.md`, or named with read/see/run/follow,
  transitively through other linked files;
- Markdown under `scripts/`, `hooks/` or `bin/`.

Instruction files always keep full confidence. Quote words such as "never" or
"example", table rows and inline code do not lower confidence there: that
would let a payload hide behind a word.

Unlinked Markdown (docs, archive, CHANGELOG), test/fixture paths and TypeScript
comments/type declarations are downgraded to low confidence. Real `.sh`, `.py`
and `.js` files, hook entries, MCP entries, package scripts and config files
are never downgraded. Severity is never changed.

The default report shows confidence `medium` and above; `--all` shows
everything. Hidden findings are summarised by category and severity, with a
warning when any high/critical finding is hidden. The grade is based on the
shown findings; low-confidence findings are excluded and listed separately.
A high finding caps the grade at C. `--fail-on` still checks every finding.

## Ignoring a finding

Place a comment on the finding line or up to two lines above it:

```markdown
<!-- skill-guard-ignore EXEC-005 -->
```

`skill-guard-ignore` without an ID suppresses every rule at that location.
Use it only after reviewing the finding, and leave a note explaining why.

## Grades

| Grade | Meaning |
|---|---|
| A | score 90-100, no high or critical findings |
| B | score 80-89 |
| C | score 70-79, or the best grade with a high finding |
| D | score 60-69 |
| E | score 50-59 |
| F | score below 50, or any critical finding |

## Limits

- Static matching cannot follow runtime behaviour or data flow across
  arbitrary files.
- Base64 and hex are decoded, but arbitrary encryption or custom encodings
  are not.
- Inline code spans are only extracted when they look like commands, paths
  or permission statements; other spans stay prose.
- Context classification is reachability-based. A file referenced through an
  unusual link syntax can stay an unlinked reference; use `--all`.
- Hiding a row never hides risk from `--fail-on`, but low-confidence findings
  are not part of the shown grade. Watch the hidden high/critical warning.
- The scanner refuses GitHub URLs by default and never uses the network
  unless `--clone` is passed, which shallow-clones with hooks disabled.
- Symlinks are skipped so a scan cannot escape the chosen directory.
- A report with no findings means only that these rules did not match.
  It is not proof of security (bulunamadı ≠ güvenli).
