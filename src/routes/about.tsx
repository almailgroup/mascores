import { createFileRoute } from "@tanstack/react-router";
import { Heart, Trophy, Users } from "lucide-react";
import { AppShell, BackButton } from "@/components/app-shell";
import { BrandLogo } from "@/components/brand-logo";
import { useI18n } from "@/lib/i18n";

const DESCRIPTION =
  "MaScores was founded by Mansour Abdulaziz Almail, a young Kuwaiti who built the app to serve Kuwaiti football fans with live scores, lineups, news and tickets.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About MaScores — Founded by Mansour Abdulaziz Almail" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "About MaScores — Mansour Abdulaziz Almail" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: "About MaScores",
          url: "https://mascores.live/about",
          mainEntity: {
            "@type": "Person",
            name: "Mansour Abdulaziz Almail",
            alternateName: "منصور عبدالعزيز المعيل",
            jobTitle: "Founder of MaScores",
            nationality: "Kuwait",
            url: "https://mascores.live/about",
            sameAs: ["https://www.instagram.com/mascoreslive", "https://x.com/mascoreslive"],
          },
          publisher: { "@type": "Organization", name: "MaScores", url: "https://mascores.live" },
        }),
      },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  const { lang } = useI18n();
  const t = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const points = [
    { icon: Trophy, title: t("Made for Kuwaiti football", "صُنع للكرة الكويتية"), body: t("Every league, cup and national team in one place — scores, lineups, standings and news.", "كل الدوريات والكؤوس والمنتخبات في مكان واحد — نتائج وتشكيلات وترتيب وأخبار.") },
    { icon: Users, title: t("Built around the fans", "مبني حول الجماهير"), body: t("Features come from what supporters ask for, and every message is read.", "المزايا تأتي من طلبات الجماهير، وكل رسالة تُقرأ.") },
    { icon: Heart, title: t("A young Kuwaiti project", "مشروع شاب كويتي"), body: t("Created independently with passion for the game and for Kuwait.", "مشروع مستقل صُنع بحب للعبة وللكويت.") },
  ];
  return (
    <AppShell>
      <BackButton iconOnly className="mb-3" />
      <article className="mx-auto max-w-3xl pb-16">
        <div className="rounded-3xl border border-border bg-card p-8 sm:p-10">
          <BrandLogo className="h-12" />
          <p className="mt-6 text-[0.7rem] font-black uppercase tracking-widest text-primary">{t("Founder", "المؤسس")}</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">{t("Mansour Abdulaziz Almail", "منصور عبدالعزيز المعيل")}</h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t(
              "I am a young Kuwaiti who made MaScores to help meet the needs of Kuwaiti people — a fast, clear home for our football, from the Zain Premier League to youth teams and the national team. My goal is simple: give every fan, club and journalist in Kuwait accurate information in Arabic and English, all in one app.",
              "أنا شاب كويتي صنعت ماسكورز لتلبية احتياجات الشعب الكويتي — منصة سريعة وواضحة لكرتنا، من دوري زين الممتاز إلى فرق الناشئين والمنتخب الوطني. هدفي بسيط: أن يحصل كل مشجع ونادٍ وصحفي في الكويت على معلومات دقيقة بالعربية والإنجليزية في تطبيق واحد.",
            )}
          </p>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {points.map((p) => (
            <div key={p.title} className="rounded-3xl border border-border bg-card p-5">
              <p.icon className="h-5 w-5 text-primary" />
              <h2 className="mt-3 text-sm font-bold">{p.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </div>
      </article>
    </AppShell>
  );
}
