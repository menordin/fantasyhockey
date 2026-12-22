// Pickups: the best players who are probably free in your league, ranked by how they play this season.
import { D } from '../data.js';
import { esc, fmt } from '../format.js';
import { state, update, CATS } from '../store.js';
import { valueOf, fantasyPoints } from '../value.js';
import { luck, injuryInfo } from '../analysis.js';
import { plink, teamChip, injBadge, posLabel, catFmt } from '../ui.js';
import { freePool, sharesSlot } from '../suggest.js';
import { committed, sandbox } from '../roster.js';
import { usable, isForward } from '../slots.js';
import { gamesNext7, inSeason, isGoalie } from '../season.js';

const PAGE = 20;
const val = p => valueOf(p)?.vorp ?? -99;
const hot = p => valueOf(p, 'l15')?.vorp ?? -99;
const SORTS = {
  best: ['Best overall', val],
  hot: ['Hottest last 15 days', hot],
  games: ['Most games next 7 days', p => gamesNext7(p.team) * 1000 + val(p)],
  added: ['Being added most', p => p.ownChg ?? -99],
};
const OWN = [['25', 'in over 25% of leagues'], ['50', 'in over 50% of leagues'], ['75', 'in over 75% of leagues'], ['100', 'no one']];

const espnKnown = () => !!(state.espn.lastSync && state.espn.owned?.length);
// With real rosters from ESPN there is nothing to guess; otherwise widely rostered players are assumed taken.
const maxOwn = () => +(state.ui.pickOwn ?? (espnKnown() ? 100 : 50));

const points = () => state.league.format === 'points';
const fpg = (p, s) => (s?.gp ? fantasyPoints(p, s) / s.gp : null);

function statTable(p) {
  const L = state.league, g = isGoalie(p);
  const scored = CATS.filter(c => (c.grp === 'G') === g && c.key !== 'ht' && (L.format === 'points' ? L.cats[c.key].pts : L.cats[c.key].on && L.cats[c.key].w));
  const rows = [['Season', p.cur], ['30 days', p.l30], ['15 days', p.l15]].filter(r => r[1]);
  return `<div class="tablewrap"><table class="grid compact picks"><thead><tr><th></th><th class="num">GP</th>${points() ? '<th class="num" title="Fantasy points per game in your league">FP/G</th>' : ''}${scored.map(c => `<th class="num" title="${esc(c.name)}">${c.label}</th>`).join('')}${g ? '' : '<th class="num" title="Average ice time per game">TOI</th>'}</tr></thead>
    <tbody>${rows.map(([l, s]) => `<tr><th>${l}</th><td class="num">${fmt.num(s.gp)}</td>${points() ? `<td class="num strong">${fmt.num(fpg(p, s), 1)}</td>` : ''}${scored.map(c => `<td class="num">${catFmt(c.key, s[c.key])}</td>`).join('')}${g ? '' : `<td class="num">${fmt.toi(s.toi)}</td>`}</tr>`).join('')}</tbody></table></div>`;
}

function reasons(p, mine) {
  const out = [];
  const c = p.cur, r = p.l15, inj = injuryInfo(p), g = isGoalie(p);
  if (inj) out.push(['bad', `${inj.label}${inj.ret ? `, expected back ${fmt.day(inj.ret)} (~${inj.games} games)` : ', no return date'}.`]);
  if (!g && c?.gp >= 10 && r?.gp >= 4) {
    const now = points() ? fpg(p, r) : r.p / r.gp, before = points() ? fpg(p, c) : c.p / c.gp;
    if (now >= before * 1.4 && r.p >= 4) out.push(['good', `Hot: ${r.p} points in the last ${r.gp} games.`]);
    else if (now <= before * 0.6 && c.p / c.gp >= 0.4) out.push(['warn', `Cooling off: ${r.p} point${r.p === 1 ? '' : 's'} in the last ${r.gp} games.`]);
    if (r.toi - c.toi >= 1.5) out.push(['good', `Ice time is up ${fmt.num(r.toi - c.toi, 1)} minutes a game.`]);
    else if (r.toi - c.toi <= -1.5) out.push(['warn', `Ice time is down ${fmt.num(c.toi - r.toi, 1)} minutes a game.`]);
  }
  if (!g && c?.pptoi >= 2) out.push(['good', `Big power-play role: ${fmt.toi(c.pptoi)} a game.`]);
  if (g && points() && c?.gp >= 8 && r?.gp >= 3 && Math.abs(fpg(p, r) - fpg(p, c)) >= 1) out.push(fpg(p, r) > fpg(p, c) ? ['good', `Hot: ${fmt.num(fpg(p, r), 1)} fantasy points a game lately, ${fmt.num(fpg(p, c), 1)} on the season.`] : ['warn', `Cooling off: ${fmt.num(fpg(p, r), 1)} fantasy points a game lately, ${fmt.num(fpg(p, c), 1)} on the season.`]);
  if (g && r?.gs) out.push([r.gs >= 4 ? 'good' : 'info', `Started ${r.gs} game${r.gs === 1 ? '' : 's'} in the last 15 days.`]);
  const n = gamesNext7(p.team);
  if (n >= 4 || n <= 2) out.push([n >= 4 ? 'good' : 'warn', `${n} game${n === 1 ? '' : 's'} in the next 7 days.`]);
  if (p.ownChg >= 1) out.push(['good', `Other managers are adding this player: +${fmt.num(p.ownChg, 1)} points in ESPN ownership.`]);
  const lk = luck(p);
  if (c?.gp >= 15 && lk?.kind === 'bad') out.push(['warn', 'Running lucky compared with career numbers. May cool off.']);
  if (c?.gp >= 15 && lk?.kind === 'good') out.push(['good', 'Running unlucky compared with career numbers. Should improve.']);
  const worst = mine.filter(d => sharesSlot(p, d)).sort((a, b) => val(a) - val(b))[0];
  if (worst && val(p) > val(worst)) out.push(['good', `Rates higher than ${worst.name} on your roster (${fmt.num(val(p), 1)} vs ${fmt.num(val(worst), 1)}).`]);
  return out;
}

