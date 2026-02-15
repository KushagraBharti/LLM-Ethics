import { describe, expect, it } from "bun:test";
import { tallyVotes } from "../src/orchestration/state-machine";

describe("vote tally", () => {
  it("breaks ties by roster order", () => {
    const result = tallyVotes(["@b", "@a"], ["@a", "@b", "@c"]);
    expect(result.winner).toBe("@a");
    expect(result.counts).toEqual({ "@b": 1, "@a": 1 });
  });
});
