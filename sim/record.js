// L3: the record, as this character can read it. A key IS an address, so a
// chain is computable from a reference alone; what you can make of it is a
// matter of Keen, Lore, and what the appraiser has read to you. Nothing here
// is stored — a lead is derived every time, so the delta never learns what
// you have worked out.
//
// One of four files that were `sim/interact.js`. This one answers: what does
// the RECORD say, to me?

import { ERAS, eraFor, absDepth } from '../core/gen.js';
import { chainOf, marksOf, readMarks, worthOf, describe,
         leadOf, placeLabel, possessionsOf, occupantOf,
         societyOf, markState, wearOf, SOCIETY, SIGILS, WEAR, EFFACED_TIER, SIGIL_WORTH } from '../core/provenance.js';
import { nameOf } from '../core/names.js';
import { valueOf, labelOf } from '../core/items.js';

// --- provenance, as the game sees it ---------------------------------------
// The key IS the address, so a chain is computable from a reference alone.

export function chainFor(s, key) {
  const floor = Number(String(key).split(':')[1]);
  const depth = absDepth(floor);
  return chainOf(s.seed, key, ERAS.indexOf(eraFor(depth)), depth);
}

export const marksFor = (s, key) => readMarks(marksOf(chainFor(s, key)), s.stats);

// What a thing is called. Society × kind, from its own address; a kind with no
// pool for that society keeps its plain label, which is how a chest stays a
// chest without a hole showing.
export const nameFor = (s, kind, key) =>
  (key !== undefined && nameOf(s.seed, key, kind, societyOf(chainFor(s, key)))) || labelOf(kind);

// --- the base layer, as THIS character reads it ------------------------------
// Three axes, three readers, four mark states. Nothing stored: `known` is the
// only input that is not a stat, and it is the appraiser's receipt.
//
//   mark    Insight reads the shape.   [Þ] read · [?] unread · [—] effaced · none
//   origin  Lore names the society.    read, or the coarse class: crude / made / alien
//   wear    Swift reads the history.   each category read or [?]
//
// `full` is what the old `assessed` meant: every axis read, so the price is
// the real one rather than an estimate from what can be seen.
export function viewOf(s, key, kind) {
  const chain = chainFor(s, key);
  const known = s.known.includes(key);
  const st = s.stats || {};
  const society = societyOf(chain), S = SOCIETY[society];

  const mk = markState(chain);
  let mark;
  if (mk.state === 'none') mark = { state: 'none' };
  else if (mk.state === 'effaced')
    mark = (known || (st.insight || 0) >= EFFACED_TIER) ? { state: 'effaced' } : { state: 'unread' };
  else
    mark = (known || (st.insight || 0) >= SIGILS[mk.sigil].tier)
      ? { state: 'read', sigil: mk.sigil, glyph: SIGILS[mk.sigil].glyph }
      : { state: 'unread' };

  const originRead = known || (st.lore || 0) >= S.tier;
  const origin = originRead
    ? { state: 'read', society, label: S.label }
    : { state: 'coarse', label: S.coarse };

  const wear = wearOf(chain).map((w) => ({ cat: w.cat, label: w.label, worth: w.worth,
                                           legible: known || (st.swift || 0) >= w.tier }));

  const full = known || (mark.state !== 'unread' && originRead && wear.every((w) => w.legible));
  return { name: kind ? nameFor(s, kind, key) : null, mark, origin, wear, full, society, known };
}

// Every axis read, by stat or by fee. The price shown is then the true one.
export const assessed = (s, key) => viewOf(s, key).full;

// The price. Full when every axis is read; otherwise an ESTIMATE that counts
// only what this character can actually see — a sigil they can read, wear they
// can name — and treats the rest as neutral. So a marked thing prices higher for
// a Worker before anyone tells them why, and the appraiser's fee buys the one
// number that moves it most: the origin band.
export function itemValue(s, ref) {
  const base = valueOf(ref.kind);
  const v = viewOf(s, ref.key);
  if (v.full) return Math.round(base * worthOf(chainFor(s, ref.key)));
  let m = 1;
  if (v.mark.state === 'read') m *= SIGIL_WORTH;
  if (v.origin.state === 'read') m *= SOCIETY[v.society].band;
  let w = 1;
  for (const x of v.wear) if (x.legible) w += x.worth;
  return Math.max(1, Math.round(base * m * Math.max(0.3, w)));
}

export const readOut = (s, key) => describe(chainFor(s, key), s.stats);

// An appraised record is read TO you, so it is read in full. That is what the
// fee buys, and it is why a low-Keen character can still follow a thread.
const READ_ALL = { insight: 9, lore: 9 };

// The payoff: a legible mark names a person, and that person lies somewhere
// real. Null when this character cannot read far enough to get a name — which
// is most of the time, early, and is the point.
export function leadFor(s, key) {
  return leadOf(chainFor(s, key), s.known.includes(key) ? READ_ALL : s.stats);
}

export { placeLabel };

// Everything of that person's still lying where it was left. Taken things drop
// out, so a trove you have already emptied stops advertising itself.
export function troveFor(s, actorId) {
  const taken = new Set(s.taken);
  return possessionsOf(s.seed, actorId).filter((it) => !taken.has(it.key));
}

// Every lead you are actually carrying. This is the reason to look in your own
// pack before deciding which way to walk, and it is derived — nothing about a
// lead is stored, so the delta never learns what you have worked out.
export function leads(s) {
  const out = [], seen = new Set();
  for (const ref of [...s.carried, ...s.stash]) {
    const l = leadFor(s, ref.key);
    if (!l || !l.place) continue;
    const tag = `${l.actor.id}|${l.place}`;
    if (seen.has(tag)) continue;
    seen.add(tag);
    out.push({ ...l, from: ref });
  }
  return out;
}

export const placeHere = (s) => `${s.site}:${s.floor}:${s.room}`;
export const atPlace = (s, place) => place === placeHere(s);

// Whose room this is. Standing in a grave you were sent to is worth saying so.
export const occupantHere = (s) =>
  s.floor < 0 ? null : occupantOf(s.seed, s.site, s.floor, s.room, ERAS.indexOf(eraFor(absDepth(s.floor))));

export const haulValue = (s) => s.carried.reduce((n, r) => n + itemValue(s, r), 0);
export const APPRAISAL_FEE = 6;
