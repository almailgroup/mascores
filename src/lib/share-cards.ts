import goalIcon from "@/assets/events/goal-white.png";
import logoMarkWhite from "@/assets/logo-mark-dark.png";
const logoMark = { url: logoMarkWhite };
import { portraitSource } from "@/lib/portrait-source";

/**
 * Designed share pictures drawn on a canvas - never a screenshot of the page.
 * Everything is laid out for a 1080px wide square-ish card that looks right in
 * a chat app or on a story.
 */

const FONT = "system-ui, -apple-system, Segoe UI, sans-serif";

function loadImage(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = window.setTimeout(() => { img.src = ""; resolve(null); }, 8000);
    img.onload = () => { window.clearTimeout(timeout); resolve(img); };
    img.onerror = () => { window.clearTimeout(timeout); resolve(null); };
    img.src = url;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  // A dedicated footer keeps every export branded without covering photos or names.
  const output = document.createElement("canvas");
  output.width = canvas.width;
  output.height = canvas.height + 240;
  const ctx = output.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(canvas, 0, 0);
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, canvas.height, output.width, 240);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fillRect(60, canvas.height + 10, output.width - 120, 1);
  const mark = await loadImage(logoMark.url);
  if (mark) crest(ctx, mark, "", output.width - 140, canvas.height + 95, 160);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 34px ${FONT}`;
  ctx.fillText("MaScores", 60, canvas.height + 65);
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText("mascores.live", 60, canvas.height + 108);
  ctx.fillText("Instagram · @mascoreslive", 60, canvas.height + 148);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(60, canvas.height + 178, output.width - 120, 1);
  ctx.textAlign = "center";
  ctx.font = `600 24px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillText("Powered by Mansour Almail", output.width / 2, canvas.height + 216);
  return new Promise((resolve) => output.toBlob((blob) => resolve(blob), "image/png", 0.95));
}

function surface(width: number, height: number, accent: string) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createLinearGradient(0, 0, width, 360);
  glow.addColorStop(0, accent);
  glow.addColorStop(1, "rgba(11,16,32,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, 360);
  return { canvas, ctx };
}


