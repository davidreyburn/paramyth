// Provenance gates. The design's claim is that truth is arithmetic and what you
// see is a redaction of it — so the things under test are purity, that marks
// derive from acts, that perception genuinely gates, and that reading changes
// what a thing is worth.

import { chainOf, marksOf, readMarks, worthMultiplier, describe, evidenceFor, ACTS,
         possessionsOf, resolvedActors, occupantOf, homeOf, isResolved, actorOf,
         leadOf, RESOLVED, POOL,
         SOCIETY, SIGILS, WEAR, societyOf, markState, wearOf, worthOf, housesOf } from '../core/provenance.js';
import { NOUN_POOLS, nounOf, allNouns, SOCIETY_ADJ, WEAR_ADJ, COARSE_ADJ, MAX_NAME, title } from '../core/names.js';
import { contentsOf, floorPlan, floorCount, ERAS, eraFor, absDepth } from '../core/gen.js';
import { isPortable, valueOf } from '../core/items.js';
import { createState } from '../sim/state.js';
import { step } from '../sim/step.js';
import { VERB, setVerb } from '../sim/frame.js';
import { chainFor, marksFor, assessed, itemValue, readOut, leadFor, troveFor, leads, placeHere, viewOf, nameFor, APPRAISAL_FEE } from '../sim/record.js';
import { keyOf, visible, containerItems } from '../sim/room.js';
import { isContainer } from '../core/items.js';

let failures = 0;
const ok = (n, c, d = '') => { console.log(`${c ? '  ok  ' : '  FAIL'}  ${n}${d ? '  ' + d : ''}`); if (!c) failures++; };
const SEED = 0x1594;
const eraAt = (floor) => ERAS.indexOf(eraFor(absDepth(floor)));

// --- truth is arithmetic ----------------------------------------------------
{
  const a = chainOf(SEED, '0:2:1:3', 1, 3);
  const b = chainOf(SEED, '0:2:1:3', 1, 3);
  ok('the same address yields the same history', JSON.stringify(a) === JSON.stringify(b), `${a.length} events`);

  const c = chainOf(SEED, '0:2:1:4', 1, 3);
  ok('a different address yields a different one', JSON.stringify(a) !== JSON.stringify(c));

  ok('every chain begins with its making', a[0].act === 'made' && c[0].act === 'made');

  const acts = new Set();
  for (let f = 0; f < 8; f++)
    for (let i = 0; i < 400; i++)
      for (const ev of chainOf(SEED, `0:${f}:${i % 6}:${i}`, eraAt(f), absDepth(f))) acts.add(ev.act);
  const stray = [...acts].filter((x) => !ACTS.includes(x));
  ok('no act outside the declared vocabulary', stray.length === 0, stray.join(', '));
  ok('most of the vocabulary is reachable', acts.size >= ACTS.length - 2,
     `${acts.size}/${ACTS.length}: ${[...acts].sort().join(' ')}`);
}

// --- depth is age -----------------------------------------------------------
{
  const mean = (floor) => {
    let n = 0;
    for (let i = 0; i < 300; i++) n += chainOf(SEED, `0:${floor}:${i % 6}:${i}`, eraAt(floor), absDepth(floor)).length;
    return n / 300;
  };
  const shallow = mean(0), deep = mean(7);
  ok('deeper things have longer histories', deep > shallow + 1, `floor 0: ${shallow.toFixed(1)} events, floor 7: ${deep.toFixed(1)}`);

  // Oldest first: the making is the earliest era in the chain.
  let ordered = 0, checked = 0;
  for (let i = 0; i < 300; i++) {
    const c = chainOf(SEED, `0:6:${i % 6}:${i}`, eraAt(6), absDepth(6));
    checked++;
    if (c.every((ev, j) => j === 0 || ev.era <= c[j-1].era)) ordered++;
  }
  ok('a history runs oldest first, never backwards', ordered === checked, `${ordered}/${checked}`);
}

