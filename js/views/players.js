// All players with league-specific value, projections, luck and trend flags.
import { D } from '../data.js';
import { esc, fmt } from '../format.js';
import { state, update } from '../store.js';
import { valueOf, adpNote, fantasyPoints } from '../value.js';
import { luck, trend } from '../analysis.js';
import { table, plink, teamChip, injBadge, posLabel, ppChip, isPhone } from '../ui.js';
import { committed } from '../roster.js';
import { freeAgents } from '../suggest.js';
import { inSeason, STAT_SETS } from '../season.js';

export function filters(scope, extra = '') {
  const f = state.ui.playerFilter[scope] || {};
  const teams = Object.keys(D.teams).sort();
  return `<div class="filters">
    <input type="search" placeholder="Search player…" value="${esc(f.q || '')}" data-change="filter:${scope}:q" aria-label="Search">
    <select data-change="filter:${scope}:pos" aria-label="Position">${['SK', 'F', 'C', 'LW', 'RW', 'D', 'G'].map(x => `<option value="${x}" ${(f.pos || 'SK') === x ? 'selected' : ''}>${x === 'SK' ? 'All skaters' : x === 'F' ? 'Forwards' : x}</option>`).join('')}</select>
    <select data-change="filter:${scope}:team" aria-label="Team"><option value="">All teams</option>${teams.map(t => `<option ${f.team === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
    ${extra}
  </div>`;
}

export function applyFilter(scope, list) {
  const f = state.ui.playerFilter[scope] || {};
  const pos = f.pos || 'SK';
  const q = (f.q || '').toLowerCase();
  return list.filter(p => (pos === 'SK' ? p.pos !== 'G' : pos === 'F' ? p.pos !== 'G' && p.pos !== 'D' : p.elig.includes(pos))
    && (!f.team || p.team === f.team)
    && (!q || p.name.toLowerCase().includes(q)));
}

export function isGoalieFilter(scope) { return (state.ui.playerFilter[scope]?.pos) === 'G'; }

// Which stats the table shows: this season by default once games are played.
export const statSet = () => (inSeason() && STAT_SETS[state.ui.playerStats] ? state.ui.playerStats : inSeason() ? 'cur' : 'proj');
const perGame = () => !!state.ui.playerPerGame;
const RATIO = new Set(['gp', 'toi', 'svp', 'gaa', 'pm']);
function stat(k, label, name, { d = 0, f } = {}) {
  const set = statSet();
  const pg = perGame() && !RATIO.has(k);
  return { k, label, cls: 'num', title: `${name}, ${STAT_SETS[set].toLowerCase()}${pg ? ', per game' : ''}`,
    get: p => { const s = p[set]; return s?.[k] == null ? null : pg ? (s.gp ? s[k] / s.gp : null) : s[k]; },
    fmt: v => (v == null ? '—' : f ? f(v) : fmt.num(v, pg ? 2 : d)) };
}

export function valueCols() {
  const pts = state.league.format === 'points';
  const src = statSet() === 'proj' ? 'proj' : undefined;
  if (!src) return [
    { k: 'val', label: 'Value', get: p => valueOf(p)?.vorp, fmt: v => fmt.num(v, pts ? 0 : 2), cls: 'num strong', title: 'Value over replacement under your league settings, based on this season (recent games count more) with the preseason projection as a light anchor' },
    { k: 'own', label: 'Own%', get: p => p.own, fmt: v => fmt.num(v, 0), cls: 'num', title: 'Share of ESPN leagues where this player is on a team' },
  ];
  return [
    { k: 'val', label: 'Value', get: p => valueOf(p, src)?.vorp, fmt: v => fmt.num(v, pts ? 0 : 2), cls: 'num strong', title: 'Value over replacement under your league settings' },
    { k: 'adp', label: 'ADP', get: p => p.adp, fmt: v => fmt.num(v, 1), cls: 'num', title: 'ESPN average draft position' },
    { k: 'adpn', label: 'vs ADP', get: p => adpNote(p)?.diff, fmt: (v, p) => { const n = adpNote(p); return n ? `<span class="adp ${n.kind}" title="${esc(n.text)}">${n.kind === 'fair' ? '≈' : fmt.signed(n.diff)}</span>` : ''; }, cls: 'num', title: 'ADP minus your rank. Positive = discount, negative = reach.' },
  ];
}

export const skaterCols = () => [
  stat('g', 'G', 'Goals'), stat('a', 'A', 'Assists'), stat('p', 'P', 'Points'), stat('pm', '+/-', 'Plus/minus', { f: v => fmt.signed(v) }),
  stat('ppp', 'PPP', 'Power-play points'), stat('sog', 'SOG', 'Shots on goal'), stat('hit', 'HIT', 'Hits'), stat('blk', 'BLK', 'Blocked shots'), stat('pim', 'PIM', 'Penalty minutes'),
];
export const goalieCols = () => [
  stat('gs', 'GS', 'Games started'), stat('w', 'W', 'Wins'), stat('svp', 'SV%', 'Save percentage', { f: v => fmt.pct(v, 2) }),
  stat('gaa', 'GAA', 'Goals-against average', { f: v => fmt.num(v, 2) }), stat('so', 'SO', 'Shutouts', { d: statSet() === 'proj' ? 1 : 0 }),
];

const luckOrder = { bad: 0, warn: 1, ok: 2, info: 3, good: 4 };

export function render() {
  const f = state.ui.playerFilter.players || {};
  const flagSel = `<select data-change="filter:players:flag" aria-label="Flags">
    ${[['', 'Any signal'], ['buy', 'Buy-low candidates'], ['sell', 'Sell-high / regression risk'], ['gap', 'Trend vs projection gap'], ['inj', 'Injured'], ['free', 'Probably free'], ['mine', 'My roster']].map(([v, l]) => `<option value="${v}" ${f.flag === v ? 'selected' : ''}>${l}</option>`).join('')}
  </select>`;
  let list = applyFilter('players', D.players);
  if (f.flag === 'buy') list = list.filter(p => luck(p)?.kind === 'good');
  if (f.flag === 'sell') list = list.filter(p => luck(p)?.kind === 'bad');
  if (f.flag === 'gap') list = list.filter(p => (trend(p)?.flags || []).some(x => x.kind === 'bad' || x.kind === 'good'));
  if (f.flag === 'inj') list = list.filter(p => injBadge(p));
  if (f.flag === 'mine') list = list.filter(p => committed().includes(p.id));
  if (f.flag === 'free') { const free = new Set(freeAgents().map(p => p.id)); list = list.filter(p => free.has(p.id)); }
  const set = statSet();
  if (set !== 'proj') list = list.filter(p => p[set] || f.q);   // only players with games in this window, unless searched for
  const g = isGoalieFilter('players');
  const phone = isPhone();   // value goes right after the name on a phone, so it shows without scrolling
  const lineCols = [stat('gp', 'GP', 'Games played'), ...(g ? goalieCols() : [...skaterCols(), stat('toi', 'TOI', 'Average ice time per game', { f: v => fmt.toi(v) })])];
  const fp = p => fantasyPoints(p, p[set]);
  const fpCols = state.league.format !== 'points' ? [] : [
    { k: 'fpg', label: 'FP/G', get: p => (p[set]?.gp ? fp(p) / p[set].gp : null), fmt: v => fmt.num(v, 2), cls: 'num strong', title: `Fantasy points per game in your league, ${STAT_SETS[set].toLowerCase()}` },
    { k: 'fp', label: 'FPts', get: fp, fmt: v => fmt.num(v, 0), cls: 'num', title: `Fantasy points in your league, ${STAT_SETS[set].toLowerCase()}` },
  ];
  const cols = [
    { k: 'rank', label: '#', title: 'Overall rank in your league (skaters and goalies)', get: p => valueOf(p, set === 'proj' ? 'proj' : undefined)?.rank, fmt: v => v ?? '—', cls: 'num muted' },
    { k: 'name', label: 'Player', get: p => p.name, fmt: (v, p) => `${plink(p)} ${injBadge(p)}`, cls: 'stick' },
    ...(phone ? [...valueCols(), ...fpCols] : []),
    { k: 'team', label: 'Team', get: p => p.team, fmt: v => teamChip(v) },
    { k: 'pos', label: 'Pos', get: p => posLabel(p), fmt: (v, p) => `${v} ${ppChip(p.role)}` },
    ...(phone ? [] : [...valueCols(), ...fpCols]),
    ...lineCols,
    { k: 'age', label: 'Age', get: p => p.age, fmt: v => v ?? '—', cls: 'num' },
    { k: 'ht', label: 'Ht', get: p => p.hCm, fmt: (v, p) => fmt.height(p), cls: 'num' },
    { k: 'wt', label: 'Wt', get: p => p.wKg, fmt: (v, p) => fmt.weight(p), cls: 'num' },
    { k: 'luck', label: 'Luck', get: p => luckOrder[luck(p)?.kind] ?? 2, fmt: (v, p) => { const l = luck(p); return l && l.kind !== 'ok' ? `<span class="flag ${l.kind} tiny" title="${esc(l.basis)}">${esc(l.verdict)}</span>` : ''; } },
    { k: 'trend', label: 'Trend gap', get: p => (trend(p)?.flags || []).filter(x => x.kind === 'bad' || x.kind === 'good').length, fmt: (v, p) => (trend(p)?.flags || []).filter(x => x.kind === 'bad' || x.kind === 'good').map(x => `<span class="flag ${x.kind} tiny" title="${esc(x.text)}">${x.kind === 'bad' ? 'Proj > trend' : 'Proj < trend'}</span>`).join('') },
  ];
  return `<div class="view-head"><h1>Players</h1><p class="muted">${set === 'proj' ? `Preseason projections for ${D.meta.season}` : `${STAT_SETS[set]} (${D.meta.season})`}, valued with <b>your</b> league settings (${esc(state.league.format === 'points' ? 'points' : state.league.format === 'roto' ? 'rotisserie' : 'H2H categories')}, ${state.league.teams} teams). Select a player for the full stats dashboard.</p></div>
    ${inSeason() ? `<div class="row wrap statset"><label class="small">Stats <select data-change="players-stats">${Object.entries(STAT_SETS).map(([k, l]) => `<option value="${k}" ${set === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="small"><input type="checkbox" data-change="players-pergame" ${perGame() ? 'checked' : ''}> Per game</label>
      <a class="button sm" href="#pickups">Best pickups →</a></div>` : ''}
    ${filters('players', flagSel)}
    ${table('players', list, cols, { sortKey: 'val', limit: 300 })}`;
}

export function onChange(key, value) {
  const [, scope, field] = key.split(':');
  update(s => { (s.ui.playerFilter[scope] ||= {})[field] = value; });
}