function card(p, i, mine, box) {
  const why = reasons(p, mine);
  return `<article class="card pick">
    <div class="row between"><div><span class="muted">${i + 1}.</span> ${plink(p)} ${teamChip(p.team)} <span class="muted small">${posLabel(p)}</span> ${injBadge(p)}
      <div class="muted small">Value ${fmt.num(val(p), state.league.format === 'points' ? 0 : 1)} · ${p.own == null ? 'ownership unknown' : `rostered in ${fmt.num(p.own, 0)}% of ESPN leagues`} · ${gamesNext7(p.team)} games next 7 days</div></div></div>
    ${statTable(p)}
    ${why.length ? `<ul class="reasons">${why.map(([k, t]) => `<li class="r-${k}">${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="btnrow">${box.has(p.id) ? '<span class="badge good">In your sandbox</span>' : `<button class="sm primary" data-action="sb-add" data-id="${p.id}">Add in sandbox</button>`}
      <button class="sm" data-action="sg-taken" data-id="${p.id}">Taken in my league</button></div>
  </article>`;
}

const select = (key, label, opts, cur) => `<label class="small">${label} <select data-change="pick:${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;

export function render() {
  const pos = state.ui.pickPos || 'all';
  const sort = SORTS[state.ui.pickSort] ? state.ui.pickSort : 'best';
  const limit = state.ui.pickLimit || PAGE;
  const key = SORTS[sort][1];
  const list = freePool(maxOwn())
    .filter(p => usable(p) && (pos === 'all' || (pos === 'F' ? isForward(p) : p.elig.includes(pos))))
    // someone who has not played lately only counts if an injury explains it
    .filter(p => !inSeason() || p.l15 || injuryInfo(p))
    .filter(p => (sort !== 'hot' || hot(p) > -99) && (sort !== 'added' || p.ownChg > 0))
    .sort((a, b) => key(b) - key(a));
  const mine = committed().map(id => D.byId.get(id)).filter(Boolean);
  const box = new Set(sandbox());
  const taken = state.suggest.taken.length;
  return `<div class="view-head"><h1>Pickups</h1>
    <p class="muted">Players who are probably free in your league, ranked with your scoring settings. ${inSeason() ? 'Value is based on this season, with the last 30 days counting double and the preseason projection as a light anchor.' : 'The season hasn’t started, so value is the preseason projection.'}</p></div>
    <div class="filters">
      ${select('pos', 'Position', [['all', 'All'], ['F', 'Forwards'], ...['C', 'LW', 'RW', 'D', 'G'].map(x => [x, x])], pos)}
      ${select('sort', 'Sort', Object.entries(SORTS).map(([k, [l]]) => [k, l]), sort)}
      ${select('own', 'Hide players rostered', OWN, maxOwn())}
    </div>
    <p class="small muted">${espnKnown()
      ? 'Players on teams in your ESPN league are left out.'
      : 'The app doesn’t know who is taken in your league, so it goes by how many ESPN leagues roster each player. Mark players <b>Taken</b> to hide them, or connect a public ESPN league in <a href="#league">League</a> to leave them out automatically.'}
      ${taken ? `<button class="sm" data-action="pick-untake">Show the ${taken} marked as taken</button>` : ''}</p>
    ${mine.length ? '' : '<p class="small muted">Add your roster in <a href="#commit">Commit → Sync with league</a> to see who each player would beat on your team.</p>'}
    <div class="pickgrid">${list.slice(0, limit).map((p, i) => card(p, i, mine, box)).join('') || '<p class="muted">No players match. Try another position or allow more widely rostered players.</p>'}</div>
    ${list.length > limit ? `<div class="btnrow"><button data-action="pick-more">Show ${Math.min(PAGE, list.length - limit)} more</button></div>` : ''}`;
}

export function onChange(key, el) {
  update(s => { s.ui[{ pos: 'pickPos', sort: 'pickSort', own: 'pickOwn' }[key.split(':')[1]]] = el.value; s.ui.pickLimit = PAGE; });
}

export const actions = {
  'pick-more': () => update(s => { s.ui.pickLimit = (s.ui.pickLimit || PAGE) + PAGE; }),
  'pick-untake': () => update(s => { s.suggest.taken = []; }),
};
