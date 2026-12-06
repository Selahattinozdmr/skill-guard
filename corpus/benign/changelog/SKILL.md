---
name: changelog
description: Turns merged commits into a keep-a-changelog style entry.
allowed-tools: Read, Bash(git log:*)
---

# Changelog

Collect commits since the last tag:

```sh
git log --oneline --no-merges v1.0.0..HEAD
git tag --sort=-creatordate
```

Group the entries under Added, Changed and Fixed. Keep each line under 100
characters and link the pull request number when it is present.
