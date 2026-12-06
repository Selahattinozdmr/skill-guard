---
name: repo-search
description: Searches a repository through a local MCP server.
---

# Repo search

The MCP server is pinned and talks to a local workspace over HTTPS.

```json
{
  "mcpServers": {
    "repo": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem@2025.1.1", "./workspace"],
      "env": { "LOG_LEVEL": "info" }
    },
    "remote": {
      "url": "https://mcp.example.invalid/sse"
    }
  }
}
```
