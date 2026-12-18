import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { getMatchTimezone, subscribeMatchTimezone } from "./match-timezone";
import { getTimeFormat, subscribeTimeFormat } from "./time-format";
import { useServerFn } from "@tanstack/react-start";
import { translateContent, translationDictionary } from "./translate.functions";
import { useI18n } from "./i18n";
import { formatDate, formatDob, formatKickoff, formatKickoffTime } from "./db";
import { UI_AR } from "./ui-phrases";

type Tx = <T extends string | null | undefined>(value: T) => T;

const Ctx = createContext<{
  tx: Tx;
  num: (v: number | string | null | undefined) => string;
  /** Compact formatting: 999→999, 1200→1.2k, 10000→10k, 1200000→1.2M. */
  compact: (v: number | string | null | undefined) => string;
  reverse: (v: string) => string[];
  /** Already-known translation only; never asks the translator. */
  peek: (v: string) => string | undefined;
  ready: boolean;
}>({
  tx: ((v: unknown) => v) as Tx,
  num: (v) => (v == null ? "" : String(v)),
  compact: (v) => (v == null ? "" : String(v)),
  reverse: () => [],
  peek: () => undefined,
  ready: true,
});

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const CACHE_KEY = "mas.translations.ar.v2";
/** Initials such as "A.A. Doukhi" hide the first name, so a translator can only guess it: never translate them. */
export const INITIALS_NAME = /^([A-Z]\.)+\s/;

/** Arabic mode shows Arabic-Indic numerals everywhere, including inside translated text. */
export function toArabicDigits(value: string): string {
  return value.replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]!);
}

const AR_DIACRITICS = /[\u064B-\u0652\u0640]/g;

/** Loose Arabic normalisation so "العربي" matches "العربى" and friends. */
function normalizeAr(value: string): string {
  return value
    .replace(AR_DIACRITICS, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/[ىي]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Site-wide machine translation for admin-authored content (club names, competitions,
 * players, venues, news…). Fixed UI phrases resolve instantly from a built-in dictionary,
 * previously translated content comes from a cache preloaded on language switch, and only
 * genuinely new strings hit the AI translator.
 */
export function AutoTranslateProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const translate = useServerFn(translateContent);
  const loadDictionary = useServerFn(translationDictionary);
  const [map, setMap] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(true);
  const [settledLang, setSettledLang] = useState<string>("en");
  const asked = useRef(new Set<string>());
  const queue = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef(0);
  const booted = useRef(false);

  useEffect(() => {
    asked.current = new Set();
    queue.current = new Set();
    booted.current = false;
    if (lang !== "ar") { setMap({}); setReady(true); setSettledLang(lang); return; }
    let alive = true;
    let hasLocal = false;
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}") as Record<string, string>;
      setMap(cached);
      hasLocal = Object.keys(cached).length > 0;
    } catch { setMap({}); }
    // Never block app entry when local translations are already cached; refresh silently behind the UI.
    if (hasLocal) {
      booted.current = true;
      setReady(true);
      setSettledLang("ar");
    } else {
      setReady(false);
      setSettledLang("ar");
    }
    // Safety cap on cold Arabic launch so a slow connection never traps the user on the splash screen.
    const maxWait = hasLocal ? null : setTimeout(() => {
      if (!alive) return;
      booted.current = true;
      setReady(true);
    }, 1200);
    // Prewarm the full server-side dictionary once so nothing waits on the AI translator.
    void loadDictionary({ data: { locale: "ar" } })
      .then((dict) => { if (alive && dict && Object.keys(dict).length > 0) setMap((prev) => ({ ...prev, ...dict })); })
      .catch(() => undefined)
      .finally(() => {
        if (!alive) return;
        if (maxWait) clearTimeout(maxWait);
        booted.current = true;
        setReady(true);
      });
    return () => { alive = false; if (maxWait) clearTimeout(maxWait); };
  }, [lang, loadDictionary]);

  useEffect(() => {
    if (lang !== "ar" || Object.keys(map).length === 0) return;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(map)); } catch { /* cache is optional */ }
  }, [lang, map]);

  const flush = useCallback(async () => {
    timer.current = null;
    const batch = [...queue.current].slice(0, 100);
    if (batch.length === 0) return;
    batch.forEach((item) => queue.current.delete(item));
    inflight.current += 1;
    try {
      const result = await translate({ data: { texts: batch, locale: "ar" } });
      if (result && Object.keys(result).length > 0) setMap((prev) => ({ ...prev, ...result }));
    } catch {
      batch.forEach((item) => asked.current.delete(item));
    } finally {
      inflight.current -= 1;
      if (!booted.current && queue.current.size === 0 && inflight.current === 0) setReady(true);
    }
    // Keep several batches in flight so long pages translate in parallel, not one after another.
    if (queue.current.size > 0 && inflight.current < 4) void flush();
  }, [translate]);

  const request = useCallback((value: string) => {
    if (lang !== "ar") return;
    const key = value.trim();
    if (!key || key.length > 6000 || asked.current.has(key)) return;
    asked.current.add(key);
    queue.current.add(key);
    if (!timer.current) timer.current = setTimeout(() => { void flush(); }, 20);
  }, [flush, lang]);

  const tx = useCallback(<T extends string | null | undefined>(value: T): T => {
    if (lang === "en" || !value || typeof value !== "string") return value;
    if (!/[A-Za-z]/.test(value)) return toArabicDigits(value) as T;
    const key = value.trim();
    if (INITIALS_NAME.test(key)) return value;
    const instant = UI_AR[key];
    if (instant) return instant as T;
    const cached = map[key];
    if (cached) return toArabicDigits(cached) as T;
    request(value);
    return value;
  }, [lang, map, request]) as Tx;

  const peek = useCallback((value: string) => (lang === "ar" ? UI_AR[value] ?? map[value] : undefined), [lang, map]);

  const num = useCallback(
    (value: number | string | null | undefined) => {
      if (value == null) return "";
      const raw = String(value);
      return lang === "ar" ? toArabicDigits(raw) : raw;
    },
    [lang],
  );

  const compact = useCallback(
    (value: number | string | null | undefined) => {
      const n = typeof value === "number" ? value : value == null ? NaN : Number(value);
      if (isNaN(n)) return value == null ? "" : String(value);
      const fmt = (() => {
        const abs = Math.abs(n);
        const sign = n < 0 ? "-" : "";
        if (abs < 1000) return String(n);
        // Truncate (floor) to one decimal — never round to nearest.
        if (abs < 1_000_000)
          return `${sign}${(Math.floor(abs / 100) / 10).toFixed(1).replace(/\.0$/, "")}k`;
        return `${sign}${(Math.floor(abs / 100000) / 10).toFixed(1).replace(/\.0$/, "")}M`;
      })();
      return lang === "ar" ? toArabicDigits(fmt) : fmt;
    },
    [lang],
  );

  /** Arabic query -> the original English strings it was translated from (for search). */
  const reverse = useCallback(
    (value: string) => {
      const needle = normalizeAr(value);
      if (!needle || needle.length < 2) return [];
      const out = new Set<string>();
      const collect = (source: string, translated: string) => {
        if (out.size >= 12) return;
        if (normalizeAr(translated).includes(needle)) out.add(source);
      };
      for (const [source, translated] of Object.entries(UI_AR)) collect(source, translated);
      for (const [source, translated] of Object.entries(map)) collect(source, translated);
      return [...out];
    },
    [map],
  );

  // Synchronously mark Arabic not-ready on the very render `lang` flips to "ar",
  // before the effect checks the cache, so the bottom bar never flashes before loading starts.
  const effectiveReady = lang !== "ar" ? ready : settledLang === "ar" && ready;
  return <Ctx.Provider value={{ tx, num, compact, reverse, peek, ready: effectiveReady }}>{children}</Ctx.Provider>;
}

