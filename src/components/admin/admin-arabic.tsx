import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useTxPeek } from "@/lib/auto-translate";

const ATTRS = ["placeholder", "aria-label", "title"] as const;
const SKIP = "script,style,textarea,code,svg,[contenteditable],[data-no-translate]";
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/**
 * Arabic for the whole admin portal. Admin screens are written in English only, so in Arabic
 * this swaps every known phrase on the page (text, placeholders and button names) as it
 * appears, and puts the English back when the language changes. Names typed by hand and
 * anything inside a text box are left exactly as they are.
 */
export function AdminArabic() {
  const { lang } = useI18n();
  const peek = useTxPeek();
  const [dict, setDict] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    if (lang !== "ar" || dict) return;
    let alive = true;
    void import("@/lib/admin-phrases").then((m) => { if (alive) setDict(m.ADMIN_AR); });
    return () => { alive = false; };
  }, [lang, dict]);

  useEffect(() => {
    if (lang !== "ar" || !dict || typeof document === "undefined") return;
    const lookup = (key: string) => dict[key] ?? peek(key);
    const phrase = (raw: string): string | null => {
      const key = raw.replace(/\s+/g, " ").trim();
      if (!key || !/[A-Za-z]{2}/.test(key)) return null;
      const hit = lookup(key) ?? lookup(cap(key));
      if (hit) return hit;
      const tail = key.match(/^(.*?)\s*(:|…|\.\.\.|\*)$/);
      if (tail?.[1]) { const h = lookup(tail[1]) ?? lookup(cap(tail[1])); if (h) return `${h}${tail[2]}`; }
      const count = key.match(/^(\d[\d,.]*)\s+(.+)$/);
      if (count?.[2]) { const h = lookup(count[2]) ?? lookup(cap(count[2])); if (h) return `${count[1]} ${h}`; }
      if (key.includes(" · ")) {
        let any = false;
        const parts = key.split(" · ").map((part) => { const h = phrase(part); if (h) any = true; return h ?? part; });
        if (any) return parts.join(" · ");
      }
      return null;
    };
    const convert = (raw: string) => {
      const out = phrase(raw);
      return out == null ? null : `${raw.match(/^\s*/)![0]}${out}${raw.match(/\s*$/)![0]}`;
    };

    const texts = new Map<Text, { src: string; out: string }>();
    const attrs = new Map<Element, Partial<Record<string, { src: string; out: string }>>>();

    const doText = (node: Text) => {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP)) return;
      const value = node.nodeValue ?? "";
      const known = texts.get(node);
      if (known?.out === value) return;
      const out = convert(value);
      if (out == null || out === value) { texts.delete(node); return; }
      texts.set(node, { src: value, out });
      node.nodeValue = out;
    };
    const doAttrs = (el: Element) => {
      if (el.closest("[data-no-translate]")) return;
      for (const name of ATTRS) {
        const value = el.getAttribute(name);
        if (!value) continue;
        const known = attrs.get(el)?.[name];
        if (known?.out === value) continue;
        const out = convert(value);
        if (out == null || out === value) continue;
        attrs.set(el, { ...attrs.get(el), [name]: { src: value, out } });
        el.setAttribute(name, out);
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) { doText(root as Text); return; }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      doAttrs(el);
      el.querySelectorAll("[placeholder],[aria-label],[title]").forEach(doAttrs);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) doText(node as Text);
    };

    walk(document.body);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") doText(record.target as Text);
        else if (record.type === "attributes") doAttrs(record.target as Element);
        else record.addedNodes.forEach(walk);
      }
      // Forget nodes that left the page so long sessions stay light.
      if (texts.size > 4000) for (const node of texts.keys()) if (!node.isConnected) texts.delete(node);
      if (attrs.size > 2000) for (const el of attrs.keys()) if (!el.isConnected) attrs.delete(el);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });

    return () => {
      observer.disconnect();
      for (const [node, rec] of texts) if (node.isConnected && node.nodeValue === rec.out) node.nodeValue = rec.src;
      for (const [el, map] of attrs) for (const name of ATTRS) { const rec = map[name]; if (rec && el.getAttribute(name) === rec.out) el.setAttribute(name, rec.src); }
    };
  }, [lang, dict, peek]);

  return null;
}
