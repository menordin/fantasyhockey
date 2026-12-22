import { D, loadData, refreshInjuries, buildWeeks } from './data.js';
import { state, update, subscribe } from './store.js';
import { esc, fmt } from './format.js';
import { $, $$, onSortClick, toast, isPhone, onPhoneChange, paneOverlays, patchAround } from './ui.js';
import { renderProfile } from './views/profile.js';
import { renderTeam } from './views/team.js';
import * as players from './views/players.js';
import * as draft from './views/draft.js';
import * as sandboxV from './views/sandbox.js';
import * as schedule from './views/schedule.js';
import * as league from './views/league.js';
import * as settings from './views/settings.js';
import * as suggestions from './views/suggestions.js';
import * as pickups from './views/pickups.js';
import { inSeason } from './season.js';
import * as help from './views/help.js';
import { fetchVersion, detectProxy } from './host.js';
import { applyHelp } from './help.js';
import { startAutoSync, applyMyEspnRoster, sync as espnSync } from './espn.js';
import { tzOptions } from './views/settings.js';

const VIEWS = {
  players: { label: 'Players', render: players.render },
  pickups: { label: 'Pickups', render: pickups.render },
  suggestions: { label: 'Suggestions', render: suggestions.render },
  draft: { label: 'Draft', render: draft.render },
  sandbox: { label: 'Sandbox', render: sandboxV.render },
  commit: { label: 'Commit', render: sandboxV.renderCommit },
  schedule: { label: 'Schedule', render: schedule.render },
  league: { label: 'League', render: league.render },
  settings: { label: 'Display', render: settings.render },
  help: { label: 'Help', render: help.render },
};
const ACTIONS = { ...help.actions, ...pickups.actions, ...suggestions.actions, ...draft.actions, ...sandboxV.actions, ...schedule.actions, ...league.actions, ...settings.actions };

const params = new URLSearchParams(location.search);
const POPOUT = params.get('pane') === 'team';
let profileId = null;
let popWin = null;
let moreOpen = false;
let lastView = null;

const view = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'players');

const badge = n => (n ? ` <span class="count">${n}</span>` : '');
const viewBadge = k => badge(k === 'commit' ? state.roster.ops.length : k === 'suggestions' ? suggestions.count() : 0);
const navLink = k => `<a href="#${k}" class="${view() === k ? 'on' : ''}" ${view() === k ? 'aria-current="page"' : ''}>${VIEWS[k].label}${viewBadge(k)}</a>`;