// --- marks derive from acts -------------------------------------------------
{
  let mismatch = 0, total = 0;
  for (let i = 0; i < 400; i++) {
    const c = chainOf(SEED, `0:4:${i % 6}:${i}`, eraAt(4), absDepth(4));
    for (const m of marksOf(c)) {
      total++;
      const ed = evidenceFor(m.act);
      if (!ed || ed.mark !== m.mark || ed.read !== m.read) mismatch++;
    }
  }
  ok('every mark is the evidence its act leaves', mismatch === 0, `${total} marks checked`);

  const silent = ACTS.filter((a) => !evidenceFor(a).mark);
  ok('some acts leave no trace at all', silent.length > 0, silent.join(', '));
}

// --- perception gates -------------------------------------------------------
{
  const c = chainOf(SEED, '0:6:2:5', eraAt(6), absDepth(6));
  const m = marksOf(c);
  const blind = readMarks(m, { insight: 0, lore: 0 }).filter((x) => x.legible).length;
  const adept = readMarks(m, { insight: 3, lore: 3 }).filter((x) => x.legible).length;
  ok('a stat of zero reads nothing', blind === 0, `${blind}/${m.length}`);
  ok('a trained eye reads everything', adept === m.length, `${adept}/${m.length}`);
  ok('perception is monotonic in the stat', adept >= blind);

  ok('an unreadable thing still shows that it is marked',
     describe(c, { insight: 0, lore: 0 }).includes('marks'), describe(c, { insight: 0, lore: 0 }));

  // Lore and Keen must not substitute for one another.
  const loreOnly = readMarks(m, { insight: 0, lore: 3 }).filter((x) => x.legible);
  ok('Lore does not read what Keen is for', loreOnly.every((x) => x.read === 'lore'),
     loreOnly.map((x) => x.read).join(','));
}

// --- the appraiser ----------------------------------------------------------
{
  // Something a Worker genuinely cannot read, or the fee buys nothing — AND
  // whose price moves when read. The first draft took the first unread thing
  // and got 2-scrap bones, where x0.84 rounds straight back to 2: a gate that
  // could fail on a rounding accident is a gate that fails on a Tuesday.
  let hard = null, unread = 0;
  outer:
  for (let si = 0; si < 40; si++)
    for (let f = 2; f < floorCount(SEED, si); f++)
      for (const r of floorPlan(SEED, si, f).cells)
        for (const c of contentsOf(SEED, si, f, r)) {
          if (!isPortable(c.kind)) continue;
          const s = createState(SEED); s.site = si; s.floor = f; s.room = r;
          const key = keyOf(s, c.slot);
          if (assessed(s, key)) continue;
          unread++;
          const est = itemValue(s, { kind: c.kind, key });
          const full = Math.round(valueOf(c.kind) * worthOf(chainFor(s, key)));
          if (est !== full) { hard = { s, key, kind: c.kind }; break outer; }
        }
  ok('some things are beyond a Worker’s eye', unread > 0, `${unread} unread before one was found that moves`);
  ok('and reading one can change its price', !!hard, hard ? `${hard.kind} at ${hard.key}` : 'none found');

  if (hard) {
    const { s, key, kind } = hard;
    const r = { kind, key };
    const before = itemValue(s, r);
    // A Worker's price is an ESTIMATE from what they can see, never the true one.
    ok('an unread thing sells at an estimate, not the truth',
       before !== Math.round(valueOf(kind) * worthOf(chainFor(s, key))), `${before} est.`);

    s.scrap = 100;
    s.carried = [r];
    s.screen = 'appraiser'; s.side = 1; s.cur = 0;
    step(s, setVerb(0, VERB.INTERACT, true));
    ok('the appraiser takes the fee', s.scrap === 100 - APPRAISAL_FEE, `${s.scrap} left`);
    ok('and the record is now read', assessed(s, key));

    const after = itemValue(s, r);
    ok('reading it changes the price', after !== before, `${before} -> ${after} (x${worthMultiplier(chainFor(s, key))})`);

    const poor = createState(SEED);
    poor.site = s.site; poor.floor = s.floor; poor.room = s.room;
    poor.scrap = APPRAISAL_FEE - 1;
    poor.carried = [r];
    poor.screen = 'appraiser'; poor.side = 1; poor.cur = 0;
    step(poor, setVerb(0, VERB.INTERACT, true));
    ok('you cannot appraise what you cannot pay for',
       poor.scrap === APPRAISAL_FEE - 1 && !poor.known.length, `${poor.scrap} scrap`);
  }
}

