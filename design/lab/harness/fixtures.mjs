#!/usr/bin/env node
/**
 * Fetches the data the rendered checks draw and verifies it against its checksum.
 *
 *   node design/lab/harness/fixtures.mjs          fetch what is missing into .fixtures/, verify everything
 *
 * The data is real map tiles, so the rendered checks see what a reader sees:
 * dense streets, real label collisions, land use of many kinds. It is referenced
 * by URL and checksum in fixtures.json and never committed. The URL is pinned to
 * a commit; a file whose checksum does not match is deleted and the run fails.
 * This is the only part of the harness that uses the network.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = path.join(HERE, ".fixtures");

/** @returns {Record<string, { file: string, url: string, sha256: string, bytes: number, centre: [number, number] }>} */
export function fixtures() {
  const { $comment, ...entries } = JSON.parse(fs.readFileSync(path.join(HERE, "fixtures.json"), "utf8"));
  return entries;
}

/**
 * Path of a fixture on disk, or null when it has not been fetched.
 * @param {string} name
 * @returns {string | null}
 */
export function fixturePath(name) {
  const entry = fixtures()[name];
  const file = entry && path.join(FIXTURE_DIR, entry.file);
  return file && fs.existsSync(file) ? file : null;
}

const sha256 = (/** @type {string} */ file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  for (const [name, entry] of Object.entries(fixtures())) {
    const file = path.join(FIXTURE_DIR, entry.file);
    if (!fs.existsSync(file)) {
      const response = await fetch(entry.url);
      if (!response.ok) throw new Error(`${name}: ${response.status} from ${entry.url}`);
      fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    }
    const found = sha256(file);
    if (found !== entry.sha256) {
      fs.rmSync(file);
      throw new Error(`${name}: checksum ${found} does not match ${entry.sha256}. The file was deleted.`);
    }
    console.log(`${name}: ${entry.file}, ${fs.statSync(file).size} bytes, checksum matches`);
  }
}