// Phone navigation: four pages used most in the bottom bar, the rest in the More sheet.
// Pickups takes the Draft tab's place once the season starts.
const TAB_ICONS = {
  pickups: ['Pickups', '<circle cx="10" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 7-6 1.5 0 2.8.3 4 .8M18 14v7M14.5 17.5h7"/>'],
  players: ['Players', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.2.8 3.5 2.7 3.5 5.6"/>'],
  suggestions: ['Suggest', '<path d="M9 18h6M10 21h4M8.5 15C6.5 13.7 5.5 11.8 5.5 9.5a6.5 6.5 0 0 1 13 0c0 2.3-1 4.2-3 5.5z"/>'],
  draft: ['Draft', '<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M12 6h8M12 12h8M12 18h8"/>'],
  sandbox: ['Sandbox', '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>'] };
const tabs = () => (inSeason() ? ['players', 'pickups', 'suggestions', 'sandbox'] : ['players', 'suggestions', 'draft', 'sandbox']);
const icon = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

function tabbar() {
  const v = view(), main = tabs().includes(v);
  return `${tabs().map(k => [k, ...TAB_ICONS[k]]).map(([k, label, d]) => `<a href="#${k}" class="${v === k ? 'on' : ''}" ${v === k ? 'aria-current="page"' : ''}>${icon(d)}<span>${label}</span>${viewBadge(k)}</a>`).join('')}
    <button data-action="more-open" class="${main ? '' : 'on'}" aria-haspopup="dialog">${icon('<path d="M4 7h16M4 12h16M4 17h16"/>')}<span>${main ? 'More' : VIEWS[v].label}</span>${viewBadge('commit')}</button>`;
}

function renderMore() {
  const dlg = $('#more');
  if (!moreOpen) { if (dlg.open) dlg.close(); return; }
  const s = state.settings;
  dlg.innerHTML = `<div class="row between"><h2>More</h2><button data-action="more-close" aria-label="Close">✕</button></div>
    <nav>${Object.keys(VIEWS).filter(k => !tabs().includes(k)).map(navLink).join('')}</nav>
    <h4>Quick settings</h4>
    <label class="tz"><span>Timezone</span><select data-change="set:tz">${tzOptions(s.tz)}</select></label>
    <div class="btnrow"><button data-action="toggle-height">Height: ${s.height === 'cm' ? 'cm' : 'ft-in'}</button><button data-action="toggle-weight">Weight: ${s.weight}</button></div>`;
  if (!dlg.open) dlg.showModal();
}

function header() {
  const s = state.settings;
  return `<div class="brand"><span class="logo" aria-hidden="true">◆</span> Puck Ledger <span class="muted small">${esc(D.meta.season)}</span></div>
    <nav>${Object.keys(VIEWS).map(navLink).join('')}</nav>
    <div class="quick">
      <label class="tz" title="Timezone for game times"><span aria-hidden="true">🕒</span><select data-change="set:tz" aria-label="Timezone">${tzOptions(s.tz)}</select></label>
      <button data-action="toggle-height" title="Height units">${s.height === 'cm' ? 'cm' : 'ft-in'}</button>
      <button data-action="toggle-weight" title="Weight units">${s.weight}</button>
      <button data-action="toggle-pane" class="${state.ui.pane ? 'on' : ''}" title="Team context pane">Team pane</button>
    </div>`;
}

function captureFocus() {
  const a = document.activeElement;
  if (!a || !a.dataset?.change) return null;
  return { key: a.dataset.change, value: a.value, start: a.selectionStart, end: a.selectionEnd, type: a.type };
}
function restoreFocus(f) {
  if (!f) return;
  const el = [...document.querySelectorAll(`[data-change="${CSS.escape(f.key)}"]`)].find(e => e.type !== 'radio' && e.type !== 'checkbox' || e.value === f.value);
  if (!el) return;
  el.focus();
  try { if (f.start != null) el.setSelectionRange(f.start, f.end); } catch { /* not a text input */ }
}

// Redraw #main, keeping what the user is in the middle of: the focused text field and sideways table scroll.
function renderMain(typing) {
  const main = $('#main');
  const html = VIEWS[view()].render();
  const same = lastView === view();
  lastView = view();
  const scroll = same ? $$('.tablewrap', main).map(w => w.scrollLeft) : [];
  const a = document.activeElement;
  const field = same && main.contains(a) && a.dataset.change && a.matches('textarea, input:not([type=checkbox], [type=radio], [type=file])') ? a : null;
  if (!field || !patchAround(main, html, field, typing)) main.innerHTML = html;
  $$('.tablewrap', main).forEach((w, i) => { if (scroll[i]) w.scrollLeft = scroll[i]; });
  const wk = same ? null : $('.sched .selw', main);
  if (wk) { const w = wk.closest('.tablewrap'); w.scrollLeft = wk.offsetLeft - w.clientWidth / 2; }
}

let queued = false;
let inInput = false;       // inside an `input` event handler
let onlyTyping = true;     // every render request since the last redraw came from typing
function render() {
  if (!inInput) onlyTyping = false;
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const typing = onlyTyping;
    onlyTyping = true;
    const f = captureFocus();
    const paneEl = $('#pane .pane-body');
    const paneScroll = paneEl ? paneEl.scrollTop : 0;
    const dlgBody = $('#profile .dlg-body');
    const dlgScroll = dlgBody ? dlgBody.scrollTop : 0;

    if (POPOUT) {
      document.body.classList.add('popout');
      $('#pane').innerHTML = renderTeam(state.ui.team, { popout: true });
      document.title = `${D.teams[state.ui.team]?.name || 'Team'} · Puck Ledger`;
    } else {
      $('#top').innerHTML = header();
      $('#tabbar').innerHTML = tabbar();
      renderMain(typing);
      const showPane = state.ui.pane;
      document.body.classList.toggle('with-pane', showPane);
      $('#pane').innerHTML = showPane ? renderTeam(state.ui.team) : '';
    }
    const np = $('#pane .pane-body');
    if (np) np.scrollTop = paneScroll;
    renderMore();
    renderProfileDlg();
    const nd = $('#profile .dlg-body');
    if (nd) nd.scrollTop = dlgScroll;
    applyHelp();
    if (!document.activeElement?.dataset?.change) restoreFocus(f);
    if (!POPOUT) startAutoSync(() => view() === 'draft');
  });
}

