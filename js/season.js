// This season's play: which stat line to show, and the "now" line that values are based on once games are played.
import { D } from './data.js';

export const inSeason = () => !!D.meta.seasonStarted;
export const isGoalie = p => p.pos === 'G';

const SK = ['g', 'a', 'p', 'ppp', 'shp', 'gwg', 'pm', 'pim', 'sog', 'hit', 'blk', 'fow'];
const GO = ['w', 'l', 'otl', 'so', 'sa', 'sv', 'ga'];
const PRIOR_GAMES = 20;   // the preseason projection counts as this many games

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (ymd, n) => new Date(Date.parse(ymd) + n * 86400000).toISOString().slice(0, 10);

// Games a team plays from date a up to (not including) date b.
export function teamGames(team, a, b) {
  return D.schedule.filter(g => (g.h === team || g.a === team) && g.d >= a && g.d < b).length;
}
export const gamesNext7 = team => teamGames(team, today(), plusDays(today(), 7));

const median = v => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const poisson3 = lam => 1 - Math.exp(-lam) * (1 + lam + lam * lam / 2);   // chance of 3+ goals in a game

// Expected play from here on, as an 82-game line: this season's games, with the last 30 days counted twice,
// steadied by the preseason projection. Players without a projection (rookies) lean on 80% of a typical
// regular's rates instead.
let base = { players: null };
function prepare() {
  if (base.players === D.players) return base;
  const asOf = (D.meta.generated || new Date().toISOString()).slice(0, 10);
  const regulars = g => D.players.filter(p => isGoalie(p) === g && p.cur?.gp >= 10);
  const typical = grp => {
    const ps = regulars(grp === 'G').filter(p => grp === 'G' || (p.pos === 'D') === (grp === 'D'));
    return Object.fromEntries((grp === 'G' ? GO : SK).map(k => [k, 0.8 * median(ps.map(p => (p.cur[k] || 0) / p.cur.gp))]));
  };
  const teams = {};
  for (const t of Object.keys(D.teams)) {
    teams[t] = { played: teamGames(t, '0000', asOf), last30: teamGames(t, plusDays(asOf, -30), asOf), left: teamGames(t, asOf, '9999') };
  }
  base = { players: D.players, typical: { F: typical('F'), D: typical('D'), G: typical('G') }, teams, lines: new Map() };
  return base;
}

function buildNow(p, b) {
  const c = p.cur, m = p.l30, pr = p.proj;
  if (!c && !pr) return null;
  const t = b.teams[p.team] || { played: 0, last30: 0, left: 0 };
  const n = (c?.gp || 0) + (m?.gp || 0) + PRIOR_GAMES;
  const typical = b.typical[isGoalie(p) ? 'G' : p.pos === 'D' ? 'D' : 'F'];
  const rate = k => ((c?.[k] || 0) + (m?.[k] || 0) + PRIOR_GAMES * (pr?.gp ? (pr[k] || 0) / pr.gp : typical[k])) / n;
  const avail = t.left ? Math.max(0.1, 1 - (p.inj?.gamesMissed || 0) / t.left) : 1;
  if (isGoalie(p)) {
    const share = [[0.5, t.played ? (c?.gs || 0) / t.played : null], [0.3, m && t.last30 ? (m.gs || 0) / t.last30 : null], [0.2, (pr?.gs || 0) / 82]].filter(x => x[1] != null);
    const gs = 82 * avail * Math.min(1, share.reduce((s, [w, v]) => s + w * v, 0) / share.reduce((s, [w]) => s + w, 0));
    const out = { gs, gp: gs };
    for (const k of GO) out[k] = rate(k) * gs;
    out.svp = out.sa ? out.sv / out.sa * 100 : null;
    out.gaa = ((c?.gaa || 0) * (c?.gp || 0) + (m?.gaa || 0) * (m?.gp || 0) + PRIOR_GAMES * (pr?.gaa ?? 3.1)) / n;
    return out;
  }
  const gp = 82 * avail;
  const out = { gp };
  for (const k of SK) out[k] = rate(k) * gp;
  out.ht = poisson3(rate('g')) * gp;
  return out;
}

export function nowLine(p) {
  const b = prepare();
  if (!b.lines.has(p.id)) b.lines.set(p.id, buildNow(p, b));
  return b.lines.get(p.id);
}

// A recent window scaled to 82 games, for ranking who is hot. Needs a few games to mean anything.
function recentLine(p) {
  const s = p.l15;
  if (!s || s.gp < (isGoalie(p) ? 2 : 4)) return null;
  const f = isGoalie(p) ? 82 / 7 : 82 / s.gp;   // teams play about 7 games in 15 days
  const out = { ...s };
  for (const k of [...SK, ...GO, 'gs', 'gp']) if (s[k] != null) out[k] = s[k] * f;
  return out;
}

export const VALUE_SRC = () => (inSeason() ? 'now' : 'proj');
export const valueLine = (p, src = VALUE_SRC()) => (src === 'proj' ? p.proj : src === 'l15' ? recentLine(p) : nowLine(p)) || null;

// Stat sets the user can pick in the Players table.
export const STAT_SETS = { cur: 'This season', l30: 'Last 30 days', l15: 'Last 15 days', proj: 'Preseason projection' };