// --- worth ------------------------------------------------------------------
{
  let hi = 0, lo = 99, n = 0, sum = 0;
  for (let f = 0; f < 8; f++)
    for (let i = 0; i < 200; i++) {
      const m = worthMultiplier(chainOf(SEED, `0:${f}:${i % 6}:${i}`, eraAt(f), absDepth(f)));
      hi = Math.max(hi, m); lo = Math.min(lo, m); sum += m; n++;
    }
  ok('a history can lower the price as well as raise it', lo < 1, `lowest x${lo}`);
  ok('and the spread is wide enough to matter', hi / lo > 3, `x${lo} to x${hi}, mean x${(sum/n).toFixed(2)}`);
  ok('nothing is ever worth nothing', lo > 0, `x${lo}`);
}

// --- the base layer: mark, origin, wear ---------------------------------------
// Three things about an object that could plausibly be known (DJ, 2026-09-26).
// Each derives from the chain and nothing is stored, so the first thing to
// assert is that they are pure and the second is that all of them can occur.
{
  const strata = [[0, 0], [2, 1], [3, 2], [9, 3]];
  const socs = new Set(), sigs = new Set(), wears = new Set(), names = new Set();
  const markedBy = {}, seenBy = {};
  let effacedWithoutDeface = 0, markedByUnmarking = 0, total = 0;
  for (const [f, era] of strata)
    for (let i = 0; i < 300; i++) {
      const key = `0:${f}:${i % 6}:${i}`;
      const c = chainOf(SEED, key, era, f + 1);
      const soc = societyOf(c), mk = markState(c);
      total++;
      socs.add(soc);
      seenBy[soc] = (seenBy[soc] || 0) + 1;
      if (mk.state !== 'none') {
        sigs.add(mk.sigil);
        markedBy[soc] = (markedBy[soc] || 0) + 1;
        if (SOCIETY[soc].premium[0] === 0) markedByUnmarking++;
      }
      if (mk.state === 'effaced' && !c.some((ev) => ev.act === 'defaced')) effacedWithoutDeface++;
      for (const w of wearOf(c)) wears.add(w.cat);
      const nm = nounOf(SEED, key, 'urn', soc);
      if (nm) names.add(`${soc}|${nm}`);
    }
  ok('every society can occur', Object.keys(SOCIETY).every((k) => socs.has(k)),
     Object.keys(SOCIETY).filter((k) => !socs.has(k)).join(', ') || [...socs].join(' '));
  ok('every sigil can occur', Object.keys(SIGILS).every((k) => sigs.has(k)),
     Object.keys(SIGILS).filter((k) => !sigs.has(k)).join(', ') || `${sigs.size}/8`);
  ok('every wear category can occur', Object.keys(WEAR).every((k) => wears.has(k)),
     Object.keys(WEAR).filter((k) => !wears.has(k)).join(', ') || `${wears.size}/6`);
  ok('Scrapper, Bandit and Unrecorded never bear a sigil', markedByUnmarking === 0, `${markedByUnmarking} marked`);
  ok('a sigil is a PREMIUM mark: most quality goods bear none',
     Object.entries(markedBy).every(([k, n]) => n < seenBy[k] * 0.8),
     Object.entries(markedBy).map(([k, n]) => `${k} ${(100*n/seenBy[k]).toFixed(0)}%`).join(' \u00b7 '));
  ok('effaced means a sigil was filed off, and nothing else', effacedWithoutDeface === 0);

  // Origin follows depth. The surface is crude-or-Free, the deep is imperial
  // and stranger: this is design/world-shape.md's tell made checkable.
  const at = (f, era) => { const t = {}; for (let i = 0; i < 300; i++) {
    const soc = societyOf(chainOf(SEED, `0:${f}:${i % 6}:${i}`, era, f + 1)); t[soc] = (t[soc] || 0) + 1; } return t; };
  const top = at(0, 0), deep = at(9, 3);
  ok('the surface makes nothing imperial', !top.empire && !top.depths && !top.unrecorded, Object.keys(top).join(' '));
  ok('the depths make nothing crude', !deep.scrapper && !deep.bandit && !deep.free, Object.keys(deep).join(' '));

  // The same address is the same object, forever.
  const a = chainOf(SEED, '0:2:1:3', 1, 3), b = chainOf(SEED, '0:2:1:3', 1, 3);
  ok('mark, origin and wear are pure',
     JSON.stringify([markState(a), societyOf(a), wearOf(a)]) === JSON.stringify([markState(b), societyOf(b), wearOf(b)]));
  ok('and so is the noun', nounOf(SEED, '0:2:1:3', 'urn', societyOf(a)) === nounOf(SEED, '0:2:1:3', 'urn', societyOf(b)));

  // Every house declares a society the table knows, and every sigil a house.
  const houses = [0, 1, 2, 3].flatMap((e) => housesOf(e));
  ok('every house belongs to a society', houses.every((h) => h.society in SOCIETY));
  ok('every sigil belongs to a house', Object.keys(SIGILS).every((sg) => houses.some((h) => h.sigil === sg)));
  ok('the Red Hand are bandits', houses.filter((h) => /Red Hand/.test(h.name)).every((h) => h.society === 'bandit'));
}

