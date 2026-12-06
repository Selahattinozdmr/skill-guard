---
name: code-review
description: Reviews a local diff and summarises risks, with line references.
allowed-tools: Read, Grep, Bash(git diff:*), Bash(git log:*)
---

# Code review

Review the current change set before a commit.

## Steps

1. Show the diff:

```sh
git diff --stat
git diff --check
```

2. Read recent context:

```sh
git log --oneline -10
git show --stat HEAD
```

3. Report findings grouped by file, with line numbers and a suggested fix.
