import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminAbilityProvider } from "../../lib/admin-ability";
import { PlayerBatchImport } from "./player-batch-import";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: [] }) }));
vi.mock("@/lib/db", () => ({ supabase: {}, POSITIONS: [] }));
vi.mock("@/lib/almail-ai.functions", () => ({ createPlayerDraftsWithAlmail: vi.fn() }));
vi.mock("./ui", () => ({
  inputCls: "", btnPrimary: "", btnGhost: "",
  Modal: ({ title, children }: { title: string; children: ReactNode }) => createElement("div", null, title, children),
  Field: ({ children }: { children: ReactNode }) => createElement("div", null, children),
}));
vi.mock("@/components/country-select", () => ({ CountrySelect: () => null }));
vi.mock("@/components/date-wheel", () => ({ DateWheel: () => null }));

function render(isOwner: boolean) {
  return renderToStaticMarkup(<AdminAbilityProvider value={{ isOwner, needsApproval: false, competitionIds: [], noMatchCompetitionIds: [] }}>
    <PlayerBatchImport open onClose={() => {}} />
  </AdminAbilityProvider>);
}

describe("Almail player import access", () => {
  it("renders nothing for normal admins even when asked to open", () => {
    expect(render(false)).toBe("");
  });
  it("retains the player import for the main admin", () => {
    expect(render(true)).toContain("Generate all players");
  });
  it("renders nothing without an admin access provider", () => {
    expect(renderToStaticMarkup(<PlayerBatchImport open onClose={() => {}} />)).toBe("");
  });
});