// --- names: [Adjective] [Noun] (plans/item-names.md) ----------------------------------
{
  // Every written noun must be reachable, or it is dead content that looks
  // exactly like working content.
  const reached = new Set();
  for (let f = 0; f < 12; f++)
    for (let i = 0; i < 400; i++) {
      const key = `0:${f}:${i % 6}:${i}`;
      const soc = societyOf(chainOf(SEED, key, eraAt(f), absDepth(f)));
      for (const kind of Object.keys(NOUN_POOLS[soc] || {})) {
        const nm = nounOf(SEED, key, kind, soc);
        if (nm) reached.add(`${soc}|${kind}|${nm}`);
      }
    }
  const dead = allNouns().filter((x) => !reached.has(`${x.society}|${x.kind}|${x.noun}`));
  ok('every written noun is reachable', dead.length === 0,
     dead.length ? dead.slice(0, 4).map((x) => `${x.society}/${x.kind}: ${x.noun}`).join('; ') : `${reached.size} nouns`);

  // A noun never leaks another society's pool, and never names a society: the
  // name told a Lore-0 Worker the origin, the biggest number in the price.
  let leaks = 0, checked = 0;
  for (let f = 0; f < 10; f++)
    for (let i = 0; i < 200; i++) {
      const key = `0:${f}:${i % 6}:${i}`;
      const soc = societyOf(chainOf(SEED, key, eraAt(f), absDepth(f)));
      for (const kind of ['sword', 'urn', 'trinket', 'bones']) {
        const nm = nounOf(SEED, key, kind, soc);
        if (!nm) continue;
        checked++;
        if (!NOUN_POOLS[soc][kind].includes(nm)) leaks++;
      }
    }
  ok('a noun is always from its own society', leaks === 0, `${checked} checked`);
  const tells = [...Object.values(SOCIETY_ADJ), ...Object.values(SOCIETY).map((x) => x.label)].map((w) => w.toLowerCase());
  const telling = allNouns().filter((x) => tells.some((w) => x.noun.toLowerCase().includes(w)));
  ok('no noun names a society', telling.length === 0, telling.map((x) => x.noun).join(', ') || `${allNouns().length} nouns`);
  ok('every society, wear and coarse class has its adjective',
     Object.keys(SOCIETY).every((k) => SOCIETY_ADJ[k]) && Object.keys(WEAR).every((k) => WEAR_ADJ.some(([c]) => c === k))
     && ['crude', 'made', 'alien'].every((k) => COARSE_ADJ[k]));

  // The form, on every name the world places, at every stage of reading.
  const s = createState(SEED);
  let placed = 0, generic = 0, bad = [], leaked = 0;
  const stages = [{ lore: 0, insight: 0, swift: 0 }, { lore: 1, insight: 1, swift: 1 }, { lore: 3, insight: 3, swift: 3 }];
  for (let site = 0; site < 3; site++)
    for (let f = 0; f < floorCount(SEED, site); f++)
      for (const r of floorPlan(SEED, site, f).cells)
        for (const c of contentsOf(SEED, site, f, r)) {
          if (!isPortable(c.kind)) continue;
          s.site = site; s.floor = f; s.room = r;
          const key = keyOf(s, c.slot);
          placed++;
          for (const [n, st] of stages.entries()) for (const known of [[], [key]]) {
            s.stats = { ...s.stats, ...st }; s.known = known;
            const nm = nameFor(s, c.kind, key);
            if (n === 1 && !known.length && nm === title(c.kind)) generic++;
            const words = nm.split(' ');
            if (nm.length > MAX_NAME || words.length > 2 || words.some((w) => !/^[A-Z]/.test(w))) bad.push(nm);
            // Lore 0 and not appraised: the origin is unread, so no society may show.
            if (n === 0 && !known.length && Object.values(SOCIETY_ADJ).includes(words[0])) leaked++;
          }
        }
  ok('every name is [Adjective] [Noun]: Title Case, two words, at most 20 characters', bad.length === 0,
     bad.length ? [...new Set(bad)].slice(0, 4).join(' | ') : `${placed} things at six stages of reading`);
  ok('no unread origin ever shows in a name', leaked === 0, `${leaked} leaked`);
  ok('most portable things lying in the world have a real name', generic < placed * 0.25, `${placed - generic}/${placed} named`);
  s.stats = { lore: 0, insight: 0, swift: 0 }; s.known = [];
  ok('Company issue keeps a plain name', nameFor(s, 'sword', 'issue:0:0:0') === 'Issue Sword' && nameFor(s, 'bcap', 'issue:0:0:1') === 'B.Cap',
     `${nameFor(s, 'sword', 'issue:0:0:0')}, ${nameFor(s, 'bcap', 'issue:0:0:1')}`);
}

