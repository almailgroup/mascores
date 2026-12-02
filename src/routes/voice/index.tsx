import { createFileRoute } from "@tanstack/react-router";
import { VoiceHub } from "@/components/voice-hub";
export const Route = createFileRoute("/voice/")({
  head: () => ({ meta: [
    { title: "Voice — MaScores" },
    { name: "description", content: "Live football conversations, recordings and fan profiles on MaScores." },
    { property: "og:title", content: "Voice — MaScores" },
    { property: "og:description", content: "Join live rooms and discover football voices on MaScores." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { code?: string; match?: string } => ({
    ...(typeof search["code"] === "string" ? { code: search["code"] } : {}),
    ...(typeof search["match"] === "string" ? { match: search["match"] } : {}),
  }),
  component: VoicePage,
});
function VoicePage() { const search = Route.useSearch(); return <VoiceHub {...search} />; }
