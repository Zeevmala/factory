#!/usr/bin/env node
/**
 * Says whether a patch an agent produced does only what it is allowed to do,
 * by applying it in a throwaway worktree and reading what actually changed.
 *
 *   node design/lab/tools/check-patch.mjs tokens <patch>      may modify the three token files, nothing else
 *   node design/lab/tools/check-patch.mjs findings <patch>    may add new finding files, nothing else
 *
 * Exit 0 and one line per changed path when the patch is acceptable; exit 1 and
 * the reason when it is not. The caller then applies the same file to its own tree.
 *
 * It does not read the patch's text to decide. A patch can say one thing in its
 * headers and do another: delete a file through a mismatched header, hide a
 * symlink behind a mode line the reader was told to skip. What git stages after
 * applying it cannot be argued with: each entry must be a modification (tokens)
 * or an addition (findings) of a regular, non-executable file on the allowed paths.
 *
 * No dependencies. Runs nothing from the patch.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const RULES = {
  tokens: { status: "M", path: /^design\/tokens\/(core|theme\.light|theme\.dark)\.tokens\.json$/, what: "modify the three token files" },
  findings: { status: "A", path: /^design\/lab\/findings\/F-[0-9]{4}-[a-z0-9-]{3,60}\.md$/, what: "add new finding files" },
};
const MAX_BYTES = 512 * 1024;
const REGULAR = "100644";

/**
 * @param {"tokens" | "findings"} kind
 * @param {string} patch path to the patch file
 * @param {string} [repo] repository to check against; the current directory by default
 * @returns {{ ok: boolean, reason?: string, paths: string[] }}
 */
export function checkPatch(kind, patch, repo = process.cwd()) {
  const rule = RULES[kind];
  if (!rule) return { ok: false, reason: `unknown kind "${kind}"`, paths: [] };
  const size = fs.statSync(patch).size;
  if (size === 0) return { ok: false, reason: "the patch is empty", paths: [] };
  if (size > MAX_BYTES) return { ok: false, reason: `the patch is ${size} bytes, over the ${MAX_BYTES} byte limit`, paths: [] };

  const git = (/** @type {string[]} */ args, /** @type {string} */ cwd) => execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "cw-patch-"));
  const tree = path.join(scratch, "tree");
  try {
    git(["worktree", "add", "--detach", "--quiet", tree, "HEAD"], repo);
    try {
      git(["apply", "--index", "--whitespace=nowarn", path.resolve(patch)], tree);
    } catch (error) {
      const said = /** @type {{ stderr?: Buffer }} */ (error).stderr?.toString().split("\n")[0] ?? "";
      return { ok: false, reason: `it does not apply: ${said.replace(/[^\w .,:/'"-]/g, " ").slice(0, 160)}`, paths: [] };
    }
    // :<old mode> <new mode> <old sha> <new sha> <status>NUL<path>NUL, renames reported as a delete and an add.
    const raw = git(["diff", "--cached", "--raw", "--no-renames", "--no-abbrev", "-z"], tree).toString("utf8").split("\0").filter(Boolean);
    const paths = [];
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const [oldMode, newMode, , , status] = raw[i].slice(1).split(" ");
      const file = raw[i + 1];
      const shown = JSON.stringify(file).slice(0, 120);
      if (status !== rule.status) return { ok: false, reason: `it would ${status === "D" ? "delete" : status === "A" ? "add" : status === "M" ? "modify" : `change (${status})`} ${shown}; it may only ${rule.what}`, paths: [] };
      if (!rule.path.test(file)) return { ok: false, reason: `it touches ${shown}; it may only ${rule.what}`, paths: [] };
      if (newMode !== REGULAR || (status === "M" && oldMode !== REGULAR)) return { ok: false, reason: `${shown} would get mode ${newMode}; only regular, non-executable files are allowed`, paths: [] };
      paths.push(file);
    }
    if (paths.length === 0) return { ok: false, reason: "it changes nothing", paths: [] };
    return { ok: true, paths };
  } finally {
    try {
      git(["worktree", "remove", "--force", tree], repo);
    } catch {
      // The scratch folder goes either way; a stale worktree entry is pruned by git.
    }
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const [kind, patch] = process.argv.slice(2);
  if (!kind || !patch || !fs.existsSync(patch)) {
    console.error("Usage: check-patch.mjs tokens|findings <patch file>");
    process.exit(2);
  }
  const result = checkPatch(/** @type {any} */ (kind), patch);
  if (!result.ok) {
    console.error(`Refused: ${result.reason}.`);
    process.exit(1);
  }
  for (const file of result.paths) console.log(file);
}
