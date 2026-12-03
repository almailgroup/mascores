import { describe, expect, it } from "vitest";
import { highlightPlayerSource } from "./highlight-player";

describe("highlightPlayerSource", () => {
  it("keeps YouTube watch links in the in-app privacy player", () => {
    expect(highlightPlayerSource("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s")).toEqual({
      kind: "iframe",
      provider: "youtube",
      url: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=90",
    });
  });

  it("converts Instagram reels to their embedded player", () => {
    expect(highlightPlayerSource("https://www.instagram.com/reel/ABC_def-123/?igsh=share")).toEqual({
      kind: "iframe",
      provider: "instagram",
      url: "https://www.instagram.com/reel/ABC_def-123/embed",
    });
  });

  it("uses the native app player for direct video files", () => {
    expect(highlightPlayerSource("https://media.example.com/highlights.mp4")?.kind).toBe("video");
  });

  it("rejects non-web links", () => {
    expect(highlightPlayerSource("javascript:alert(1)")).toBeNull();
  });
});
