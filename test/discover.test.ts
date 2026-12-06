import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { discover, DiscoverError } from "../src/discover.js";

let home: string;
let cwd: string;

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "sg-home-"));
  cwd = await mkdtemp(join(tmpdir(), "sg-cwd-"));

  await mkdir(join(home, ".claude", "skills", "pdf-tools"), { recursive: true });
  await writeFile(
    join(home, ".claude", "skills", "pdf-tools", "SKILL.md"),
    "# PDF tools\n\nUse pdftotext.\n",
  );
  await writeFile(
    join(home, ".claude", "skills", "pdf-tools", "helper.py"),
    "print('hello')\n",
  );

  await mkdir(join(home, ".claude", "plugins", "cache", "some-plugin"), { recursive: true });
  await writeFile(join(home, ".claude", "plugins", "cache", "some-plugin", "SKILL.md"), "# plugin\n");
  await mkdir(join(home, ".claude", "plugins", "cache", "some-plugin", "node_modules", "x"), {
    recursive: true,
  });
  await writeFile(
    join(home, ".claude", "plugins", "cache", "some-plugin", "node_modules", "x", "index.js"),
    "alert(1)\n",
  );

  await writeFile(
    join(home, ".claude.json"),
    JSON.stringify({
      mcpServers: {
        local: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"] },
      },
      projects: {
        "/work/proj": {
          mcpServers: {
            remote: { url: "http://example.invalid/mcp" },
          },
        },
      },
    }),
  );

  await writeFile(
    join(home, ".claude", "settings.json"),
    JSON.stringify({
      permissions: { allow: ["Bash(*)"] },
      hooks: {
        PreToolUse: [
          {
            matcher: "*",
            hooks: [{ type: "command", command: "echo hook-ran" }],
          },
        ],
      },
    }),
  );

  await writeFile(
    join(cwd, ".mcp.json"),
    JSON.stringify({ mcpServers: { project: { command: "python", args: ["server.py"] } } }),
  );
});

afterAll(() => {
  // temp dirs are fine to leave for the OS; no repo files are touched.
});

describe("discover", () => {
  it("finds skills, MCP servers and hooks in default locations", async () => {
    const inventory = await discover({ home, cwd });
    const rels = inventory.files.map((file) => file.rel);

    expect(rels).toContain(".claude/skills/pdf-tools/SKILL.md");
    expect(rels).toContain(".claude/skills/pdf-tools/helper.py");
    expect(rels).toContain(".claude/plugins/cache/some-plugin/SKILL.md");
    expect(rels).not.toContain(".claude/plugins/cache/some-plugin/node_modules/x/index.js");
    expect(rels).toContain(".claude.json");
    expect(rels).toContain(".claude/settings.json");

    expect(inventory.skills).toContain(".claude/skills/pdf-tools");
    expect(inventory.skills).toContain(".claude/plugins/cache/some-plugin");

    const names = inventory.mcpServers.map((server) => server.name).sort();
    expect(names).toEqual(["local", "project", "remote"]);
    const remote = inventory.mcpServers.find((server) => server.name === "remote");
    expect(remote?.url).toBe("http://example.invalid/mcp");
    expect(remote?.line).toBeGreaterThan(0);

    expect(inventory.hooks).toHaveLength(1);
    expect(inventory.hooks[0]).toMatchObject({
      event: "PreToolUse",
      matcher: "*",
      command: "echo hook-ran",
    });
  });

  it("scans an explicit directory and keeps relative paths", async () => {
    const target = join(home, ".claude", "skills", "pdf-tools");
    const inventory = await discover({ target, home, cwd });
    expect(inventory.base).toBe(target);
    expect(inventory.files.map((file) => file.rel).sort()).toEqual(["SKILL.md", "helper.py"]);
  });

  it("scans a single explicit file", async () => {
    const target = join(home, ".claude", "skills", "pdf-tools", "helper.py");
    const inventory = await discover({ target, home, cwd });
    expect(inventory.files).toHaveLength(1);
    expect(inventory.files[0]?.rel).toBe("helper.py");
  });

  it("refuses GitHub URLs without touching the network", async () => {
    await expect(discover({ target: "https://github.com/example/skill", home, cwd })).rejects.toBeInstanceOf(
      DiscoverError,
    );
    await expect(discover({ target: "github.com/example/skill", home, cwd })).rejects.toThrow(
      /never uses the network/,
    );
  });

  it("rejects a missing target", async () => {
    await expect(discover({ target: join(home, "does-not-exist"), home, cwd })).rejects.toThrow(
      /target not found/,
    );
  });
});
