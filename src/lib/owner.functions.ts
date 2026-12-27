import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { grantTeam, isSelectedGrant, needsAdminEntry } from "./grant-selection";

/** The single owner account that can hand out and take away access. */
export const OWNER_EMAIL = "mansouralmailscores@gmail.com";
/** Every main-admin (owner-level) account. */
export const OWNER_EMAILS = [OWNER_EMAIL, "11061@dbs.edu.kw"];
export const isOwnerEmail = (email: string | null | undefined) => OWNER_EMAILS.includes((email ?? "").trim().toLowerCase());

export const GRANT_SCOPES = [
  "all", "news", "club_news", "rabta", "tickets", "matches", "voice",
  "teams", "players", "standings", "transfers", "venues", "competitions", "channels", "ai", "chat", "scanner", "notes",
] as const;

export type GrantScope = (typeof GRANT_SCOPES)[number];

async function ownerAdmin(claims: Record<string, unknown> | null | undefined) {
  const email = typeof claims?.email === "string" ? claims.email.toLowerCase() : "";
  if (!isOwnerEmail(email)) throw new Error("Owner access only.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * One steady password per account: worked out from the account id, so the owner
 * can look it up again later and it never changes on its own.
 */
async function accountPassword(userId: string) {
  const words = ["Match", "Goal", "Kick", "Score", "Pitch", "Corner", "Assist", "Keeper"];
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mas-access:${userId}`)));
  const word = words[bytes[0]! % words.length];
  const digits = String(100000 + ((bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) % 900000);
  return `${word}-${digits}-Mas`;
}

type OwnerAdmin = Awaited<ReturnType<typeof ownerAdmin>>;

/** Looks through every account, not just the first page, so an existing email is always found. */
async function findUserByEmail(admin: OwnerAdmin, email: string) {
  for (let page = 1; page <= 50; page += 1) {
    const { data: list, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const found = list.users.find((u) => (u.email ?? "").toLowerCase() === email);
    if (found) return found;
    if (list.users.length < 200) break;
  }
  return null;
}

/**
 * A helper given admin sections is let straight into /admin with their own account
 * password; without this they were asked for the separate admin unlock password,
 * which they do not have.
 */
async function syncAdminEntry(admin: OwnerAdmin, userId: string) {
  const { data: rows } = await admin.from("admin_grants").select("scope").eq("user_id", userId);
  // Ticketing staff open their screens from /admin too; a gate scanner only ever needs /scanner.
  const { data: staff } = await admin.from("ticketing_staff").select("role").eq("user_id", userId);
  if (needsAdminEntry((rows ?? []).map((row) => row.scope)) || (staff ?? []).some((row) => row.role !== "ticket_scanner")) {
    const { error } = await admin.rpc("grant_admin", { _uid: userId });
    if (error) throw new Error(error.message);
    return;
  }
  const { data: main } = await admin.rpc("is_main_admin", { _uid: userId });
  if (!main) await admin.rpc("revoke_admin", { _uid: userId });
}

/** Sends the person a sign-in email so they can get in even without the password. */
async function emailSignInLink(email: string) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return false;
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { error } = await client.auth.resetPasswordForEmail(email);
  return !error;
}


export type ManagedUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  grants: { id: string; scope: GrantScope; teamId: string | null; teamName: string | null; requiresApproval: boolean }[];
  /** Empty means every competition; otherwise only these competitions. */
  competitionIds: string[];
  /** Competitions whose matches this person may not open, add or edit. */
  noMatchCompetitionIds: string[];
};

export const listManagedUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ManagedUser[]> => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const [{ data: grants }, { data: profiles }, { data: teams }, { data: comps }, { data: blocks }] = await Promise.all([
      admin.from("admin_grants").select("id,user_id,scope,team_id,requires_approval"),
      admin.from("profiles").select("id,display_name"),
      admin.from("teams").select("id,name"),
      admin.from("admin_competition_access").select("user_id,competition_id"),
      admin.from("admin_match_blocks").select("user_id,competition_id"),
    ]);
    const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
    const name = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));
    // Built from the people who hold access, so nobody is missed however many accounts exist.
    const holderIds = [...new Set((grants ?? []).map((g) => g.user_id))];
    const holders = (await Promise.all(holderIds.map((id) => admin.auth.admin.getUserById(id)))).flatMap((res) => (res.data.user ? [res.data.user] : []));
    return holders.map((u) => ({
      id: u.id,
      email: u.email ?? null,
      displayName: name.get(u.id) ?? null,
      grants: (grants ?? [])
        .filter((g) => g.user_id === u.id)
        .map((g) => ({
          id: g.id,
          scope: g.scope as GrantScope,
          teamId: g.team_id,
          teamName: g.team_id ? teamName.get(g.team_id) ?? null : null,
          requiresApproval: g.requires_approval,
        })),
      competitionIds: (comps ?? []).filter((c) => c.user_id === u.id).map((c) => c.competition_id),
      noMatchCompetitionIds: (blocks ?? []).filter((c) => c.user_id === u.id).map((c) => c.competition_id),
    }));
  });

/** Replaces the list of competitions one helper may manage. Empty list = every competition. */
async function syncCompetitionAccess(
  admin: Awaited<ReturnType<typeof ownerAdmin>>,
  userId: string,
  competitionIds: string[] | null | undefined,
  ownerId: string,
) {
  if (!competitionIds) return;
  const wanted = [...new Set(competitionIds)];
  await admin.from("admin_competition_access").delete().eq("user_id", userId);
  if (wanted.length === 0) return;
  const { error } = await admin.from("admin_competition_access").insert(
    wanted.map((competition_id) => ({ user_id: userId, competition_id, created_by: ownerId })) as never,
  );
  if (error) throw new Error(error.message);
}

/** Replaces the list of competitions whose matches one helper is kept out of. */
async function syncMatchBlocks(
  admin: Awaited<ReturnType<typeof ownerAdmin>>,
  userId: string,
  competitionIds: string[],
  ownerId: string,
) {
  const wanted = [...new Set(competitionIds)];
  await admin.from("admin_match_blocks").delete().eq("user_id", userId);
  if (wanted.length === 0) return;
  const { error } = await admin.from("admin_match_blocks").insert(
    wanted.map((competition_id) => ({ user_id: userId, competition_id, created_by: ownerId })) as never,
  );
  if (error) throw new Error(error.message);
}

const grantSchema = z.object({
  email: z.string().email(),
  scopes: z.array(z.enum(GRANT_SCOPES)).min(1),
  teamId: z.string().uuid().nullish(),
  competitionIds: z.array(z.string().uuid()).optional(),
  noMatchCompetitionIds: z.array(z.string().uuid()).optional(),
  requiresApproval: z.boolean().default(true),
});

/** Creates the account if it does not exist yet and gives it one scope of access. */
export const addManagedUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => grantSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const email = data.email.trim().toLowerCase();
    let user: { id: string } | null = await findUserByEmail(admin, email);
    if (!user) {
      const created = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (created.error) throw new Error(created.error.message);
      user = created.data.user;
    }
    if (!user) throw new Error("Could not create that account.");
    // Always the same steady password for this account.
    const password = await accountPassword(user.id);
    const updated = await admin.auth.admin.updateUserById(user.id, { password });
    if (updated.error) throw new Error(updated.error.message);
    if (!user) throw new Error("Could not create that account.");
    const teamId = data.teamId ?? null;
    const { error } = await admin.from("admin_grants").upsert(
      data.scopes.map((scope) => ({
        user_id: user!.id,
        scope,
        // Only club-bound areas keep a club; the rest are site-wide.
        team_id: grantTeam(scope, teamId),
        requires_approval: data.requiresApproval,
        created_by: context.userId,
      })),
      { onConflict: "user_id,scope,team_id" },
    );
    if (error) throw new Error(error.message);
    await syncCompetitionAccess(admin, user.id, data.competitionIds ?? [], context.userId);
    await syncMatchBlocks(admin, user.id, data.noMatchCompetitionIds ?? [], context.userId);
    await syncAdminEntry(admin, user.id);
    const emailed = await emailSignInLink(email);
    return { ok: true as const, userId: user.id, password, emailed };
  });


/** Changes what an existing person can reach, without removing and adding them again. */
export const setManagedScopes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      userId: z.string().uuid(),
      scopes: z.array(z.enum(GRANT_SCOPES)).min(1),
      teamId: z.string().uuid().nullish(),
      competitionIds: z.array(z.string().uuid()).optional(),
  noMatchCompetitionIds: z.array(z.string().uuid()).optional(),
      requiresApproval: z.boolean().default(true),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const teamId = data.teamId ?? null;
    const { error } = await admin.from("admin_grants").upsert(
      data.scopes.map((scope) => ({
        user_id: data.userId,
        scope,
        team_id: grantTeam(scope, teamId),
        requires_approval: data.requiresApproval,
        created_by: context.userId,
      })),
      { onConflict: "user_id,scope,team_id" },
    );
    if (error) throw new Error(error.message);
    // Anything the owner unticked goes away, so the list always matches the ticks.
    const { data: rows } = await admin.from("admin_grants").select("id,scope,team_id").eq("user_id", data.userId);
    // Rabta posting is one row per club and is edited from the Rabta section, so it is left alone here.
    const keepRabta = !data.scopes.includes("rabta");
    const stale = (rows ?? []).filter((row) => !(keepRabta && row.scope === "rabta") && !isSelectedGrant(row, data.scopes, teamId)).map((row) => row.id);
    if (stale.length) await admin.from("admin_grants").delete().in("id", stale);
    // Keep the approval setting the same across everything they hold.
    await admin.from("admin_grants").update({ requires_approval: data.requiresApproval }).eq("user_id", data.userId).neq("scope", "rabta");
    await syncCompetitionAccess(admin, data.userId, data.competitionIds ?? [], context.userId);
    await syncMatchBlocks(admin, data.userId, data.noMatchCompetitionIds ?? [], context.userId);
    await syncAdminEntry(admin, data.userId);
    return { ok: true as const };
  });

export const removeManagedGrant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ grantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: row } = await admin.from("admin_grants").select("user_id").eq("id", data.grantId).maybeSingle();
    const { error } = await admin.from("admin_grants").delete().eq("id", data.grantId);
    if (error) throw new Error(error.message);
    if (row?.user_id) await syncAdminEntry(admin, row.user_id);
    return { ok: true as const };
  });

/** Takes away everything a helper was given in Manage (Rabta posting is handled in its own section). */
export const removeManagedUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { error } = await admin.from("admin_grants").delete().eq("user_id", data.userId).neq("scope", "rabta");
    if (error) throw new Error(error.message);
    await admin.from("admin_competition_access").delete().eq("user_id", data.userId);
    await admin.from("admin_match_blocks").delete().eq("user_id", data.userId);
    await syncAdminEntry(admin, data.userId);
    return { ok: true as const };
  });

export const setGrantApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ grantId: z.string().uuid(), requiresApproval: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { error } = await admin.from("admin_grants").update({ requires_approval: data.requiresApproval }).eq("id", data.grantId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Shows the account's steady password again (or sets a custom one the owner types). */
export const resetManagedPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid(), password: z.string().min(8).optional(), email: z.boolean().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const password = data.password ?? (await accountPassword(data.userId));
    const { data: updated, error } = await admin.auth.admin.updateUserById(data.userId, { password });
    if (error) throw new Error(error.message);
    const emailed = data.email && updated.user?.email ? await emailSignInLink(updated.user.email) : false;
    return { ok: true as const, password, emailed };
  });

/** Sends the sign-in email again without changing the one-time password. */
export const resendAccessEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: found, error } = await admin.auth.admin.getUserById(data.userId);
    if (error) throw new Error(error.message);
    const email = found.user?.email;
    if (!email) throw new Error("That account has no email address.");
    const emailed = await emailSignInLink(email);
    return { ok: true as const, emailed };
  });


/** Signs every other account out of every device. The owner's own session stays. */
export const signOutEveryoneElse = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: users, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 });
    if (error) throw new Error(error.message);
    let count = 0;
    for (const user of users.users) {
      if (user.id === context.userId) continue;
      const res = await admin.auth.admin.signOut(user.id, "global").catch(() => null);
      if (!res?.error) count += 1;
    }
    return { ok: true as const, count };
  });

/** Tells the browser what the signed-in account may reach. */
export const myAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const claims = context.claims as Record<string, unknown>;
    const email = typeof claims?.email === "string" ? claims.email.toLowerCase() : "";
    const isOwner = isOwnerEmail(email);
    const [{ data }, { data: comps }, { data: ticketing }, { data: blocks }] = await Promise.all([
      context.supabase.from("admin_grants").select("scope,team_id,requires_approval"),
      context.supabase.from("admin_competition_access").select("competition_id").eq("user_id", context.userId),
      context.supabase.rpc("my_ticketing_permissions"),
      context.supabase.from("admin_match_blocks").select("competition_id").eq("user_id", context.userId),
    ]);
    return {
      isOwner,
      /** What this account's ticketing roles allow, as decided in the database. */
      ticketing: (ticketing ?? []) as string[],
      grants: (data ?? []).map((g) => ({ scope: g.scope as GrantScope, teamId: g.team_id, requiresApproval: g.requires_approval })),
      /** Empty means no restriction. */
      competitionIds: (comps ?? []).map((c) => c.competition_id),
      /** Competitions whose matches are closed to this account. */
      noMatchCompetitionIds: (blocks ?? []).map((c) => c.competition_id),
    };
  });

/* ---------------- Rabta posters ---------------- */

export type RabtaPoster = {
  userId: string;
  email: string | null;
  displayName: string | null;
  /** Empty means every club. */
  teams: { id: string; name: string }[];
  allClubs: boolean;
  requiresApproval: boolean;
};

/** Everyone who may post Rabta posts, with the clubs they post for. */
export const listRabtaPosters = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RabtaPoster[]> => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: grants, error } = await admin.from("admin_grants").select("user_id,team_id,requires_approval").eq("scope", "rabta");
    if (error) throw new Error(error.message);
    const userIds = [...new Set((grants ?? []).map((g) => g.user_id))];
    if (userIds.length === 0) return [];
    const teamIds = [...new Set((grants ?? []).map((g) => g.team_id).filter((id): id is string => Boolean(id)))];
    const [{ data: profiles }, { data: teams }, accounts] = await Promise.all([
      admin.from("profiles").select("id,display_name").in("id", userIds),
      teamIds.length ? admin.from("teams").select("id,name").in("id", teamIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      Promise.all(userIds.map((id) => admin.auth.admin.getUserById(id))),
    ]);
    const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
    const name = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));
    const email = new Map(accounts.map((res, index) => [userIds[index] ?? "", res.data.user?.email ?? null]));
    return userIds.map((userId) => {
      const own = (grants ?? []).filter((g) => g.user_id === userId);
      return {
        userId,
        email: email.get(userId) ?? null,
        displayName: name.get(userId) ?? null,
        teams: own.filter((g) => g.team_id).map((g) => ({ id: g.team_id as string, name: teamName.get(g.team_id as string) ?? "Club" })),
        allClubs: own.some((g) => !g.team_id),
        requiresApproval: own.some((g) => g.requires_approval),
      };
    });
  });

/** Gives an email Rabta posting access for the chosen clubs (none chosen = every club), replacing what it had. */
export const saveRabtaPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      email: z.string().email().optional(),
      userId: z.string().uuid().optional(),
      teamIds: z.array(z.string().uuid()).max(100),
      requiresApproval: z.boolean(),
    }).refine((value) => Boolean(value.email || value.userId), "An email is needed.").parse(input),
  )
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    let userId = data.userId ?? null;
    let password: string | null = null;
    let emailed = false;
    if (!userId) {
      const email = (data.email ?? "").trim().toLowerCase();
      let found: { id: string } | null = null;
      for (let page = 1; page <= 20 && !found; page += 1) {
        const { data: list, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw new Error(error.message);
        found = list.users.find((u) => (u.email ?? "").toLowerCase() === email) ?? null;
        if (list.users.length < 200) break;
      }
      if (!found) {
        // A new account gets its steady password and a sign-in email; existing accounts keep their own password.
        const created = await admin.auth.admin.createUser({ email, email_confirm: true });
        if (created.error || !created.data.user) throw new Error(created.error?.message ?? "Could not create that account.");
        found = created.data.user;
        password = await accountPassword(found.id);
        const updated = await admin.auth.admin.updateUserById(found.id, { password });
        if (updated.error) throw new Error(updated.error.message);
        emailed = await emailSignInLink(email);
      }
      userId = found.id;
    }
    const wanted = [...new Set(data.teamIds)];
    const rows = (wanted.length ? wanted : [null]).map((team_id) => ({
      user_id: userId as string, scope: "rabta", team_id, requires_approval: data.requiresApproval, created_by: context.userId,
    }));
    const { error: upsertError } = await admin.from("admin_grants").upsert(rows, { onConflict: "user_id,scope,team_id" });
    if (upsertError) throw new Error(upsertError.message);
    const { data: existing } = await admin.from("admin_grants").select("id,team_id").eq("user_id", userId).eq("scope", "rabta");
    const stale = (existing ?? []).filter((row) => (wanted.length ? !row.team_id || !wanted.includes(row.team_id) : Boolean(row.team_id))).map((row) => row.id);
    if (stale.length) await admin.from("admin_grants").delete().in("id", stale);
    return { ok: true as const, userId, password, emailed };
  });

/** Takes Rabta posting away from one person; their other access is untouched. */
export const removeRabtaPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { error } = await admin.from("admin_grants").delete().eq("user_id", data.userId).eq("scope", "rabta");
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export type GateScanner = { userId: string; email: string | null; displayName: string | null; addedAt: string | null };

/** Gate staff: accounts whose only job is scanning tickets at /scanner. */
export const listScanners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GateScanner[]> => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: grants, error } = await admin.from("admin_grants").select("user_id,created_at").eq("scope", "scanner").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const userIds = [...new Set((grants ?? []).map((g) => g.user_id))];
    if (userIds.length === 0) return [];
    const [{ data: profiles }, accounts] = await Promise.all([
      admin.from("profiles").select("id,display_name").in("id", userIds),
      Promise.all(userIds.map((id) => admin.auth.admin.getUserById(id))),
    ]);
    const name = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));
    return userIds.map((userId, index) => ({
      userId,
      email: accounts[index]?.data.user?.email ?? null,
      displayName: name.get(userId) ?? null,
      addedAt: (grants ?? []).find((g) => g.user_id === userId)?.created_at ?? null,
    }));
  });

/** Lets an email scan tickets. A new email gets an account and its password; an existing account keeps its own password. */
export const addScanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ email: z.string().trim().email().max(255) }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const email = data.email.toLowerCase();
    let user: { id: string } | null = await findUserByEmail(admin, email);
    let password: string | null = null;
    let emailed = false;
    if (!user) {
      const created = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (created.error || !created.data.user) throw new Error(created.error?.message ?? "Could not create that account.");
      user = created.data.user;
      password = await accountPassword(user.id);
      const updated = await admin.auth.admin.updateUserById(user.id, { password });
      if (updated.error) throw new Error(updated.error.message);
      emailed = await emailSignInLink(email);
    }
    const { data: has } = await admin.from("admin_grants").select("id").eq("user_id", user.id).eq("scope", "scanner").limit(1);
    if (!has?.length) {
      const { error } = await admin.from("admin_grants").insert({ user_id: user.id, scope: "scanner", team_id: null, requires_approval: false, created_by: context.userId });
      if (error) throw new Error(error.message);
    }
    return { ok: true as const, userId: user.id, password, emailed, existed: password === null };
  });

/** Takes scanning away from one person; anything else they were given is untouched. */
export const removeScanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { error } = await admin.from("admin_grants").delete().eq("user_id", data.userId).eq("scope", "scanner");
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });


/* ---------------- Ticketing staff ---------------- */

const TICKETING_ROLE_KEYS = ["ticketing_admin", "stadium_manager", "club_admin", "event_organizer", "finance_manager", "customer_support", "gate_supervisor", "ticket_scanner", "analyst"] as const;
export type TicketingStaffMember = { id: string; userId: string; email: string | null; displayName: string | null; role: string; addedAt: string };

/** Everyone holding a ticketing role. Only the main admin may read or change this list. */
export const listTicketingStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TicketingStaffMember[]> => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: rows, error } = await context.supabase.from("ticketing_staff").select("id,user_id,role,created_at").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const userIds = [...new Set((rows ?? []).map((row) => row.user_id))];
    if (userIds.length === 0) return [];
    const [{ data: profiles }, accounts] = await Promise.all([
      admin.from("profiles").select("id,display_name").in("id", userIds),
      Promise.all(userIds.map((id) => admin.auth.admin.getUserById(id))),
    ]);
    const name = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));
    const email = new Map(userIds.map((id, index) => [id, accounts[index]?.data.user?.email ?? null]));
    return (rows ?? []).map((row) => ({ id: row.id, userId: row.user_id, email: email.get(row.user_id) ?? null, displayName: name.get(row.user_id) ?? null, role: row.role, addedAt: row.created_at }));
  });

/** Gives an email one ticketing role. The row is written as the main admin, so the audit log names him. */
export const addTicketingStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ email: z.string().trim().email().max(255), role: z.enum(TICKETING_ROLE_KEYS) }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const email = data.email.toLowerCase();
    let user: { id: string } | null = await findUserByEmail(admin, email);
    let password: string | null = null;
    let emailed = false;
    if (!user) {
      const created = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (created.error || !created.data.user) throw new Error(created.error?.message ?? "Could not create that account.");
      user = created.data.user;
      password = await accountPassword(user.id);
      const updated = await admin.auth.admin.updateUserById(user.id, { password });
      if (updated.error) throw new Error(updated.error.message);
      emailed = await emailSignInLink(email);
    }
    const { error } = await context.supabase.from("ticketing_staff").insert({ user_id: user.id, role: data.role, created_by: context.userId });
    if (error && error.code !== "23505") throw new Error(error.message);
    await syncAdminEntry(admin, user.id);
    return { ok: true as const, password, emailed };
  });

/** Takes one ticketing role away; other roles and admin sections are untouched. */
export const removeTicketingStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const { data: row } = await context.supabase.from("ticketing_staff").select("user_id").eq("id", data.id).maybeSingle();
    if (!row) return { ok: true as const };
    const { error } = await context.supabase.from("ticketing_staff").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    await syncAdminEntry(admin, row.user_id);
    return { ok: true as const };
  });

export type ChatAdmin = { id: string; name: string; username: string | null };

/** Admins the main admin can message privately in Admin messages → Messages. */
export const listChatAdmins = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ChatAdmin[]> => {
    const admin = await ownerAdmin(context.claims as Record<string, unknown>);
    const [{ data: admins }, { data: noteGrants }] = await Promise.all([
      admin.from("admins").select("user_id"),
      admin.from("admin_grants").select("user_id"),
    ]);
    // Only people who hold access in Manage access; a leftover admin entry alone is not an admin.
    const holders = new Set((noteGrants ?? []).map((r) => r.user_id));
    const ids = [...new Set((admins ?? []).map((r) => r.user_id))].filter((id) => holders.has(id) && id !== context.userId);
    if (ids.length === 0) return [];
    const { data: profiles } = await admin.from("profiles").select("id,display_name,username").in("id", ids);
    const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
    return ids
      .map((id) => {
        const p = byId.get(id);
        return { id, name: p?.display_name?.trim() || p?.username?.trim() || "Admin", username: p?.username ?? null };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });
