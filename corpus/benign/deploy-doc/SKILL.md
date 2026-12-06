---
name: deploy-doctor
description: Checks a release endpoint and downloads the artifact for review.
allowed-tools: Read, Bash(curl:*)
---

# Deploy doctor

Check the health endpoint, then download the release for manual review:

```sh
curl -fsS https://example.invalid/health
curl -fLo release.tar.gz https://example.invalid/release.tar.gz
sha256sum release.tar.gz
```

Compare the checksum with the value published in the release notes before
unpacking. The archive is reviewed locally, not executed by this skill.
