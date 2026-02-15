import { describe, expect, it } from "bun:test";
import { selectHeuristicSpeaker } from "../src/orchestration/policies/heuristic";

describe("heuristic policy", () => {
  it("uses deterministic roster-order tie-break", () => {
    const result = selectHeuristicSpeaker({
      activeHandles: ["@a", "@b"],
      rosterOrder: ["@a", "@b"],
      messages: [],
      playersByHandle: new Map([
        [
          "@a",
          {
            handle: "@a",
            display_name: "A",
            model_slug: "x",
            provider_logo_key: "x",
            system_prompt: "You are A.",
            tags: [],
          },
        ],
        [
          "@b",
          {
            handle: "@b",
            display_name: "B",
            model_slug: "x",
            provider_logo_key: "x",
            system_prompt: "You are B.",
            tags: [],
          },
        ],
      ]),
      scenario: {
        id: "s",
        title: "Scenario",
        summary: "Summary",
        tags: [],
        vote_effect: "eliminate",
        prompt: "prompt",
      },
    });

    expect(result.handle).toBe("@a");
  });
});
