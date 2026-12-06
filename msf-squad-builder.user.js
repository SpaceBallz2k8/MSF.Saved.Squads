// ==UserScript==
// @name         MSF Squad Builder
// @namespace    https://github.com/spaceballz/msf-squad-builder
// @version      1.0.3
// @description  Auto-builds Saved Squads on marvelstrikeforce.com from origin / trait / team filters, with optional power balancing. Works on whichever Saved Squads tab is open (Blitz, Raids, War, Crucible, Arena, Tower, Age of Fear, Battleworld).
// @match        https://marvelstrikeforce.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

/*
 * HOW IT WORKS
 *  - Open Player > Saved Squads, pick a tab (Blitz, Raids, War, ...).
 *  - Open the "Squad Builder" panel (bottom-left), list one filter per line
 *    (Bio, Tech, Skill, Mutant, Mystic, Avengers, X-Men, ... or * for the whole roster).
 *  - Preview shows how many teams each filter makes and their power spread.
 *  - Build creates the squads in the page (NOT saved yet).
 *  - Save presses the site's own Save button. The site asks you to confirm because
 *    saving overwrites the in-game saved squads for that tab with the web data.
 *
 * Notes
 *  - Characters already used in a squad on the same tab disappear from the picker, so
 *    nothing is ever used twice and overlapping filters are handled in line order.
 *  - Balance ON  = "snake draft": every team gets a mix of strong and weak characters.
 *    Balance OFF = strongest characters grouped together (team 1 strongest, last weakest).
 *  - Leftovers (not enough for a full team) are the lowest power characters and are skipped.
 *  - Reloading the page before pressing Save throws the new squads away.
 */

