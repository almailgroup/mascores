import { describe, expect, it } from "vitest";
import { portraitSource } from "./portrait-source";
import toney from "../assets/saudi-portraits/38192.webp.webp.asset.json";

describe("portraitSource", () => {
  it("uses the tight Saudi crop for an imported portrait", () => {
    expect(portraitSource("https://example.com/storage/v1/object/sign/player-photos/365scores/38192.webp?token=example")).toBe(toney.url);
  });
  it("keeps unrelated original photos and missing portraits unchanged", () => {
    expect(portraitSource("https://example.com/unrelated-player.png")).toBe("https://example.com/unrelated-player.png");
    expect(portraitSource(null)).toBeUndefined();
  });
});