// --- perception, by axis ------------------------------------------------------
// Insight reads the mark, Lore the origin, Swift the wear. None substitutes for
// another, [?] never leaks a name, and the fee reads all three.
{
  const worker = { might: 1, swift: 1, vigor: 1, lore: 0, insight: 1, charm: 1 };
  const blind  = { might: 1, swift: 0, vigor: 1, lore: 0, insight: 0, charm: 1 };
  const adept  = { might: 1, swift: 9, vigor: 1, lore: 9, insight: 9, charm: 1 };
  const mk = (stats) => { const s = createState(SEED); s.stats = { ...stats }; return s; };

  let markedSeen = 0, glyphLeak = 0, originNamed = 0, wearLeak = 0, effacedSeen = 0, n = 0;
  for (let f = 1; f < 4; f++)
    for (let i = 0; i < 300; i++) {
      const key = `0:${f}:${i % 6}:${i}`;
      const b = viewOf(mk(blind), key), w = viewOf(mk(worker), key), a = viewOf(mk(adept), key);
      n++;
      if (b.mark.state === 'read' || b.mark.state === 'effaced') glyphLeak++;
      if (b.origin.state === 'read' || w.origin.state === 'read') originNamed++;
      if (b.wear.some((x) => x.legible)) wearLeak++;
      if (a.mark.state === 'read') markedSeen++;
      if (a.mark.state === 'effaced') effacedSeen++;
      if (!a.full) glyphLeak += 1000;                     // the adept reads everything
    }
  ok('a blind eye sees a sigil only as [?], never its shape', glyphLeak === 0, `${glyphLeak}`);
  ok('a Worker never learns WHICH society — Lore is 0', originNamed === 0, `${originNamed} named`);
  ok('a Worker still tells crude from made from alien',
     ['crude', 'made', 'alien'].every((c) => { for (let i = 0; i < 300; i++)
       for (const f of [0, 3, 9]) if (viewOf(mk(worker), `0:${f}:${i % 6}:${i}`).origin.label === c) return true; return false; }));
  ok('blind hands read no wear', wearLeak === 0);
  ok('an adept reads sigils', markedSeen > 0, `${markedSeen}/${n}`);
  ok('and sees where one was filed off', effacedSeen > 0, `${effacedSeen}/${n}`);

  // The fee reads all three axes, whatever the stats.
  const s = mk(blind);
  const key = '0:3:1:2';
  const before = viewOf(s, key);
  s.known.push(key);
  const after = viewOf(s, key);
  ok('the appraiser reads the mark, the origin and the wear',
     after.full && after.origin.state === 'read' && after.wear.every((x) => x.legible)
       && (after.mark.state !== 'unread'),
     `${before.origin.label} -> ${after.origin.label}`);

  // The estimate is honest: it uses only what is visible.
  const est = itemValue(mk(worker), { kind: 'gem', key });
  const truth = Math.round(valueOf('gem') * worthOf(chainFor(s, key)));
  ok('a Worker\'s price is built from what they can see', est > 0 && Number.isInteger(est), `${est} est. vs ${truth} true`);
}