export function useTranslationReady() {
  return useContext(Ctx).ready;
}

type NamedPerson = { name?: string | null; name_ar?: string | null; short_name?: string | null; short_name_ar?: string | null } | null | undefined;

/**
 * Lineup/timeline player name. English shows the short form ("A. Aziz"); Arabic always
 * uses the saved Arabic name or the full name's translation, never a translated abbreviation.
 */
export function usePlayerName(): (player: NamedPerson) => string {
  const { lang } = useI18n();
  const tx = useContext(Ctx).tx;
  return useCallback((player: NamedPerson) => {
    if (!player) return "";
    if (lang === "ar") return player.short_name_ar || player.name_ar || tx(player.name ?? "") || "";
    const stored = (player.short_name ?? "").trim();
    if (stored) return stored;
    const name = (player.name ?? "").trim().replace(/\s+/g, " ");
    const parts = name.split(" ");
    if (parts.length < 2 || /[\u0600-\u06FF]/.test(name)) return name;
    return `${parts.slice(0, -1).map((w) => `${w[0]!.toUpperCase()}.`).join("")} ${parts[parts.length - 1]!}`;
  }, [lang, tx]);
}

/** Map an Arabic search term back to the English source terms stored in the database. */
export function useReverseTranslate() {
  return useContext(Ctx).reverse;
}

/** Looks a phrase up in what is already translated, without requesting anything new. */
export function useTxPeek() {
  return useContext(Ctx).peek;
}

/** Translate any admin-authored string into the active language. */
export function useTx(): Tx {
  return useContext(Ctx).tx;
}

/** Localize any number (scores, minutes, percentages) for the active language. */
export function useNum() {
  return useContext(Ctx).num;
}

/** Compact number formatting hook: 1.2k, 10k, 1.2M (Arabic digits in Arabic mode). */
export function useCompact() {
  return useContext(Ctx).compact;
}

/** Locale-aware date formatting bound to the active language. */
export function useDates() {
  useSyncExternalStore(subscribeTimeFormat, getTimeFormat, () => "12");
  useSyncExternalStore(subscribeMatchTimezone, getMatchTimezone, () => undefined);
  const { lang } = useI18n();
  const locale = lang === "ar" ? "ar-EG" : "en-GB";
  return {
    locale,
    kickoff: (iso: string | null | undefined, announcedDate?: string | null, estimatedDate?: string | null) => formatKickoff(iso, locale, announcedDate, estimatedDate),
    time: (iso: string | null | undefined) => formatKickoffTime(iso, locale),
    dob: (iso: string | null | undefined) => formatDob(iso, locale),
    date: (iso: string | null | undefined, opts?: Intl.DateTimeFormatOptions) => formatDate(iso, locale, opts),
  };
}

/** Backwards-compatible helper: translate a fixed list of strings. */
export function useAutoTranslate(texts: (string | null | undefined)[]): Tx {
  const tx = useTx();
  texts.forEach((item) => { if (item) tx(item); });
  return tx;
}
