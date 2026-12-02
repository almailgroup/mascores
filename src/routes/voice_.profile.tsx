import { createFileRoute } from "@tanstack/react-router";
import { VoiceHub } from "@/components/voice-hub";
export const Route = createFileRoute("/voice_/profile")({
  head: () => ({ meta: [
    { title: "Your Voice profile — MaScores" }, { name: "description", content: "Manage your MaScores Voice profile and recordings." },
    { property: "og:title", content: "Your Voice profile — MaScores" }, { property: "og:description", content: "Manage your MaScores Voice profile and recordings." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => <VoiceHub section="profile" />,
});
