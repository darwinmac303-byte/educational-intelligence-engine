#!/usr/bin/env node
/** PreToolUse(Bash): blocks merges, pushes to main, deploys, hosted-DB and paid actions. */
import { checkCommand } from "../../scripts/guardrails/commands.mjs";
import { decide, readInput } from "./lib.mjs";

const input = readInput();
const verdict = checkCommand(String(input.tool_input?.command ?? ""));
if (verdict) decide(verdict.decision, `${verdict.reason} (rule: ${verdict.rule})`);