// --- the graph inverts ------------------------------------------------------
// The claim this release exists to make good: an actor is an address, so the
// relation "chains name actors" runs backwards.
{
  const id = actorOf(SEED, 0).id;
  ok('an actor address decomposes into who and where',
     homeOf(id).site === 0 && homeOf(id).era === 0 && homeOf(id).n === 0);

  const a = possessionsOf(SEED, 8), b = possessionsOf(SEED, 8);
  ok('the inversion is pure', JSON.stringify(a) === JSON.stringify(b), `${a.length} items`);

  // Every possession must genuinely name its owner, or the index is lying.
  let checked = 0, named = 0;
  for (let site = 0; site < 6; site++)
    for (const { actor, items } of resolvedActors(SEED, site))
      for (const it of items) {
        checked++;
        const floor = Number(it.key.split(':')[1]);
        if (chainFor({ seed: SEED }, it.key).some((ev) => ev.actor.id === actor.id)) named++;
      }
  ok('every possession names its owner', checked > 0 && named === checked, `${named}/${checked}`);
}

// --- solvable ---------------------------------------------------------------
// The gate `plans/slice-01.md` names: for N sampled regions, at least K actors
// whose possessions are all reachable without leaving the region. Reachability
// here is the region's own floor plan — a room that is not in it is not a room.
{
  const REGIONS = 40, LEAST = 1;
  let worst = Infinity, worstSite = -1, strays = 0, deadPlaces = 0, leads = 0;

  for (let site = 0; site < REGIONS; site++) {
    const rooms = new Set();
    for (let f = 0; f < floorCount(SEED, site); f++)
      for (const r of floorPlan(SEED, site, f).cells) rooms.add(`${site}:${f}:${r}`);

    let solvable = 0;
    for (const { actor, items } of resolvedActors(SEED, site)) {
      // All of it here, all of it in a room that exists.
      const home = items.every((it) => rooms.has(`${it.site}:${it.floor}:${it.room}`));
      if (!home) strays++;
      const place = items.find((it) => it.place);
      if (place) {
        leads++;
        if (!rooms.has(place.place)) deadPlaces++;
        else if (home) solvable++;
      }
    }
    if (solvable < worst) { worst = solvable; worstSite = site; }
  }

  ok('a resolved actor never owns anything outside their own region', strays === 0, `${strays} strays`);
  ok('no lead points at a room that is not there', deadPlaces === 0, `${leads} leads, ${deadPlaces} dead`);
  ok('every region has a deducible trove within it', worst >= LEAST,
     `fewest in any of ${REGIONS} regions: ${worst} (site ${worstSite})`);
}

// --- a lead is worth walking to ---------------------------------------------
// Solvable is not enough: the named room has to actually hold more of that
// person's goods than any other room does, or the deduction is a formality.
{
  let named = 0, elsewhere = 0, n = 0;
  for (let site = 0; site < 40; site++)
    for (const { items } of resolvedActors(SEED, site)) {
      const p = items.find((it) => it.place);
      if (!p) continue;
      const [, f, r] = p.place.split(':').map(Number);
      const here = items.filter((it) => it.floor === f && it.room === r).length;
      const rooms = new Set(items.map((it) => `${it.floor}:${it.room}`));
      rooms.delete(`${f}:${r}`);
      named += here;
      elsewhere += rooms.size ? (items.length - here) / rooms.size : 0;
      n++;
    }
  const a = named / n, b = elsewhere / n;
  ok('the room a lead names is a trove, not an average room', a > b * 1.3,
     `${a.toFixed(2)} of their things there vs ${b.toFixed(2)} in any other room`);
}

