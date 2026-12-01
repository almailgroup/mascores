export type AbsenceKind = "injury" | "suspension" | "illness" | "international" | "personal" | "other";

/** Classify a missing-player reason into a visual icon category. */
export function absenceReasonKind(reason?: string | null, customReason?: string | null): AbsenceKind {
  const raw = (reason === "Custom" ? customReason : reason) ?? "";
  const text = raw.trim().toLowerCase();
  if (!text) return "other";
  if (text.includes("injur") || text.includes("knock") || text.includes("strain") || text.includes("knee") || text.includes("hamstring") || text.includes("إصاب") || text.includes("مصاب")) return "injury";
  if (text.includes("suspen") || text.includes("red card") || text.includes("yellow") || text.includes("ban") || text.includes("إيقاف") || text.includes("موقوف") || text.includes("طرد")) return "suspension";
  if (text.includes("ill") || text.includes("sick") || text.includes("flu") || text.includes("fever") || text.includes("virus") || text.includes("مرض") || text.includes("مريض") || text.includes("وعكة")) return "illness";
  if (text.includes("international") || text.includes("national") || text.includes("call-up") || text.includes("دولي") || text.includes("منتخب")) return "international";
  if (text.includes("personal") || text.includes("family") || text.includes("شخص") || text.includes("عائل")) return "personal";
  return "other";
}