export type StaffShortcut = { key: "admin" | "rabta" | "scanner"; short: string; long: string; ar: string; arLong: string };

const ALL: StaffShortcut[] = [
  { key: "admin", short: "Admin", long: "Admin section", ar: "الإدارة", arLong: "قسم الإدارة" },
  { key: "rabta", short: "Rabta", long: "Rabta section", ar: "الرابطة", arLong: "قسم الرابطة" },
  { key: "scanner", short: "Scanner", long: "Scanner section", ar: "الماسح", arLong: "قسم الماسح" },
];

/**
 * The staff pages one account may open from Settings, in the order Admin, Rabta, Scanner.
 * The main admin gets all three; everyone else only what their access covers.
 */
export function staffShortcuts(isMainAdmin: boolean, scopes: string[]): StaffShortcut[] {
  if (isMainAdmin) return ALL;
  const has = (scope: string) => scopes.includes(scope);
  const everything = has("all");
  return ALL.filter((link) => {
    if (link.key === "rabta") return everything || has("rabta");
    if (link.key === "scanner") return everything || has("scanner") || has("tickets");
    return scopes.some((scope) => scope !== "rabta" && scope !== "scanner");
  });
}
