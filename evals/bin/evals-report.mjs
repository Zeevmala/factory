#!/usr/bin/env node
// Print a results file as Markdown. Exit 1 when the regression suite does not pass, with --strict.
//   node evals-report.mjs .factory-run/evals.json [--strict]
import { load, summarize, toMarkdown, parseArgs } from "../lib/results.mjs";

const { opts, rest } = parseArgs(process.argv.slice(2));
const path = rest[0] ?? process.env.EVALS_OUT ?? ".factory-run/evals.json";
const results = load(path);
process.stdout.write(toMarkdown(results));
if (opts.strict && !summarize(results).regression_passes) process.exit(1);
