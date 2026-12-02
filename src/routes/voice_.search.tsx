import { createFileRoute } from "@tanstack/react-router";
import { VoiceHub } from "@/components/voice-hub";
export const Route = createFileRoute("/voice_/search")({
  head: () => ({ meta: [
    { title: "Find football voices — MaScores" }, { name: "description", content: "Discover football fans, commentators and hosts on MaScores." },
    { property: "og:title", content: "Find football voices — MaScores" }, { property: "og:description", content: "Discover football fans, commentators and hosts on MaScores." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => <VoiceHub section="search" />,
});
