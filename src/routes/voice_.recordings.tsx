import { createFileRoute } from "@tanstack/react-router";
import { VoiceHub } from "@/components/voice-hub";
export const Route = createFileRoute("/voice_/recordings")({
  head: () => ({ meta: [
    { title: "Voice recordings — MaScores" }, { name: "description", content: "Listen to published football conversations from MaScores hosts." },
    { property: "og:title", content: "Voice recordings — MaScores" }, { property: "og:description", content: "Listen to published football conversations from MaScores hosts." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>): { recording?: string } => ({
    ...(typeof search["recording"] === "string" ? { recording: search["recording"] } : {}),
  }),
  component: VoiceRecordingsRoute,
});
function VoiceRecordingsRoute() {
  const { recording } = Route.useSearch();
  return <VoiceHub section="recordings" recording={recording} />;
}
