import { describe, expect, it } from "vitest";
import { absenceReasonKind } from "./absence-reason";

describe("absenceReasonKind", () => {
  it("maps standard match absence reasons to distinct icon kinds", () => {
    expect(absenceReasonKind("Injury")).toBe("injury");
    expect(absenceReasonKind("Suspension")).toBe("suspension");
    expect(absenceReasonKind("Illness")).toBe("illness");
    expect(absenceReasonKind("International duty")).toBe("international");
    expect(absenceReasonKind("Personal reason")).toBe("personal");
  });

  it("classifies custom English and Arabic reasons and falls back to other", () => {
    expect(absenceReasonKind("Custom", "Knee injury")).toBe("injury");
    expect(absenceReasonKind("Custom", "إصابة عضلية")).toBe("injury");
    expect(absenceReasonKind("Custom", "Red card ban")).toBe("suspension");
    expect(absenceReasonKind("Custom", "Unavailable")).toBe("other");
    expect(absenceReasonKind("Custom", "")).toBe("other");
  });
});