import { createFileRoute } from "@tanstack/react-router";
import { VoiceHub } from "@/components/voice-hub";
export const Route = createFileRoute("/voice_/messages")({
  head: () => ({ meta: [
    { title: "Voice messages — MaScores" }, { name: "description", content: "Your private conversations with football fans on MaScores." },
    { property: "og:title", content: "Voice messages — MaScores" }, { property: "og:description", content: "Your private conversations with football fans on MaScores." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => <VoiceHub section="messages" />,
});
