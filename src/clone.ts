import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class CloneError extends Error {}

export interface CloneResult {
  /** Directory that holds the cloned repository. */
  repoDir: string;
  /** Temporary parent that must be removed after the scan. */
  tempDir: string;
  /** URL with any userinfo removed, for display. */
  displayUrl: string;
}

const ALLOWED_PROTOCOLS = new Set(["https:", "http:", "ssh:", "git:", "file:"]);
const SCP_LIKE = /^[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+:[^\s]+$/;

function redact(url: string): string {
  return url.replace(/\/\/[^/@\s]+@/, "//***@");
}

function validateUrl(raw: string): string {
  const url = raw.trim();
  if (url.length === 0) throw new CloneError("clone URL is empty");
  if (/[\u0000-\u001f\s]/.test(url)) {
    throw new CloneError("clone URL contains whitespace or control characters");
  }
  if (url.startsWith("-")) throw new CloneError("clone URL must not start with '-'");

  if (SCP_LIKE.test(url)) return url;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new CloneError(
      `unsupported clone URL: ${redact(url)} (use https, ssh, git, file or git@host:path)`,
    );
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new CloneError(
      `refusing protocol "${parsed.protocol}" for --clone; ext:: and other command transports are disabled`,
    );
  }
  return url;
}

/**
 * Explicit, opt-in shallow clone.
 *
 * - only runs when the user passes --clone
 * - installs no hooks (core.hooksPath=/dev/null)
 * - disables git's ext:: transport, which can execute commands
 * - never touches the network by default; the caller decides
 */
export async function cloneShallow(rawUrl: string): Promise<CloneResult> {
  const url = validateUrl(rawUrl);
  const tempDir = await mkdtemp(join(tmpdir(), "skill-guard-clone-"));
  const repoDir = join(tempDir, "repo");

  const args = [
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "protocol.ext.allow=never",
    "-c",
    "credential.helper=",
    "clone",
    "--depth",
    "1",
    "--no-tags",
    "--single-branch",
    "--",
    url,
    repoDir,
  ];

  try {
    await execFileAsync("git", args, {
      timeout: 120_000,
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_ASKPASS: "true",
        SSH_ASKPASS: "true",
      },
    });
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    const err = error as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") {
      throw new CloneError("git is not installed; --clone is unavailable");
    }
    const detail = (err.stderr ?? "").trim().split("\n").slice(-3).join(" ");
    throw new CloneError(`git clone failed for ${redact(url)}${detail ? `: ${detail}` : ""}`);
  }

  return { repoDir, tempDir, displayUrl: redact(url) };
}

export async function cleanupClone(result: CloneResult): Promise<void> {
  await rm(result.tempDir, { recursive: true, force: true }).catch(() => undefined);
}
