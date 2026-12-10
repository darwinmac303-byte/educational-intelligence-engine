import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STAGES, stageOf } from "./stages";

describe("content stages", () => {
  it("cover every workflow state exactly once", () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../../../supabase/migrations/20261202140000_question_bank.sql"),
      "utf8",
    );
    const block = sql.split("create type public.workflow_state as enum (")[1]?.split(");")[0] ?? "";
    const states = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] as string);
    expect(states.length).toBeGreaterThan(5);
    const grouped = STAGES.flatMap((s) => [...s.states]);
    expect([...grouped].sort()).toEqual([...states].sort());
  });

  it("never treats an approved question as published", () => {
    expect(stageOf("approved")).toBe("approved");
    expect(stageOf("published")).toBe("published");
    expect(stageOf("nonsense")).toBeNull();
  });
});