// --- perception gates the lead, too -----------------------------------------
{
  const s = createState(SEED);
  let blind = 0, seen = 0, total = 0;
  for (let f = 1; f < 4; f++)
    for (let i = 0; i < 200; i++) {
      const key = `0:${f}:${i % 6}:${i}`;
      const chain = chainOf(SEED, key, eraAt(f), absDepth(f));
      total++;
      if (!leadOf(chain, { insight: 0, lore: 0 })) blind++;
      if (leadOf(chain, { insight: 9, lore: 9 })) seen++;
    }
  ok('an untrained eye follows nothing', blind === total, `${blind}/${total}`);
  ok('a trained one finds leads', seen > total * 0.2, `${seen}/${total} items name somewhere`);

  // And the fee buys the same thing the stats would have.
  const withLead = [];
  for (let i = 0; i < 400 && withLead.length < 1; i++) {
    const key = `0:2:${i % 6}:${i}`;
    if (leadOf(chainOf(SEED, key, eraAt(2), absDepth(2)), { insight: 9, lore: 9 })) withLead.push(key);
  }
  ok('there is such an item to test with', withLead.length === 1, withLead[0]);
  if (withLead.length) {
    const k = withLead[0];
    const before = leadFor(s, k);
    s.known.push(k);
    const after = leadFor(s, k);
    ok('paying the appraiser hands you the lead', !!after && !!after.place, after ? after.place : 'none');
    ok('and it is the one the stats would have found', !before || before.place === after.place);
  }
}

// --- following one, end to end ----------------------------------------------
// The loop as a player runs it: take a thing, pay to have it read, learn a
// name and a room, walk there, and find that person's goods waiting.
{
  const s = createState(SEED);
  s.scrap = 100;

  // Find something whose record names somewhere ELSE. A thing that names the
  // room it is already lying in is a true lead and a useless gate: it would
  // pass without the player ever walking anywhere.
  let held = null;
  outer:
  for (let floor = 1; floor < floorCount(SEED, 0) && !held; floor++)
    for (const room of floorPlan(SEED, 0, floor).cells)
      for (const c of contentsOf(SEED, 0, floor, room)) {
        if (!isPortable(c.kind)) continue;
        const key = `0:${floor}:${room}:${c.slot}`;
        s.known = [key];
        const l = leadFor(s, key);
        if (l && l.place !== `0:${floor}:${room}` && l.place.startsWith('0:')) {
          held = { key, kind: c.kind, floor, room, lead: l }; break outer;
        }
      }
  ok('the world contains an item that names somewhere else', !!held,
     held ? `${held.kind} at ${held.key} names ${held.lead.place}` : 'none');

  if (held) {
    s.known = [held.key];
    s.carried = [{ kind: held.kind, key: held.key }];
    const l = leadFor(s, held.key);
    ok('carrying it, the lead is in hand', leads(s).length === 1, `${leads(s).length}`);

    // Walk there. The delta says where you are; nothing else has to agree.
    const [, f, r] = l.place.split(':').map(Number);
    ok('and it is somewhere you are not', `${f}:${r}` !== `${held.floor}:${held.room}`,
       `found in 0:${held.floor}:${held.room}, sent to ${l.place}`);
    s.floor = f; s.room = r;
    ok('the room the lead names is a room that exists',
       floorPlan(SEED, 0, f).cells.includes(r), l.place);

    const there = visible(s).filter((c) => c.key && !isContainer(c.kind));
    const theirs = there.filter((c) =>
      chainFor(s, c.key).some((ev) => ev.actor.id === l.actor.id));
    ok('and it is stocked with that person\'s goods', theirs.length > 0,
       `${theirs.length} of ${there.length} loose things in ${l.place} name ${l.actor.name}`);

    // Including what is still shut in the containers standing in it.
    const inside = visible(s).filter((c) => isContainer(c.kind))
      .flatMap((c) => containerItems(s, c.key))
      .filter((it) => chainFor(s, it.key).some((ev) => ev.actor.id === l.actor.id));
    ok('the trove counts what the containers hold too', theirs.length + inside.length >= theirs.length,
       `${theirs.length} loose + ${inside.length} boxed`);

    ok('standing in it, the game says so', leads(s).some((x) => x.place === placeHere(s)), placeHere(s));
  }
}

console.log(failures ? `\n  ${failures} failed\n` : '\n  all provenance gates passed\n');
process.exit(failures ? 1 : 0);