function renderProfileDlg() {
  const dlg = $('#profile');
  const p = profileId && D.byId.get(profileId);
  if (!p) { if (dlg.open) dlg.close(); return; }
  const st = state.settings;
  dlg.innerHTML = `<div class="dlg-bar"><span class="muted tiny">Units</span>
    <button class="sm" data-action="toggle-height" title="Height units">${st.height === 'cm' ? 'cm' : 'ft-in'}</button>
    <button class="sm" data-action="toggle-weight" title="Weight units">${st.weight}</button>
    <button class="sm" data-action="toggle-toi" title="Ice time format">${st.toi === 'dec' ? 'min.dec' : 'mm:ss'}</button>
    <button class="sm" data-action="toggle-pct" title="Percentage format">${st.pct === 'dec' ? '.912' : '91.2%'}</button>
    <button data-action="profile-close" aria-label="Close">✕</button></div><div class="dlg-body">${renderProfile(p)}</div>`;
  if (!dlg.open) dlg.showModal();
}

function openTeam(abbrev) {
  // the pane can't be seen under an open profile when it covers the page
  if (!POPOUT && paneOverlays()) profileId = null;
  update(s => { s.ui.team = abbrev; if (!POPOUT && !(popWin && !popWin.closed)) s.ui.pane = true; });
}

const GLOBAL_ACTIONS = {
  goto: (_, el) => { location.hash = el.dataset.view; },
  'profile-close': () => { profileId = null; render(); },
  'more-open': () => { moreOpen = true; render(); },
  'more-close': () => { moreOpen = false; render(); },
  'reload-app': () => location.reload(),
  'espn-roster': () => { if (confirm('Replace your committed roster with your ESPN roster?')) applyMyEspnRoster(); },
  'espn-sync-now': () => espnSync().then(r => toast(`Synced ${r.picks} picks`)).catch(err => { update(s => { s.espn.error = err.message; }); toast(err.message); }),
  'pane-close': () => update(s => { s.ui.pane = false; }),
  'toggle-pane': () => update(s => { s.ui.pane = !s.ui.pane; }),
  'pane-popout': () => {
    popWin = window.open(`${location.pathname}?pane=team`, 'puckledger-team', 'width=520,height=900');
    if (popWin) update(s => { s.ui.pane = false; });
    else toast('Pop-up blocked. Allow pop-ups for this site.');
  },
  'toggle-height': () => update(s => { s.settings.height = s.settings.height === 'cm' ? 'ftin' : 'cm'; }),
  'toggle-weight': () => update(s => { s.settings.weight = s.settings.weight === 'kg' ? 'lb' : 'kg'; }),
  'toggle-toi': () => update(s => { s.settings.toi = s.settings.toi === 'dec' ? 'mmss' : 'dec'; }),
  'toggle-pct': () => update(s => { s.settings.pct = s.settings.pct === 'dec' ? 'pct' : 'dec'; }),
};

document.addEventListener('click', e => {
  if (onSortClick(e)) return;
  const pl = e.target.closest('[data-pid]');
  if (pl) { e.preventDefault(); profileId = +pl.dataset.pid; render(); return; }
  const tm = e.target.closest('[data-team]');
  if (tm) { e.preventDefault(); openTeam(tm.dataset.team); return; }
  const ac = e.target.closest('[data-action]');
  if (ac && !ac.disabled) {
    e.preventDefault();
    const fn = GLOBAL_ACTIONS[ac.dataset.action] || ACTIONS[ac.dataset.action];
    if (fn) fn(ac.dataset.id ? +ac.dataset.id : null, ac);
  }
});

$('#profile').addEventListener('close', () => { profileId = null; });
$('#profile').addEventListener('click', e => { if (e.target.id === 'profile') { profileId = null; render(); } });