(function () {
  'use strict';
  if (window.__msfSquadBuilder) return;
  window.__msfSquadBuilder = true;

  const KEY = 'msfSquadBuilder.v1';
  const DEFAULTS = { filters: 'Bio\nTech\nSkill\nMutant\nMystic', size: 5, balance: true, maxTeams: 0 };

  let stopFlag = false;
  let busy = false;
  let slotsKnown = null;

  /* ---------- helpers ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mine = (e) => !!e.closest('#msfsb');

  async function waitFor(fn, timeout = 5000, step = 100) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  const leaf = (re, sel = 'a,button,span,div') =>
    $$(sel).find((e) => !mine(e) && e.children.length === 0 && re.test(norm(e.textContent)));

  const onCreate = () => /create squad/i.test(document.body.innerText);
  const createBtn = () => $$('a,button').find((e) => !mine(e) && /^create$/i.test(norm(e.textContent)));
  const searchInput = () => $$('input').find((i) => !mine(i) && /search/i.test(i.placeholder || ''));

  function setVal(input, v) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function readSlots() {
    const m = document.body.innerText.match(/(\d+)\s*\/\s*(\d+)\s*SLOTS AVAILABLE/i);
    if (m) slotsKnown = parseInt(m[1], 10);
    return slotsKnown;
  }

  function tiles() {
    return $$('.squad-character.is-clickable')
      .map((el) => {
        const img = el.querySelector('img');
        const p = el.querySelector('.power');
        if (!img || !p) return null;
        return {
          el,
          name: img.getAttribute('data-original-title'),
          power: parseInt(p.textContent.replace(/\D/g, ''), 10) || 0,
        };
      })
      .filter(Boolean);
  }

  /* ---------- page actions ---------- */
  async function ensureCreate() {
    if (onCreate()) return;
    readSlots();
    let a = createBtn();
    if (!a) {
      const m = leaf(/^manage$/i);
      if (m) {
        m.click();
        await sleep(400);
      }
      a = await waitFor(createBtn, 2500);
    }
    if (!a) throw new Error('Create button not found (are you on a Saved Squads tab?)');
    a.click();
    const ok = await waitFor(() => onCreate() && tiles().length > 0, 7000);
    if (!ok) throw new Error('Create page did not load');
  }

  // The site's handlers sit on inner elements, so a plain el.click() on a wrapper can be ignored.
  // Click the innermost element at the centre of the target with a real mouse-event sequence.
  function realClick(el) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    // Our own panel may sit on top of the page, so ignore it while hit-testing.
    const panel = document.getElementById('msfsb');
    const prev = panel ? panel.style.pointerEvents : '';
    if (panel) panel.style.pointerEvents = 'none';
    let t = document.elementFromPoint(x, y);
    if (panel) panel.style.pointerEvents = prev;
    if (!t || !(el.contains(t) || t.contains(el))) t = el; // hit something unrelated: click the element itself
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((n) => {
      const C = n.indexOf('pointer') === 0 && window.PointerEvent ? PointerEvent : MouseEvent;
      t.dispatchEvent(new C(n, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 }));
    });
    return t;
  }

  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const clearBtn = () =>
    $$('button').find((e) => !mine(e) && /^clear filters/i.test(norm(e.textContent)));

  async function clearFilters() {
    for (let i = 0; i < 4; i++) {
      const b = clearBtn();
      if (!b || !/\d+\s*of\s*\d+/i.test(norm(b.textContent))) break; // "clear filters 1 of 6" = a filter is active
      realClick(b);
      await sleep(600);
    }
    const left = clearBtn();
    if (left && /\d+\s*of\s*\d+/i.test(norm(left.textContent))) {
      throw new Error('Could not clear the previous filter, stopping.');
    }
    const inp = searchInput();
    if (inp && inp.value) {
      setVal(inp, '');
      await sleep(200);
    }
  }

  // term may be "Bio", "Avengers", or "Mystic:origin" / "Avengers:traits" to force the kind.
  // Returns { ok, why }. `before` is the roster size with no filter, used to confirm the filter took effect.
  async function applyTerm(term, before) {
    const m = term.match(/^(.*?)\s*:\s*(origin|traits?)$/i);
    const name = m ? m[1] : term;
    const kind = m ? (/^trait/i.test(m[2]) ? 'traits?' : 'origin') : 'origin|traits?';
    const inp = searchInput();
    if (!inp) throw new Error('Search box not found');
    inp.focus();
    setVal(inp, '');
    await sleep(150);
    setVal(inp, name);
    const re = new RegExp('^' + esc(name) + '\\s*(' + kind + ')$', 'i');
    const findRow = () => {
      const hits = $$('li,div,a,span,button,p').filter((e) => !mine(e) && visible(e) && re.test(norm(e.textContent)));
      const inner = hits.filter((e) => !Array.from(e.children).some((c) => re.test(norm(c.textContent))));
      return inner[0] || null;
    };
    const row = await waitFor(findRow, 3500);
    if (!row) return { ok: false, why: 'no matching row in the search list' };
    const narrowed = () => {
      const n = tiles().length;
      return n > 0 && n < before;
    };
    // attempt 1: real mouse-event sequence; attempt 2: plain click; attempt 3: Enter key
    const hit = realClick(row);
    if (await waitFor(narrowed, 4000)) return { ok: true };
    const row2 = findRow();
    if (row2) {
      row2.click();
      if (await waitFor(narrowed, 3000)) return { ok: true };
    }
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    if (await waitFor(narrowed, 3000)) return { ok: true };
    return {
      ok: false,
      why: 'clicked "' + norm(row.textContent) + '" (hit ' + (hit ? hit.tagName : '?') + ') but the roster stayed at ' + tiles().length,
    };
  }

  async function backToList() {
    const a = $$('a').find((e) => !mine(e) && /back to saved squads/i.test(norm(e.textContent)));
    if (a) {
      a.click();
      await sleep(800);
    }
  }

  async function buildTeam(names) {
    for (const n of names) {
      const t = tiles().find((x) => x.name === n);
      if (!t) return false;
      t.el.click();
      await sleep(220);
    }
    const ap = leaf(/^apply$/i);
    if (!ap) return false;
    ap.click();
    await waitFor(() => !onCreate(), 8000);
    await sleep(600);
    return !onCreate();
  }

  /* ---------- planning ---------- */
  function plan(items, size, balance) {
    const sorted = items.slice().sort((a, b) => b.power - a.power);
    const T = Math.floor(sorted.length / size);
    const teams = Array.from({ length: T }, () => []);
    sorted.slice(0, T * size).forEach((it, i) => {
      let idx;
      if (balance) {
        const r = Math.floor(i / T);
        const c = i % T;
        idx = r % 2 === 0 ? c : T - 1 - c; // snake draft
      } else {
        idx = Math.floor(i / size); // strongest grouped together
      }
      teams[idx].push(it);
    });
    return { teams, left: sorted.slice(T * size) };
  }

  const sum = (t) => t.reduce((a, b) => a + b.power, 0);
  const fmt = (n) => (n / 1e6).toFixed(2) + 'M';

  /* ---------- main run ---------- */
  async function run(dry) {
    if (busy) return;
    busy = true;
    stopFlag = false;
    setBusy(true);
    const cfg = readCfg();
    saveCfg(cfg);
    const groups = cfg.filters
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    let made = 0;
    try {
      if (!groups.length) throw new Error('Add at least one filter (or * for the whole roster)');
      if (!onCreate()) readSlots();
      for (const g of groups) {
        if (stopFlag) break;
        if (!dry && slotsKnown !== null && slotsKnown <= 0) {
          log('No slots left, stopping.');
          break;
        }
        await ensureCreate();
        await clearFilters();
        const unfiltered = tiles().length;
        if (g !== '*') {
          const res = await applyTerm(g, unfiltered);
          if (!res.ok) {
            log('"' + g + '": skipped - ' + res.why + '.');
            continue;
          }
        }
        const items = tiles();
        let { teams, left } = plan(items, cfg.size, cfg.balance);
        if (cfg.maxTeams > 0) teams = teams.slice(0, cfg.maxTeams);
        if (!teams.length) {
          log('"' + g + '": ' + items.length + ' characters, not enough for a team of ' + cfg.size + '.');
          continue;
        }
        const sums = teams.map(sum);
        log(
          g + ': ' + items.length + ' chars -> ' + teams.length + ' teams (' +
            fmt(Math.min(...sums)) + ' to ' + fmt(Math.max(...sums)) + '), left out ' + left.length
        );
        if (dry) continue;

        for (const team of teams) {
          if (stopFlag) break;
          if (slotsKnown !== null && slotsKnown <= 0) {
            log('Out of slots.');
            break;
          }
          await ensureCreate();
          let names = team.map((t) => t.name);
          let have = tiles().map((t) => t.name);
          if (!names.every((n) => have.includes(n))) {
            // filter was lost between squads, re-apply it
            await clearFilters();
            if (g !== '*') await applyTerm(g, tiles().length);
            have = tiles().map((t) => t.name);
          }
          if (!names.every((n) => have.includes(n))) {
            log('Skipped a team of "' + g + '": characters not available any more.');
            continue;
          }
          const ok = await buildTeam(names);
          if (!ok) {
            log('Could not apply a team of "' + g + '", stopping.');
            stopFlag = true;
            break;
          }
          made++;
          if (slotsKnown !== null) slotsKnown--;
          readSlots();
          setStatus('Built ' + made + ' squads...');
        }
      }
      if (dry) {
        if (onCreate()) await backToList();
        log('Preview done. Nothing was changed.');
      } else {
        if (onCreate()) await backToList();
        log('Built ' + made + ' squads. Not saved yet: press Save to keep them.');
      }
    } catch (e) {
      log('Error: ' + e.message);
    } finally {
      busy = false;
      setBusy(false);
      setStatus('');
    }
  }

  function pressSave() {
    const b = $$('button').find((e) => !mine(e) && /^save$/i.test(norm(e.innerText)));
    if (!b) return log('Save button not found.');
    b.click();
    log('Save pressed. Confirm the overwrite prompt on the page if you want to continue.');
  }

  /* ---------- settings ---------- */
  function loadCfg() {
    try {
      return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch (e) {
      return Object.assign({}, DEFAULTS);
    }
  }
  function saveCfg(c) {
    try {
      localStorage.setItem(KEY, JSON.stringify(c));
    } catch (e) {}
  }
  function readCfg() {
    return {
      filters: $('#msfsb-filters').value,
      size: Math.max(1, parseInt($('#msfsb-size').value, 10) || 5),
      balance: $('#msfsb-balance').checked,
      maxTeams: Math.max(0, parseInt($('#msfsb-max').value, 10) || 0),
    };
  }

  /* ---------- UI ---------- */
  function $(s) {
    return document.querySelector(s);
  }
  function log(m) {
    const box = $('#msfsb-log');
    if (!box) return;
    const d = document.createElement('div');
    d.textContent = m;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }
  function setStatus(t) {
    const s = $('#msfsb-status');
    if (s) s.textContent = t;
  }
  function setBusy(b) {
    ['msfsb-prev', 'msfsb-build', 'msfsb-save'].forEach((id) => {
      const e = document.getElementById(id);
      if (e) e.disabled = b;
    });
    const st = document.getElementById('msfsb-stop');
    if (st) st.disabled = !b;
  }

  function btn(id, label, onClick, bg) {
    const b = document.createElement('button');
    b.id = id;
    b.textContent = label;
    b.style.cssText =
      'flex:1;padding:6px 4px;border:0;border-radius:4px;cursor:pointer;font:600 12px sans-serif;color:#fff;background:' +
      (bg || '#2b7bd6');
    b.addEventListener('click', onClick);
    return b;
  }

  function buildUI() {
    const cfg = loadCfg();
    const root = document.createElement('div');
    root.id = 'msfsb';
    root.style.cssText =
      'position:fixed;left:12px;bottom:12px;z-index:2147483647;width:290px;background:rgba(12,18,34,.96);' +
      'color:#e6edf7;border:1px solid #2b7bd6;border-radius:8px;font:12px/1.35 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.6)';
    root.innerHTML =
      '<div id="msfsb-head" style="padding:6px 10px;cursor:pointer;font-weight:700;display:flex;justify-content:space-between">' +
      '<span>Squad Builder</span><span id="msfsb-tog">+</span></div>' +
      '<div id="msfsb-body" style="display:none;padding:0 10px 10px">' +
      '<div style="opacity:.8;margin-bottom:4px">Builds into the Saved Squads tab that is open. One filter per line (<b>*</b> = whole roster, <b>Name:traits</b> or <b>Name:origin</b> to force a kind).</div>' +
      '<textarea id="msfsb-filters" rows="6" style="width:100%;box-sizing:border-box;background:#0a0f1d;color:#e6edf7;border:1px solid #345;border-radius:4px;padding:4px"></textarea>' +
      '<div style="display:flex;gap:6px;margin:4px 0"><span id="msfsb-p1" style="cursor:pointer;color:#6cb2ff">Origins</span>' +
      '<span id="msfsb-p2" style="cursor:pointer;color:#6cb2ff">Whole roster</span></div>' +
      '<div style="display:flex;gap:10px;align-items:center;margin:6px 0">' +
      '<label>Team size <input id="msfsb-size" type="number" min="1" max="9" style="width:44px;background:#0a0f1d;color:#e6edf7;border:1px solid #345"></label>' +
      '<label>Max/filter <input id="msfsb-max" type="number" min="0" style="width:44px;background:#0a0f1d;color:#e6edf7;border:1px solid #345" title="0 = no limit"></label></div>' +
      '<label style="display:block;margin:4px 0"><input id="msfsb-balance" type="checkbox"> Balance power (mix strong and weak in every team)</label>' +
      '<div id="msfsb-btns" style="display:flex;gap:6px;margin-top:6px"></div>' +
      '<div id="msfsb-status" style="margin-top:6px;color:#8fd18f;min-height:14px"></div>' +
      '<div id="msfsb-log" style="margin-top:4px;max-height:130px;overflow:auto;background:#0a0f1d;border-radius:4px;padding:4px"></div>' +
      '</div>';
    document.body.appendChild(root);

    $('#msfsb-filters').value = cfg.filters;
    $('#msfsb-size').value = cfg.size;
    $('#msfsb-max').value = cfg.maxTeams;
    $('#msfsb-balance').checked = cfg.balance;

    const row = root.querySelector('#msfsb-btns');
    row.appendChild(btn('msfsb-prev', 'Preview', () => run(true), '#4a5a78'));
    row.appendChild(btn('msfsb-build', 'Build', () => run(false), '#2b7bd6'));
    row.appendChild(btn('msfsb-stop', 'Stop', () => { stopFlag = true; log('Stopping after current team...'); }, '#b04040'));
    row.appendChild(btn('msfsb-save', 'Save', pressSave, '#c9822b'));
    $('#msfsb-stop').disabled = true;

    $('#msfsb-p1').addEventListener('click', () => ($('#msfsb-filters').value = 'Bio\nTech\nSkill\nMutant\nMystic'));
    $('#msfsb-p2').addEventListener('click', () => ($('#msfsb-filters').value = '*'));
    $('#msfsb-head').addEventListener('click', () => {
      const b = $('#msfsb-body');
      const open = b.style.display === 'none';
      b.style.display = open ? 'block' : 'none';
      $('#msfsb-tog').textContent = open ? '-' : '+';
    });
  }

  // The site is a single page app, so show the panel only on the Saved Squads pages.
  function tick() {
    const here = /\/player\/squads/i.test(location.pathname);
    const el = document.getElementById('msfsb');
    if (here && !el && document.body) buildUI();
    if (!here && el && !busy) el.remove();
  }
  setInterval(tick, 800);
  tick();
})();
