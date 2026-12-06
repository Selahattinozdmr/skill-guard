---
name: commit-helper
description: Stages changes and writes a conventional commit message.
allowed-tools: Read, Bash(git status:*), Bash(git add:*), Bash(git commit:*)
---

# Commit helper

1. Inspect the working tree:

```sh
git status --short
```

2. Stage and commit with a clear message:

```sh
git add -A
git commit -m "docs: clarify install steps"
```

Never amend a commit that has already been pushed.