$('#more').addEventListener('close', () => { moreOpen = false; });
$('#more').addEventListener('click', e => { if (e.target.id === 'more' || e.target.closest('nav a')) { moreOpen = false; render(); } });

function onChange(e) {
  inInput = e.type === 'input';
  try { handleChange(e); } finally { inInput = false; }
}
function handleChange(e) {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const key = el.dataset.change;
  const textual = ['text', 'search', 'number', 'url', 'textarea'].includes(el.type) || el.tagName === 'TEXTAREA';
  if (e.type === 'input' && !textual) return;
  if (e.type === 'change' && textual) return;
  if (key.startsWith('filter:')) players.onChange(key, el.value);
  else if (key.startsWith('pick:')) pickups.onChange(key, el);
  else if (key === 'players-stats') update(s => { s.ui.playerStats = el.value; });
  else if (key === 'players-pergame') update(s => { s.ui.playerPerGame = el.checked; });
  else if (key === 'pane-team') update(s => { s.ui.team = el.value; });
  else if (/^(w|league|slot|cat-on|espn):/.test(key) || key === 'po-week' || key === 'proj-only-scored') league.onChange(key, el);
  else if (key.startsWith('set:')) settings.onChange(key, el);
  else if (key === 'draft-slot') update(s => { s.league.draftSlot = +el.value || 1; });
  else if (key === 'draft-filter') update(s => { s.ui.draftFilter = el.value; });
  else if (key === 'sg-hideowned') update(s => { s.suggest.hideOwned = el.checked; });
  else if (key === 'sched-roster') update(s => { s.ui.schedRoster = el.value; });
  else if (key === 'import' && el.files[0]) settings.importState(el.files[0]).then(() => { buildWeeks(); toast('Imported'); }).catch(err => toast(err.message));
  else sandboxV.onChange(key, el);
}
document.addEventListener('input', onChange);
document.addEventListener('change', onChange);
window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  if (isPhone() && state.ui.pane) update(s => { s.ui.pane = false; }, { render: false });
  render();
});

subscribe(render);
onPhoneChange(() => { if (D.players.length) render(); });

(async function boot() {
  try {
    await Promise.all([loadData(), detectProxy()]);
  } catch (e) {
    $('#main').innerHTML = `<div class="card"><h2>Data not found</h2><p>Run <code>python3 scripts/build_data.py</code> to generate <code>data/*.json</code>, then serve this folder over HTTP.</p><pre>${esc(e.message)}</pre></div>`;
    return;
  }
  if (params.get('team') && D.teams[params.get('team')]) update(s => { s.ui.team = params.get('team'); }, { render: false });
  render();
  // injuries change daily: refresh live if the baked-in data is older than 6h
  const age = Date.now() - Date.parse(D.meta.generated || 0);
  const liveAge = state.liveInjuries ? Date.now() - Date.parse(state.liveInjuries.fetched) : Infinity;
  if (!POPOUT && age > 6 * 3600e3 && liveAge > 6 * 3600e3) refreshInjuries().catch(() => {});
  // the server rebuilds data every ~30 min; pick it up without a page reload
  setInterval(checkForNewData, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForNewData(); });
})();

// New front-end version deployed? (version.json comes from scripts/serve.py or scripts/build_site.sh)
let bootVersion = null;
async function currentVersion() {
  try { return (await fetchVersion()).version || null; } catch { return null; }
}
currentVersion().then(v => { bootVersion = v; });

async function checkForNewVersion() {
  if (!bootVersion || document.getElementById('newver')) return;
  const v = await currentVersion();
  if (v && v !== bootVersion) {
    const b = document.createElement('div');
    b.id = 'newver';
    b.className = 'newver';
    b.innerHTML = '<span>A new version of Puck Ledger is available.</span><button class="primary sm" data-action="reload-app">Reload</button>';
    document.body.appendChild(b);
  }
}

async function checkForNewData() {
  checkForNewVersion();
  try {
    const m = await fetch('data/meta.json', { cache: 'no-cache' }).then(r => r.json());
    if (m.generated && m.generated !== D.meta.generated) {
      await loadData();
      update(() => {});   // clears derived caches and re-renders
    }
  } catch { /* offline or mid-deploy; try again next tick */ }
}
