import { describe, expect, it } from "vitest";
import { acknowledge, enqueue, nextClientSeq, parseQueue, type PendingSave } from "./answer-queue";

const qid = "3f8c1b8e-1d2a-4c55-9a77-0d6c1f2e9b10";
const other = "8a1d1f0e-2b3c-4d5e-8f60-718293a4b5c6";
const save = (questionId: string, clientSeq: number, selected = ["A"]): PendingSave => ({
  questionId,
  payload: {
    selected,
    text: "",
    markedForReview: false,
    timeSpentMs: 1000,
    clientSeq,
    answeredAt: "2026-12-09T10:00:00.000Z",
  },
});

describe("offline answer queue", () => {
  it("keeps only the newest save per question, in arrival order", () => {
    let q = enqueue([], save(qid, 1, ["A"]));
    q = enqueue(q, save(other, 2));
    q = enqueue(q, save(qid, 3, ["C"]));
    expect(q.map((s) => [s.questionId, s.payload.clientSeq])).toEqual([
      [other, 2],
      [qid, 3],
    ]);
    expect(q.find((s) => s.questionId === qid)?.payload.selected).toEqual(["C"]);
  });

  it("never lets an older save replace a newer one", () => {
    const q = enqueue([save(qid, 5, ["D"])], save(qid, 4, ["A"]));
    expect(q).toHaveLength(1);
    expect(q[0]?.payload.selected).toEqual(["D"]);
  });

  it("acknowledges only saves the server already has", () => {
    const q = [save(qid, 7), save(other, 3)];
    expect(acknowledge(q, qid, 6)).toHaveLength(2);
    expect(acknowledge(q, qid, 7).map((s) => s.questionId)).toEqual([other]);
  });

  it("parses stored queues defensively", () => {
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue("not json")).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    const good = save(qid, 9);
    expect(parseQueue(JSON.stringify([good, { questionId: "x" }]))).toEqual([good]);
  });

  it("issues strictly increasing sequence numbers", () => {
    const now = Date.UTC(2026, 11, 9);
    const a = nextClientSeq(0, now);
    expect(a).toBe((now - Date.UTC(2026, 0, 1)) / 100);
    expect(nextClientSeq(a, now)).toBe(a + 1);
    expect(nextClientSeq(a + 50, now + 100)).toBe(a + 51);
  });
});
