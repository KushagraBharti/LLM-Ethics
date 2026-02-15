import { describe, expect, it } from "bun:test";
import { extractCanonicalMentions, selectMentionRoutedSpeaker } from "../src/orchestration/policies/mentions";

describe("mentions policy", () => {
  it("extracts only canonical handles", () => {
    const mentions = extractCanonicalMentions(
      "I disagree with @foo and support @bar, not @ghost.",
      ["@foo", "@bar"],
    );
    expect(mentions).toEqual(["@foo", "@bar"]);
  });

  it("selects last valid mention not current speaker", () => {
    const result = selectMentionRoutedSpeaker({
      lastMessage: {
        id: "1",
        run_id: "r",
        idx: 1,
        speaker_handle: "@foo",
        content: "@bar made a point, but @baz should answer next.",
        created_at: new Date().toISOString(),
      },
      activeHandles: ["@foo", "@bar", "@baz"],
      currentSpeaker: "@foo",
      fallbackSpeaker: "@bar",
    });

    expect(result.nextSpeaker).toBe("@baz");
    expect(result.usedFallback).toBe(false);
  });
});