function crest(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, name: string, cx: number, cy: number, size: number) {
  if (img) {
    const scale = Math.min(size / img.width, size / img.height);
    ctx.drawImage(img, cx - (img.width * scale) / 2, cy - (img.height * scale) / 2, img.width * scale, img.height * scale);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${Math.round(size * 0.4)}px ${FONT}`;
  ctx.fillText((name || "?").slice(0, 2).toUpperCase(), cx, cy + 1);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

export type StandingsCardRow = {
  position: number;
  name: string;
  logo?: string | null;
  played: number;
  won?: number; drawn?: number; lost?: number; gf?: number; ga?: number;
  goalDifference: number;
  points: number;
  form?: ("W" | "D" | "L")[];
  highlight?: boolean;
};

export type StandingsCardGroup = { label?: string | null; rows: StandingsCardRow[] };

/** Standings table redrawn as a branded picture. */
export async function drawStandingsCard(input: {
  title: string;
  subtitle?: string | null;
  accent?: string | null;
  groups: StandingsCardGroup[];
  withForm?: boolean;
  withFull?: boolean;
}): Promise<Blob | null> {
  const W = 1080;
  const rowH = 68;
  const groups = input.groups.map((g) => ({ ...g, rows: g.rows }));
  const body = groups.reduce((total, g) => total + (g.label ? 58 : 0) + 54 + g.rows.length * rowH + 28, 0);
  const H = Math.max(760, 250 + body + 90);
  const made = surface(W, H, input.accent || "#1d4ed8");
  if (!made) return null;
  const { canvas, ctx } = made;

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 60px ${FONT}`;
  ctx.fillText(input.title.slice(0, 28), 60, 130);
  if (input.subtitle) {
    ctx.font = `500 32px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(input.subtitle.slice(0, 44), 60, 180);
  }

  const logos = await Promise.all(groups.flatMap((g) => g.rows).map((r) => loadImage(r.logo)));
  let logoIndex = 0;
  let y = 250;

  for (const group of groups) {
    if (group.label) {
      ctx.font = `700 30px ${FONT}`;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.textAlign = "left";
      ctx.fillText(group.label.slice(0, 30), 60, y + 34);
      y += 58;
    }
    // Column headings
    ctx.font = `700 24px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.textAlign = "left";
    ctx.fillText("#", 66, y + 34);
    ctx.fillText("TEAM", 130, y + 34);
    ctx.textAlign = "center";
    if (input.withForm) {
      ctx.fillText("LAST 5", W - 190, y + 34);
    } else if (input.withFull) {
      ["P","W","D","L","GLS","GD","PTS"].forEach((label,i)=>ctx.fillText(label,580+i*65,y+34));
    } else {
      ctx.fillText("P", W - 300, y + 34);
      ctx.fillText("GD", W - 200, y + 34);
      ctx.fillText("PTS", W - 100, y + 34);
    }
    y += 54;

    group.rows.forEach((row, index) => {
      const top = y + index * rowH;
      ctx.fillStyle = row.highlight ? "rgba(255,255,255,0.16)" : index % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.03)";
      roundRect(ctx, 50, top, W - 100, rowH - 10, 18);
      ctx.fill();

      ctx.textAlign = "center";
      ctx.font = `800 26px ${FONT}`;
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillText(String(row.position), 82, top + 39);

      crest(ctx, logos[logoIndex] ?? null, row.name, 140, top + 29, 40);
      logoIndex += 1;

      ctx.textAlign = "left";
      ctx.font = `700 30px ${FONT}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(row.name, 175, top + 39, input.withFull ? 350 : 480);

      if (input.withForm) {
        const results = (row.form ?? []).slice(-5);
        const boxW = 44;
        results.forEach((result, k) => {
          const x = W - 80 - (results.length - k) * (boxW + 6);
          ctx.fillStyle = result === "W" ? "#16a34a" : result === "L" ? "#dc2626" : "rgba(255,255,255,0.35)";
          roundRect(ctx, x, top + 10, boxW, 38, 10);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "center";
          ctx.font = `800 24px ${FONT}`;
          ctx.fillText(result, x + boxW / 2, top + 37);
        });
      } else if (input.withFull) {
        ctx.textAlign="center";ctx.font=`600 24px ${FONT}`;ctx.fillStyle="#ffffff";
        [row.played,row.won??0,row.drawn??0,row.lost??0,`${row.gf??0}:${row.ga??0}`,row.goalDifference,row.points].forEach((value,i)=>ctx.fillText(String(value),580+i*65,top+39,62));
      } else {
        ctx.textAlign = "center";
        ctx.font = `600 28px ${FONT}`;
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fillText(String(row.played), W - 300, top + 39);
        ctx.fillText(`${row.goalDifference > 0 ? "+" : ""}${row.goalDifference}`, W - 200, top + 39);
        ctx.font = `800 30px ${FONT}`;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(String(row.points), W - 100, top + 39);
      }
    });

    y += group.rows.length * rowH + 28;
  }

  return toBlob(canvas);
}

export type LineupCardPlayer = { number?: string | number | null; name: string };

/** Starting eleven drawn on a pitch, with the bench listed underneath. */
export async function drawLineupCard(input: {
  team: string;
  logo?: string | null;
  competition?: string | null;
  formation: string;
  rows: LineupCardPlayer[][];
  bench: LineupCardPlayer[];
  coach?: string | null;
  accent?: string | null;
}): Promise<Blob | null> {
  const W = 1080;
  const benchRows = Math.ceil(Math.min(input.bench.length, 12) / 2);
  const H = 1180 + benchRows * 50 + (input.coach ? 60 : 0);
  const made = surface(W, H, input.accent || "#166534");
  if (!made) return null;
  const { canvas, ctx } = made;

  const logo = await loadImage(input.logo);
  crest(ctx, logo, input.team, 100, 108, 84);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 52px ${FONT}`;
  ctx.fillText(input.team.slice(0, 22), 165, 100);
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillText([input.competition, input.formation].filter(Boolean).join(" · ").slice(0, 44), 165, 146);

  // Pitch
  const px = 60;
  const py = 210;
  const pw = W - 120;
  const ph = 830;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 32);
  ctx.clip();
  for (let i = 0; i < 12; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? "#1b7a3f" : "#17703a";
    ctx.fillRect(px, py + (ph / 12) * i, pw, ph / 12);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(px + 18, py + 18, pw - 36, ph - 36);
  ctx.beginPath();
  ctx.moveTo(px + 18, py + ph / 2);
  ctx.lineTo(px + pw - 18, py + ph / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px + pw / 2, py + ph / 2, 90, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(px + pw / 2 - 150, py + 18, 300, 110);
  ctx.strokeRect(px + pw / 2 - 150, py + ph - 128, 300, 110);
  ctx.restore();

  const lines = input.rows.filter((row) => row.length > 0);
  const slotH = ph / Math.max(lines.length, 1);
  lines.forEach((row, ri) => {
    const cy = py + slotH * ri + slotH / 2;
    row.forEach((player, pi) => {
      const cx = px + (pw / (row.length + 1)) * (pi + 1);
      ctx.beginPath();
      ctx.arc(cx, cy - 18, 34, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText(String(player.number ?? ""), cx, cy - 7);
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText(player.name.slice(0, 14), cx, cy + 42);
    });
  });

  let y = py + ph + 70;
  if (input.coach) {
    ctx.textAlign = "left";
    ctx.font = `600 30px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(`Coach · ${input.coach}`.slice(0, 40), 60, y);
    y += 60;
  }
  if (input.bench.length > 0) {
    ctx.textAlign = "left";
    ctx.font = `800 28px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillText("BENCH", 60, y);
    y += 44;
    input.bench.slice(0, 12).forEach((player, index) => {
      const column = index % 2;
      const rowIndex = Math.floor(index / 2);
      ctx.font = `600 28px ${FONT}`;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(`${player.number ? `${player.number}. ` : ""}${player.name}`.slice(0, 24), 60 + column * (W / 2 - 40), y + rowIndex * 50);
    });
  }

  return toBlob(canvas);
}

export type LeaderboardCardRow = { name: string; sub?: string | null; image?: string | null; value: string };

/** Top-10 statistic leaderboard (goals, assists, ratings, cards) as a branded picture. */
export async function drawLeaderboardCard(input: { title: string; subtitle?: string | null; rows: LeaderboardCardRow[]; accent?: string | null }): Promise<Blob | null> {
  const W = 1080;
  const rowH = 92;
  const rows = input.rows.slice(0, 10);
  const H = Math.max(900, 290 + rows.length * rowH + 110);
  const made = surface(W, H, input.accent || "#1d4ed8");
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 62px ${FONT}`;
  ctx.fillText(input.title.slice(0, 26), 60, 135);
  if (input.subtitle) {
    ctx.font = `500 32px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(input.subtitle.slice(0, 46), 60, 188);
  }
  const images = await Promise.all(rows.map((r) => loadImage(r.image)));
  rows.forEach((row, i) => {
    const top = 250 + i * rowH;
    const leader = i === 0;
    ctx.fillStyle = leader ? "rgba(255,255,255,0.18)" : i % 2 === 0 ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.035)";
    roundRect(ctx, 50, top, W - 100, rowH - 12, 22);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.font = `800 30px ${FONT}`;
    ctx.fillStyle = leader ? "#facc15" : "rgba(255,255,255,0.75)";
    ctx.fillText(String(i + 1), 92, top + 50);
    // round avatar
    const cx = 170, cy = top + 40, r = 30;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fill(); ctx.clip();
    const img = images[i];
    if (img) {
      const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
      ctx.drawImage(img, cx - (img.width * s) / 2, cy - r, img.width * s, img.height * s);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath(); ctx.arc(cx, cy - 8, 11, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy + 26, 22, Math.PI, 0); ctx.fill();
    }
    ctx.restore();
    ctx.textAlign = "left";
    ctx.font = `700 32px ${FONT}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(row.name.slice(0, 24), 220, top + (row.sub ? 38 : 50));
    if (row.sub) {
      ctx.font = `500 24px ${FONT}`;
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.fillText(row.sub.slice(0, 30), 220, top + 68);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = leader ? "#facc15" : "rgba(255,255,255,0.14)";
    roundRect(ctx, W - 190, top + 18, 110, 46, 14);
    ctx.fill();
    ctx.font = `800 30px ${FONT}`;
    ctx.fillStyle = leader ? "#0b1020" : "#ffffff";
    ctx.fillText(row.value, W - 135, top + 52);
  });
  return toBlob(canvas);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, "")}…`;
  return lines;
}

/** News story card: full-bleed cover photo fading into an editorial headline block. */
export async function drawNewsCard(input: { title: string; summary?: string | null; date?: string | null; cover?: string | null; rtl?: boolean }): Promise<Blob | null> {
  const W = 1080, H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const rtl = !!input.rtl;
  ctx.fillStyle = "#070b18";
  ctx.fillRect(0, 0, W, H);
  const img = await loadImage(input.cover);
  const coverH = img ? 800 : 0;
  if (img) {
    // Cover-crop so the photo fills the whole top edge to edge.
    const s = Math.max(W / img.width, coverH / img.height);
    const dw = img.width * s, dh = img.height * s;
    // Clip so tall photos never spill below the fade; bias the crop toward the top where faces usually are.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, coverH);
    ctx.clip();
    ctx.drawImage(img, (W - dw) / 2, Math.max(coverH - dh, (coverH - dh) * 0.3), dw, dh);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, coverH * 0.35, 0, coverH + 4);
    fade.addColorStop(0, "rgba(7,11,24,0)");
    fade.addColorStop(0.7, "rgba(7,11,24,0.82)");
    fade.addColorStop(1, "#070b18");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, coverH + 4);
    const top = ctx.createLinearGradient(0, 0, 0, 200);
    top.addColorStop(0, "rgba(7,11,24,0.55)");
    top.addColorStop(1, "rgba(7,11,24,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 200);
  } else {
    const glow = ctx.createRadialGradient(W * 0.8, 120, 40, W * 0.8, 120, 900);
    glow.addColorStop(0, "rgba(37,99,235,0.55)");
    glow.addColorStop(1, "rgba(7,11,24,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }
  // Brand mark in the top corner.
  const mark = await loadImage(logoMark.url);
  if (mark) crest(ctx, mark, "", rtl ? 110 : W - 110, 100, 96);
  const pad = 72;
  const x = rtl ? W - pad : pad;
  ctx.direction = rtl ? "rtl" : "ltr";
  // Blue NEWS pill.
  const label = rtl ? "أخبار" : "NEWS";
  ctx.font = `800 28px ${FONT}`;
  const lw = ctx.measureText(label).width + 52;
  let y = img ? coverH - 170 : 300;
  const px = rtl ? W - pad - lw : pad;
  ctx.fillStyle = "#2563eb";
  roundRect(ctx, px, y - 44, lw, 60, 30);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText(label, px + lw / 2, y - 3);
  ctx.textAlign = rtl ? "right" : "left";
  y += 100;
  ctx.font = `800 64px ${FONT}`;
  ctx.fillStyle = "#ffffff";
  for (const line of wrapLines(ctx, input.title, W - pad * 2, 3)) { ctx.fillText(line, x, y); y += 78; }
  // Accent rule under the headline.
  y += 6;
  ctx.fillStyle = "#3b82f6";
  ctx.fillRect(rtl ? W - pad - 120 : pad, y - 20, 120, 8);
  if (input.summary) {
    y += 40;
    ctx.font = `500 34px ${FONT}`;
    ctx.fillStyle = "rgba(226,232,255,0.75)";
    const room = Math.max(1, Math.min(4, Math.floor((H - 120 - y) / 50) + 1));
    for (const line of wrapLines(ctx, input.summary, W - pad * 2, room)) { ctx.fillText(line, x, y); y += 50; }
  }
  if (input.date) {
    ctx.font = `600 28px ${FONT}`;
    ctx.fillStyle = "#93c5fd";
    ctx.fillText(input.date, x, H - 60);
  }
  ctx.direction = "ltr";
  ctx.textAlign = "left";
  return toBlob(canvas);
}


/** Both starting elevens on one branded match pitch, using the shared card surface. */
export async function drawMatchLineupsCard(input: {
  competition: string; kickoff: string; accent: string;
  teams: { teamName: string; logo?: string | null; formation: string; coach?: string | null; rows: { name: string; number: string; photo?: string | null }[][]; bench?: { name: string; number: string; photo?: string | null }[] }[];
}): Promise<Blob | null> {
  // Substitutes sit in two columns under the pitch; the card grows to fit them.
  const benchRows = Math.min(14, Math.max(0, ...input.teams.slice(0, 2).map((team) => team.bench?.length ?? 0)));
  const benchH = benchRows ? 110 + benchRows * 46 : 0;
  const W = 1080, H = 1760 + benchH;
  const made = surface(W, H, input.accent);
  if (!made) return null;
  const { canvas, ctx } = made;
  const teams = input.teams.slice(0, 2);
  const players = teams.flatMap((team) => team.rows.flat());
  const [logos, photos, mark] = await Promise.all([
    Promise.all(teams.map((team) => loadImage(team.logo))),
    Promise.all(players.map(async (player) => {
      const source = portraitSource(player.photo);
      const photo = await loadImage(source);
      return photo ?? (source !== player.photo ? await loadImage(player.photo) : null);
    })),
    loadImage(logoMark.url),
  ]);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 60px ${FONT}`;
  ctx.fillText("Starting lineups", 60, 116);
  ctx.font = `500 30px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fillText(input.competition.slice(0, 52), 60, 165);
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText(input.kickoff, 60, 205);
  const px = 60, py = 340, pw = 960, ph = 1220;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 28);
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 ? "#122c30" : "#163438";
    ctx.fillRect(px, py + i * ph / 16, pw, ph / 16);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 3;
  ctx.strokeRect(px + 22, py + 22, pw - 44, ph - 44);
  ctx.beginPath(); ctx.moveTo(px + 22, py + ph / 2); ctx.lineTo(px + pw - 22, py + ph / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, py + ph / 2, 95, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeRect(W / 2 - 160, py + 22, 320, 125);
  ctx.strokeRect(W / 2 - 160, py + ph - 147, 320, 125);
  ctx.restore();
  let photoIndex = 0;
  teams.forEach((team, ti) => {
    const headerY = ti === 0 ? 280 : 1640;
    crest(ctx, logos[ti], team.teamName, 96, headerY, 58);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(team.teamName, 146, headerY + 10, 660);
    ctx.textAlign = "right";
    ctx.font = `700 30px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(team.formation, 1010, headerY + 10);
    const rows = team.rows.filter((row) => row.length);
    rows.forEach((row, ri) => {
      // The source rows run attack to goalkeeper; each goalkeeper faces its own goal.
      const depth = (ri + 0.5) / rows.length;
      const cy = ti === 0 ? py + ph / 2 - depth * (ph / 2 - 36) : py + ph / 2 + depth * (ph / 2 - 36);
      row.forEach((player, pi) => {
        const cx = px + pw * (pi + 0.5) / row.length;
        const photo = photos[photoIndex++];
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy - 10, 36, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = "#26364b"; ctx.fillRect(cx - 36, cy - 46, 72, 72);
        if (photo) {
          const scale = Math.max(72 / photo.width, 72 / photo.height);
          ctx.drawImage(photo, cx - photo.width * scale / 2, cy - 10 - photo.height * scale / 2, photo.width * scale, photo.height * scale);
        } else {
          ctx.textAlign = "center"; ctx.fillStyle = "#ffffff"; ctx.font = `800 26px ${FONT}`;
          ctx.fillText(player.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join(""), cx, cy);
        }
        ctx.restore();
        ctx.beginPath(); ctx.arc(cx, cy - 10, 37, 0, Math.PI * 2);
        ctx.strokeStyle = ti === 0 ? "#60a5fa" : "#4ade80"; ctx.lineWidth = 3; ctx.stroke();
        ctx.textAlign = "center";
        ctx.font = `700 22px ${FONT}`;
        const label = `${player.number}  ${player.name}`;
        const width = Math.min(pw / row.length - 10, ctx.measureText(label).width + 20);
        ctx.fillStyle = "rgba(11,16,32,0.88)";
        roundRect(ctx, cx - width / 2, cy + 33, width, 32, 8); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.fillText(label, cx, cy + 56, width - 12);
      });
    });
  });
  if (benchRows) {
    const top = 1700;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 60, top, 960, benchH - 30, 24); ctx.fill();
    ctx.textAlign = "left"; ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.font = `800 24px ${FONT}`;
    ctx.fillText("SUBSTITUTES", 92, top + 50);
    teams.forEach((team, ti) => {
      const x = ti === 0 ? 92 : 570;
      (team.bench ?? []).slice(0, benchRows).forEach((player, i) => {
        const y = top + 100 + i * 46;
        ctx.fillStyle = ti === 0 ? "#60a5fa" : "#4ade80";
        roundRect(ctx, x, y - 26, 48, 34, 8); ctx.fill();
        ctx.fillStyle = "#0b1020"; ctx.font = `800 20px ${FONT}`; ctx.textAlign = "center";
        ctx.fillText(player.number || "-", x + 24, y - 2);
        ctx.textAlign = "left"; ctx.fillStyle = "#ffffff"; ctx.font = `600 24px ${FONT}`;
        ctx.fillText(player.name, x + 62, y - 1, 380);
      });
    });
  }
  return toBlob(canvas);
}

type CardPlayer = {
  name: string;
  number: string;
  photo?: string | null;
  position?: string | null;
  rating?: number | null;
  marks?: string[];
  sub?: { minute: string; out: string } | null;
};

function drawPersonSilhouette(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.24, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.85, r * 0.68, Math.PI, 0);
  ctx.fill();
}

function ratingBadgeColors(rating: number): { bg: string; fg: string } {
  if (rating >= 8) return { bg: "#2563eb", fg: "#ffffff" };
  if (rating >= 7) return { bg: "#0284c7", fg: "#ffffff" };
  if (rating >= 6) return { bg: "#d97706", fg: "#ffffff" };
  return { bg: "#dc2626", fg: "#ffffff" };
}

/** One club's starting eleven on a full pitch, with coach and substitutes. */
export async function drawTeamLineupCard(input: {
  possibleLineup?: boolean;
  competition: string; kickoff: string; accent: string;
  fixture?: { home: string; away: string };
  team: {
    teamName: string;
    logo?: string | null;
    formation: string;
    coach?: string | null;
    coachPhoto?: string | null;
    avgRating?: number | null;
    rows: CardPlayer[][];
    bench?: CardPlayer[];
  };
}): Promise<Blob | null> {
  const { team } = input;
  const bench = (team.bench ?? []).slice(0, 14);
  const benchLines = Math.ceil(bench.length / 2);
  const benchLineH = bench.some((p) => p.sub) ? 78 : 62;
  const headerH = input.fixture ? 344 : 296;
  const py = headerH + 34;
  const ph = 1180;
  const coachH = team.coach ? 112 : 0;
  const benchH = bench.length ? 92 + benchLines * benchLineH : 0;
  const gapAfterPitch = (coachH || benchH) ? 32 : 0;
  const gapAfterCoach = (coachH && benchH) ? 24 : 0;
  const W = 1080;
  const H = py + ph + gapAfterPitch + coachH + gapAfterCoach + benchH + 56;
  const made = surface(W, H, "#1d4ed8");
  if (!made) return null;
  const { canvas, ctx } = made;

  const topGrad = ctx.createLinearGradient(0, 0, W, headerH);
  topGrad.addColorStop(0, "rgba(37, 99, 235, 0.34)");
  topGrad.addColorStop(0.55, "rgba(15, 23, 42, 0.65)");
  topGrad.addColorStop(1, "rgba(11, 16, 32, 0.95)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, headerH);

  const loadPortrait = async (url?: string | null) => {
    const src = portraitSource(url);
    return (await loadImage(src)) ?? (src !== url ? await loadImage(url) : null);
  };
  const rows = team.rows.filter((r) => r.length);
  const players = rows.flat();
  const [logo, coachImg, ...photos] = await Promise.all([
    loadImage(team.logo),
    team.coach ? loadPortrait(team.coachPhoto) : Promise.resolve(null),
    ...players.map((p) => loadPortrait(p.photo)),
  ]);

  // Editorial header matching Team of the Round
  crest(ctx, logo, team.teamName, 118, 128, 114);
  ctx.textAlign = "left";
  ctx.fillStyle = "#60a5fa";
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(input.possibleLineup ? "POSSIBLE LINEUP" : "STARTING LINEUP", 200, 88);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 48px ${FONT}`;
  ctx.fillText(team.teamName, 200, 142, 560);
  ctx.font = `600 25px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText([input.competition.slice(0, 34), input.kickoff].filter(Boolean).join("  ·  "), 200, 184, 600);

  const ratedStarters = players.map((p) => p.rating).filter((r): r is number => r != null && Number.isFinite(r));
  const avgRating = team.avgRating != null && Number.isFinite(team.avgRating)
    ? team.avgRating
    : (ratedStarters.length ? ratedStarters.reduce((a, b) => a + b, 0) / ratedStarters.length : null);

  if (avgRating != null) {
    const rc = ratingBadgeColors(avgRating);
    ctx.fillStyle = rc.bg;
    roundRect(ctx, W - 250, 76, 186, 60, 18);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = rc.fg;
    ctx.font = `900 29px ${FONT}`;
    ctx.fillText(`AVG ${avgRating.toFixed(2)}`, W - 157, 116);
  }
  const formY = avgRating != null ? 150 : 98;
  ctx.fillStyle = "rgba(37,99,235,0.28)";
  ctx.strokeStyle = "rgba(96,165,250,0.6)";
  ctx.lineWidth = 2;
  roundRect(ctx, W - 250, formY, 186, 56, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(team.formation, W - 157, formY + 38);

  if (input.fixture) {
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 60, 238, W - 120, 64, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText(`${input.fixture.home}   vs   ${input.fixture.away}`, W / 2, 280, W - 160);
  }

  // Blue striped pitch identical to Team of the Round
  const px = 60, pw = 960;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 32);
  ctx.clip();
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? "#0c2f4a" : "#0e3a5c";
    ctx.fillRect(px, py + i * ph / 14, pw, ph / 14);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(px + 24, py + 24, pw - 48, ph - 48);
  ctx.beginPath();
  ctx.moveTo(px + 24, py + ph / 2);
  ctx.lineTo(px + pw - 24, py + ph / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, py + ph / 2, 110, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(W / 2 - 200, py + 24, 400, 200);
  ctx.strokeRect(W / 2 - 200, py + ph - 224, 400, 200);
  ctx.restore();

  // Players in formation rows (attack at top, goalkeeper by goal)
  let k = 0;
  rows.forEach((row, ri) => {
    const cy = py + 150 + (ri / Math.max(1, rows.length - 1)) * (ph - 340);
    row.forEach((player, pi) => {
      const cx = px + pw * (pi + 0.5) / row.length;
      const photo = photos[k++] ?? null;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(cx - 52, cy - 52, 104, 104);
      if (photo) {
        const sc = Math.max(104 / photo.width, 104 / photo.height);
        ctx.drawImage(photo, cx - photo.width * sc / 2, cy - photo.height * sc / 2, photo.width * sc, photo.height * sc);
      } else {
        drawPersonSilhouette(ctx, cx, cy, 52);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, 53, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.stroke();

      if (player.number) {
        ctx.beginPath();
        ctx.arc(cx - 46, cy - 42, 21, 0, Math.PI * 2);
        ctx.fillStyle = "#0b1020";
        ctx.fill();
        ctx.strokeStyle = "#60a5fa";
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `900 20px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(player.number, cx - 46, cy - 35);
      }

      if (player.rating != null && Number.isFinite(player.rating)) {
        const pr = ratingBadgeColors(player.rating);
        ctx.fillStyle = pr.bg;
        roundRect(ctx, cx + 22, cy - 60, 62, 40, 12);
        ctx.fill();
        ctx.fillStyle = pr.fg;
        ctx.font = `900 24px ${FONT}`;
        ctx.textAlign = "center";
        ctx.fillText(player.rating.toFixed(1), cx + 53, cy - 32);
      }

      ctx.font = `700 24px ${FONT}`;
      ctx.textAlign = "center";
      const w = Math.min(pw / row.length - 12, ctx.measureText(player.name).width + 24);
      ctx.fillStyle = "rgba(11,16,32,0.9)";
      roundRect(ctx, cx - w / 2, cy + 62, w, 38, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(player.name, cx, cy + 89, w - 14);
    });
  });

  let sectionY = py + ph + gapAfterPitch;

  // Head Coach card
  if (team.coach) {
    ctx.fillStyle = "rgba(37,99,235,0.14)";
    roundRect(ctx, 60, sectionY, 960, coachH, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(96,165,250,0.34)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const ccx = 122;
    const ccy = sectionY + coachH / 2;
    const cr = 34;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ccx, ccy, cr, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(ccx - cr, ccy - cr, cr * 2, cr * 2);
    if (coachImg) {
      const sc = Math.max((cr * 2) / coachImg.width, (cr * 2) / coachImg.height);
      ctx.drawImage(coachImg, ccx - (coachImg.width * sc) / 2, ccy - (coachImg.height * sc) / 2, coachImg.width * sc, coachImg.height * sc);
    } else {
      drawPersonSilhouette(ctx, ccx, ccy, cr);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(ccx, ccy, cr + 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#60a5fa";
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText("HEAD COACH", 178, sectionY + 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 32px ${FONT}`;
    ctx.fillText(team.coach, 178, sectionY + 84, 800);
    sectionY += coachH + gapAfterCoach;
  }

  // Substitutes & Bench card (black & blue MaScores palette)
  if (bench.length) {
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    roundRect(ctx, 60, sectionY, 960, benchH, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#60a5fa";
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText("SUBSTITUTES & BENCH", 92, sectionY + 50);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(92, sectionY + 66, 896, 1.5);

    bench.forEach((p, i) => {
      const colX = i % 2 === 0 ? 92 : 556;
      const itemY = sectionY + 114 + Math.floor(i / 2) * benchLineH;
      const hasRating = p.rating != null && Number.isFinite(p.rating);
      const nameMaxW = hasRating ? 298 : 368;

      ctx.fillStyle = p.sub ? "#2563eb" : "rgba(255,255,255,0.12)";
      roundRect(ctx, colX, itemY - 26, 48, 36, 10);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 20px ${FONT}`;
      ctx.fillText(p.number || "-", colX + 24, itemY - 1);

      ctx.textAlign = "left";
      ctx.fillStyle = p.sub ? "#93c5fd" : "#ffffff";
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText(p.name, colX + 62, itemY - 2, nameMaxW);
      if (p.sub) {
        ctx.fillStyle = "rgba(255,255,255,0.58)";
        ctx.font = `500 19px ${FONT}`;
        ctx.fillText(`${p.sub.minute}${p.sub.out ? ` · for ${p.sub.out}` : ""}`, colX + 62, itemY + 24, nameMaxW);
      }
      if (hasRating && p.rating != null) {
        const pr = ratingBadgeColors(p.rating);
        const rx = colX + 372;
        ctx.fillStyle = pr.bg;
        roundRect(ctx, rx, itemY - 24, 58, 34, 9);
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = pr.fg;
        ctx.font = `900 20px ${FONT}`;
        ctx.fillText(p.rating.toFixed(1), rx + 29, itemY);
      }
    });
  }
  return toBlob(canvas);
}

/** Separate editorial List-view lineup photo card (black & blue MaScores styling). */
export async function drawTeamLineupListCard(input: {
  possibleLineup?: boolean;
  competition: string;
  kickoff: string;
  accent: string;
  fixture?: { home: string; away: string };
  team: {
    teamName: string;
    logo?: string | null;
    formation: string;
    coach?: string | null;
    avgRating?: number | null;
    rows: CardPlayer[][];
    startersList?: CardPlayer[];
    bench?: CardPlayer[];
  };
}): Promise<Blob | null> {
  const { team } = input;
  const starters = (team.startersList && team.startersList.length > 0 ? team.startersList : team.rows.flat()).slice(0, 11);
  const bench = (team.bench ?? []).slice(0, 14);
  const rowH = 82;
  const headerH = input.fixture ? 345 : 300;
  const startersH = 74 + starters.length * rowH;
  const coachH = team.coach ? 86 : 0;
  const benchRows = Math.ceil(bench.length / 2);
  const benchLineH = bench.some((p) => p.sub) ? 74 : 58;
  const benchH = bench.length ? 86 + benchRows * benchLineH : 0;
  const W = 1080;
  const H = headerH + startersH + coachH + benchH + 54;

  const made = surface(W, H, "#1d4ed8");
  if (!made) return null;
  const { canvas, ctx } = made;

  // Subtle royal-blue editorial glow band across top
  const topGrad = ctx.createLinearGradient(0, 0, W, headerH);
  topGrad.addColorStop(0, "rgba(37, 99, 235, 0.34)");
  topGrad.addColorStop(0.55, "rgba(15, 23, 42, 0.65)");
  topGrad.addColorStop(1, "rgba(11, 16, 32, 0.95)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, headerH);

  const [logo, ...photos] = await Promise.all([
    loadImage(team.logo),
    ...starters.map(async (p) => {
      const src = portraitSource(p.photo);
      return (await loadImage(src)) ?? (src !== p.photo ? await loadImage(p.photo) : null);
    }),
  ]);

  // Header identity
  crest(ctx, logo, team.teamName, 118, 126, 116);
  ctx.textAlign = "left";
  ctx.fillStyle = "#60a5fa";
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(input.possibleLineup ? "POSSIBLE LINEUP · LIST VIEW" : "MATCHDAY LINEUP · LIST VIEW", 200, 86);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 48px ${FONT}`;
  ctx.fillText(team.teamName, 200, 140, 560);
  ctx.font = `600 25px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText([input.competition.slice(0, 34), input.kickoff].filter(Boolean).join("  ·  "), 200, 182, 620);

  // Formation + Avg Rating pills on right
  ctx.fillStyle = "rgba(37,99,235,0.28)";
  ctx.strokeStyle = "rgba(96,165,250,0.6)";
  ctx.lineWidth = 2;
  roundRect(ctx, W - 210, 78, 150, 54, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(team.formation, W - 135, 116);

  if (team.avgRating != null && Number.isFinite(team.avgRating)) {
    const rc = ratingBadgeColors(team.avgRating);
    ctx.fillStyle = rc.bg;
    roundRect(ctx, W - 210, 144, 150, 44, 14);
    ctx.fill();
    ctx.fillStyle = rc.fg;
    ctx.font = `800 23px ${FONT}`;
    ctx.fillText(`AVG ${team.avgRating.toFixed(1)}`, W - 135, 174);
  }

  if (input.fixture) {
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 56, 232, W - 112, 66, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 28px ${FONT}`;
    ctx.fillText(`${input.fixture.home}   vs   ${input.fixture.away}`, W / 2, 275, W - 160);
  }

  // Starting XI Card Panel
  let y = headerH;
  ctx.fillStyle = "rgba(255,255,255,0.045)";
  roundRect(ctx, 56, y, W - 112, startersH, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#60a5fa";
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(`STARTING XI  (${starters.length})`, 88, y + 46);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(88, y + 62, W - 176, 1.5);

  starters.forEach((player, i) => {
    const rowTop = y + 72 + i * rowH;
    if (i % 2 === 1) {
      ctx.fillStyle = "rgba(255,255,255,0.025)";
      ctx.fillRect(68, rowTop, W - 136, rowH);
    }
    if (i > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fillRect(88, rowTop, W - 176, 1);
    }

    const midY = rowTop + rowH / 2;
    // Shirt number pill
    ctx.fillStyle = "rgba(37,99,235,0.22)";
    roundRect(ctx, 88, midY - 22, 56, 44, 12);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#93c5fd";
    ctx.font = `900 24px ${FONT}`;
    ctx.fillText(player.number || "-", 116, midY + 9);

    // Circular portrait or person silhouette
    const cx = 192;
    const r = 28;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, midY, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fill();
    ctx.clip();
    const photo = photos[i];
    if (photo) {
      const sc = Math.max((r * 2) / photo.width, (r * 2) / photo.height);
      ctx.drawImage(photo, cx - (photo.width * sc) / 2, midY - (photo.height * sc) / 2, photo.width * sc, photo.height * sc);
    } else {
      drawPersonSilhouette(ctx, cx, midY, r);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, midY, r + 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Name + position stacked on the left so the right columns stay aligned
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(player.name, 240, midY - 2, 470);
    if (player.position) {
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = `700 19px ${FONT}`;
      ctx.fillText(player.position.slice(0, 22), 240, midY + 26, 470);
    }

    // Fixed right columns: marks band, then the rating column at a constant x
    const RATING_W = 74;
    const ratingX = W - 88 - RATING_W;
    // No dash column at all until at least one player in the list has a rating.
    const anyRating = starters.some((p) => p.rating != null && Number.isFinite(p.rating));
    let rightX = anyRating ? ratingX - 16 : W - 88;

    if (player.rating != null && Number.isFinite(player.rating)) {
      const rc = ratingBadgeColors(player.rating);
      ctx.fillStyle = rc.bg;
      roundRect(ctx, ratingX, midY - 20, RATING_W, 40, 11);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = rc.fg;
      ctx.font = `900 23px ${FONT}`;
      ctx.fillText(player.rating.toFixed(1), ratingX + RATING_W / 2, midY + 8);
    } else if (anyRating) {
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      roundRect(ctx, ratingX, midY - 20, RATING_W, 40, 11);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.font = `900 21px ${FONT}`;
      ctx.fillText("—", ratingX + RATING_W / 2, midY + 8);
    }

    const marks = player.marks ?? [];
    if (marks.length > 0) {
      const goals = marks.filter((m) => /goal/.test(m) && m !== "own_goal").length;
      const hasYellow = marks.some((m) => /yellow/.test(m));
      const hasRed = marks.some((m) => /red/.test(m));
      const hasSub = marks.some((m) => /sub/.test(m));
      if (hasRed) {
        ctx.fillStyle = "#ef4444";
        roundRect(ctx, rightX - 18, midY - 13, 18, 26, 4);
        ctx.fill();
        rightX -= 28;
      } else if (hasYellow) {
        ctx.fillStyle = "#facc15";
        roundRect(ctx, rightX - 18, midY - 13, 18, 26, 4);
        ctx.fill();
        rightX -= 28;
      }
      if (hasSub) {
        ctx.fillStyle = "rgba(56,189,248,0.22)";
        roundRect(ctx, rightX - 54, midY - 15, 54, 30, 8);
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = "#38bdf8";
        ctx.font = `800 17px ${FONT}`;
        ctx.fillText("SUB", rightX - 27, midY + 6);
        rightX -= 64;
      }
      if (goals > 0) {
        ctx.fillStyle = "#2563eb";
        roundRect(ctx, rightX - 60, midY - 16, 60, 32, 10);
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffffff";
        ctx.font = `800 18px ${FONT}`;
        ctx.fillText(goals > 1 ? `G×${goals}` : "GOAL", rightX - 30, midY + 6);
      }
    }
  });

  y += startersH + 22;

  if (team.coach) {
    ctx.fillStyle = "rgba(37,99,235,0.14)";
    roundRect(ctx, 56, y, W - 112, 66, 20);
    ctx.fill();
    ctx.strokeStyle = "rgba(96,165,250,0.32)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = "#60a5fa";
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText("HEAD COACH", 88, y + 41);
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 27px ${FONT}`;
    ctx.fillText(team.coach, 250, y + 42, 740);
    y += coachH;
  }

  if (bench.length > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    roundRect(ctx, 56, y, W - 112, benchH, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#60a5fa";
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText("SUBSTITUTES & BENCH", 88, y + 48);

    bench.forEach((p, i) => {
      const colX = i % 2 === 0 ? 88 : 556;
      const itemY = y + 96 + Math.floor(i / 2) * benchLineH;
      ctx.fillStyle = p.sub ? "#2563eb" : "rgba(255,255,255,0.12)";
      roundRect(ctx, colX, itemY - 26, 48, 36, 10);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 20px ${FONT}`;
      ctx.fillText(p.number || "-", colX + 24, itemY - 1);
      ctx.textAlign = "left";
      ctx.fillStyle = p.sub ? "#93c5fd" : "#ffffff";
      ctx.font = `700 24px ${FONT}`;
      ctx.fillText(p.name, colX + 62, itemY - 3, 370);
      if (p.sub) {
        ctx.fillStyle = "rgba(255,255,255,0.58)";
        ctx.font = `500 19px ${FONT}`;
        ctx.fillText(`${p.sub.minute}${p.sub.out ? ` · for ${p.sub.out}` : ""}`, colX + 62, itemY + 23, 370);
      }
    });
  }

  return toBlob(canvas);
}

/** Full-time (or live) result card: crests, big score, scorers and branding. */
export async function drawResultCard(input: {
  competition: string; kickoff: string; status: string; accent: string; accentAway: string;
  home: { name: string; logo?: string | null }; away: { name: string; logo?: string | null };
  homeScore: string; awayScore: string;
  homeScorers: { name: string; minute: string }[]; awayScorers: { name: string; minute: string }[];
}): Promise<Blob | null> {
  const W = 1080, H = 1350;
  const made = surface(W, H, input.accent);
  if (!made) return null;
  const { canvas, ctx } = made;
  const glow = ctx.createRadialGradient(W, 0, 40, W, 0, 900);
  glow.addColorStop(0, input.accentAway); glow.addColorStop(1, "rgba(11,16,32,0)");
  ctx.fillStyle = glow; ctx.globalAlpha = 0.6; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
  const [hl, al, mark, goalImg] = await Promise.all([loadImage(input.home.logo), loadImage(input.away.logo), loadImage(logoMark.url), loadImage(goalIcon)]);

  ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.font = `700 32px ${FONT}`;
  ctx.fillText(input.competition.slice(0, 48).toUpperCase(), W / 2, 110);
  ctx.font = `500 26px ${FONT}`; ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.fillText(input.kickoff, W / 2, 152);

  ctx.fillStyle = "rgba(255,255,255,0.08)"; roundRect(ctx, 60, 210, 960, 560, 40); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 2; ctx.stroke();
  const plate = (img: HTMLImageElement | null, name: string, cx: number) => {
    ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.beginPath(); ctx.arc(cx, 400, 112, 0, Math.PI * 2); ctx.fill();
    crest(ctx, img, name, cx, 400, 150);
    ctx.fillStyle = "#ffffff"; ctx.font = `800 36px ${FONT}`; ctx.textAlign = "center";
    ctx.fillText(name.slice(0, 20), cx, 570, 340);
  };
  plate(hl, input.home.name, 250); plate(al, input.away.name, W - 250);
  ctx.fillStyle = "#ffffff"; ctx.font = `900 132px ${FONT}`; ctx.textAlign = "center";
  ctx.fillText(input.homeScore === "" ? "VS" : `${input.homeScore}-${input.awayScore}`, W / 2, 445);
  ctx.font = `800 26px ${FONT}`; const sw = ctx.measureText(input.status.toUpperCase()).width + 48;
  ctx.fillStyle = input.accent; roundRect(ctx, W / 2 - sw / 2, 640, sw, 52, 26); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.fillText(input.status.toUpperCase(), W / 2, 675);

  const list = (items: { name: string; minute: string }[], x: number, align: CanvasTextAlign) => {
    ctx.textAlign = align; ctx.font = `600 30px ${FONT}`;
    items.slice(0, 9).forEach((s, i) => { ctx.fillStyle = "#ffffff"; ctx.fillText(`${s.name}  ${s.minute}`, x, 870 + i * 52, 430); });
  };
  if (input.homeScorers.length || input.awayScorers.length) {
    ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = `800 22px ${FONT}`; ctx.fillText("GOALS", W / 2 + 20, 820);
    if (goalImg) crest(ctx, goalImg, "", W / 2 - 52, 812, 34);
    ctx.fillStyle = "rgba(255,255,255,0.15)"; ctx.fillRect(W / 2 - 1, 845, 2, 460);
    list(input.homeScorers, W / 2 - 40, "right"); list(input.awayScorers, W / 2 + 40, "left");
  }
  return toBlob(canvas);
}

/** Portrait and verified profile facts, through the shared branded export footer. */
export async function drawPlayerCard(input: { name: string; photo?: string | null; club?: string | null; clubLogo?: string | null; shirt?: string; position?: string; facts: { label: string; value: string }[]; rtl?: boolean }): Promise<Blob | null> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1110;
  const ctx = canvas.getContext("2d"); if (!ctx) return null;
  const css = getComputedStyle(document.documentElement);
  const token = (role: string) => css.getPropertyValue(`--player-export-${role}`).trim();
  const paper = token("paper"), ink = token("ink"), muted = token("muted"), panel = token("panel"), accent = token("accent");
  const rtl = Boolean(input.rtl);
  ctx.fillStyle = paper; ctx.fillRect(0, 0, 1080, 1110);
  // A fixed editorial grid preserves the original portrait, rather than inventing a cut-out.
  const text = (value: string, x: number, y: number, size: number, weight: number, color: string, max: number, align: CanvasTextAlign = rtl ? "right" : "left") => {
    ctx.direction = rtl ? "rtl" : "ltr"; ctx.textAlign = align; ctx.fillStyle = color;
    let fitted = size; ctx.font = `${weight} ${fitted}px ${FONT}`;
    while (ctx.measureText(value).width > max && fitted > 20) { fitted -= 1; ctx.font = `${weight} ${fitted}px ${FONT}`; }
    ctx.fillText(value, x, y, max);
  };
  ctx.fillStyle = ink; ctx.fillRect(0, 0, 1080, 14);
  ctx.fillStyle = accent; ctx.fillRect(rtl ? 920 : 64, 56, 96, 8);
  text(rtl ? "ملف اللاعب" : "PLAYER PROFILE", rtl ? 1016 : 64, 113, 25, 800, ink, 660);
  text("MaScores / Football", rtl ? 64 : 1016, 113, 22, 600, muted, 300, rtl ? "left" : "right");
  const portraitX = rtl ? 426 : 64, sideX = rtl ? 64 : 690;
  const source = portraitSource(input.photo);
  const [photo, logo] = await Promise.all([
    loadImage(source).then(image => image ?? loadImage(input.photo)), loadImage(input.clubLogo),
  ]);
  if (photo) {
    const scale = Math.min(590 / photo.width, 490 / photo.height);
    ctx.drawImage(photo, portraitX + (590 - photo.width * scale) / 2, 154 + (490 - photo.height * scale) / 2, photo.width * scale, photo.height * scale);
  } else {
    ctx.fillStyle = panel; ctx.fillRect(portraitX, 154, 590, 490);
    // The same person-symbol convention as the player page; never initials or a fictional face.
    ctx.fillStyle = muted; ctx.beginPath(); ctx.arc(portraitX + 295, 332, 64, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(portraitX + 295, 520, 125, 100, 0, Math.PI, 0); ctx.fill();
  }
  ctx.fillStyle = ink; ctx.fillRect(sideX, 154, 326, 490);
  ctx.fillStyle = accent; ctx.fillRect(sideX, 154, 326, 12);
  text(rtl ? "رقم القميص" : "SQUAD NUMBER", sideX + 163, 222, 22, 600, paper, 282, "center");
  text(input.shirt ?? "—", sideX + 163, 402, 166, 900, accent, 282, "center");
  ctx.fillStyle = muted; ctx.fillRect(sideX + 30, 454, 266, 1);
  text(input.position ?? "—", sideX + 163, 507, 32, 700, paper, 266, "center");
  if (logo) crest(ctx, logo, "", sideX + 163, 579, 76);
  const anchor = rtl ? 1016 : 64;
  // Names can use two full lines without compressing or cutting off a long surname.
  const words = input.name.split(/\s+/); const lines: string[] = []; let line = "";
  ctx.font = `900 66px ${FONT}`;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > 952 && line && lines.length === 0) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  lines.forEach((value, i) => text(value, anchor, 735 + i * 76, 66, 900, ink, 952));
  const clubY = lines.length > 1 ? 859 : 790;
  text(input.club ?? "", anchor, clubY, 28, 600, muted, 952);
  const gridY = lines.length > 1 ? 893 : 835;
  input.facts.slice(0, 6).forEach((fact, i) => {
    const col = rtl ? 2 - i % 3 : i % 3, x = 64 + col * 326, y = gridY + Math.floor(i / 3) * 100;
    ctx.fillStyle = panel; ctx.fillRect(x, y, 300, 2);
    const factX = rtl ? x + 290 : x;
    text(fact.label, factX, y + 33, 21, 500, muted, 290);
    text(fact.value, factX, y + 77, 33, 800, ink, 290);
  });
  return toBlob(canvas);
}

/** Team of the Round: the eleven players laid out in their formation on a pitch. */
export async function drawRoundTeamCard(input: {
  competition: string;
  roundLabel: string;
  formation?: string | null;
  players: { name: string; photo?: string | null; rating: number; position: string; teamName: string; teamLogo?: string | null }[];
}): Promise<Blob | null> {
  const players = input.players.slice(0, 11);
  if (players.length === 0) return null;
  const W = 1080;
  const headerH = 300;
  const py = headerH + 40;
  const ph = 1180;
  const H = py + ph + 60;
  const made = surface(W, H, "#1d4ed8");
  if (!made) return null;
  const { canvas, ctx } = made;

  const topGrad = ctx.createLinearGradient(0, 0, W, headerH);
  topGrad.addColorStop(0, "rgba(37, 99, 235, 0.34)");
  topGrad.addColorStop(0.55, "rgba(15, 23, 42, 0.65)");
  topGrad.addColorStop(1, "rgba(11, 16, 32, 0.95)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, headerH);

  const [photos, logos] = await Promise.all([
    Promise.all(players.map(async (p) => {
      const src = portraitSource(p.photo);
      return (await loadImage(src)) ?? (src !== p.photo ? await loadImage(p.photo) : null);
    })),
    Promise.all(players.map((p) => loadImage(p.teamLogo))),
  ]);

  ctx.textAlign = "left";
  ctx.fillStyle = "#60a5fa";
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText("TEAM OF THE ROUND", 64, 96);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 48px ${FONT}`;
  ctx.fillText(input.roundLabel, 64, 152, 620);
  ctx.font = `600 25px ${FONT}`;
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText(input.competition.slice(0, 44), 64, 196, 640);

  const avg = players.reduce((a, p) => a + p.rating, 0) / players.length;
  const rc = ratingBadgeColors(avg);
  ctx.fillStyle = rc.bg;
  roundRect(ctx, W - 250, 92, 186, 62, 18);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = rc.fg;
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(`AVG ${avg.toFixed(2)}`, W - 157, 133);
  if (input.formation) {
    ctx.fillStyle = "rgba(37,99,235,0.28)";
    ctx.strokeStyle = "rgba(96,165,250,0.6)";
    ctx.lineWidth = 2;
    roundRect(ctx, W - 250, 168, 186, 56, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText(input.formation, W - 157, 204);
  }

  const px = 60, pw = 960;
  ctx.save();
  roundRect(ctx, px, py, pw, ph, 32);
  ctx.clip();
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? "#0c2f4a" : "#0e3a5c";
    ctx.fillRect(px, py + i * ph / 14, pw, ph / 14);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 4;
  ctx.strokeRect(px + 24, py + 24, pw - 48, ph - 48);
  ctx.beginPath();
  ctx.moveTo(px + 24, py + ph / 2);
  ctx.lineTo(px + pw - 24, py + ph / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, py + ph / 2, 110, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(W / 2 - 200, py + 24, 400, 200);
  ctx.strokeRect(W / 2 - 200, py + ph - 224, 400, 200);
  ctx.restore();

  const order = ["Forward", "Midfielder", "Defender", "Goalkeeper"];
  const rows = order.map(pos => players.filter(p => p.position === pos)).filter(r => r.length);
  const indexOf = new Map(players.map((p, i) => [p, i]));
  rows.forEach((row, ri) => {
    const cy = py + 150 + (ri / Math.max(1, rows.length - 1)) * (ph - 340);
    row.forEach((player, pi) => {
      const cx = px + pw * (pi + 0.5) / row.length;
      const idx = indexOf.get(player) ?? 0;
      const photo = photos[idx];
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(cx - 52, cy - 52, 104, 104);
      if (photo) {
        const sc = Math.max(104 / photo.width, 104 / photo.height);
        ctx.drawImage(photo, cx - photo.width * sc / 2, cy - photo.height * sc / 2, photo.width * sc, photo.height * sc);
      } else {
        drawPersonSilhouette(ctx, cx, cy, 52);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, 53, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.stroke();

      crest(ctx, logos[idx], player.teamName, cx - 46, cy - 42, 40);

      const pr = ratingBadgeColors(player.rating);
      ctx.fillStyle = pr.bg;
      roundRect(ctx, cx + 22, cy - 60, 62, 40, 12);
      ctx.fill();
      ctx.fillStyle = pr.fg;
      ctx.font = `900 24px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(player.rating.toFixed(1), cx + 53, cy - 32);

      ctx.font = `700 24px ${FONT}`;
      const w = Math.min(pw / row.length - 12, ctx.measureText(player.name).width + 24);
      ctx.fillStyle = "rgba(11,16,32,0.9)";
      roundRect(ctx, cx - w / 2, cy + 62, w, 38, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(player.name, cx, cy + 89, w - 14);
    });
  });

  return toBlob(canvas);
}
