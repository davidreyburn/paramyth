// L1: what things are CALLED (plans/item-names.md). A name is
//
//   [Adjective] [Noun]
//
// in Title Case, two words (a hyphenated compound is one), at most 20
// characters. The NOUN says what the thing is: chosen once per address from its
// society's pool, so the same pot is the same pot forever. The ADJECTIVE is the
// best thing the person looking can READ about it, so a name gets better as you
// learn, the roguelike way:
//
//   1. its origin, if read (Lore, or the appraiser)   Aurelion Sabre
//   2. else its strongest legible wear (Swift)          Inscribed Sabre
//   3. else what anyone can see (the coarse class)      Fine Sabre
//
// The few that the appraiser proves belonged to someone notable take that
// person's name instead: "Meg's Sabre". The possessive is reserved for them.
//
// No noun names a society: a name that said "Aurelion" to a Worker with Lore 0
// gave away the biggest number in the price for free (30 of the 98 old names did).
//
// Content, not code: every noun was chosen, most of them from the old names
// with the society taken out. Only the (society, kind) pairs that can occur
// are filled; a pair with no pool keeps its plain label.

import { hpick } from './addr.js';

export const NOUN_POOLS = {
  scrapper: {
    pot:     ['Cookpot', 'Tar-Bucket', 'Stewpot'],
    bones:   ['Dog-Bones', 'Finger-Bones'],
    trinket: ['Buckle', 'Whistle', 'Charm'],
  },
  bandit: {
    pot:     ['Kettle', 'Camp-Pot'],
    bones:   ['Neck-Bones', 'Bones'],
    trinket: ['Purse-String', 'Armband', 'Ring'],
  },
  free: {
    pot:     ['Crock', 'Billy-Can', 'Jug'],
    bones:   ['Bones', 'Ribs'],
    trinket: ['Token', 'Market-Weight', 'Saint'],
  },
  outer: {
    pot:     ['Salt-Jar', 'Pot'],
    urn:     ['Shell-Urn', 'Ash-Jar'],
    bones:   ['Whalebone', 'Bones'],
    trinket: ['Cowries', 'Compass-Stone', 'Earring'],
    key:     ['Chest-Key', 'Ship-Key'],
    gem:     ['Pearl', 'Agate'],
    sword:   ['Cutlass', 'Hook-Blade'],
  },
  aurelion: {
    pot:     ['Mess-Pot', 'Cauldron'],
    urn:     ['War-Urn', 'Ash-Urn', 'Funeral-Urn'],
    bones:   ['Bones', 'Skull'],
    trinket: ['Badge', 'Oath-Ring', 'Medal'],
    key:     ['Armoury-Key', 'Gate-Key'],
    gem:     ['Garnet', 'Signet'],
    sword:   ['Sabre', 'Short-Sword', 'Longsword'],
  },
  empire: {
    pot:     ['Ink-Pot', 'Bowl'],
    urn:     ['Reliquary', 'Ash-Urn', 'Canopic-Jar'],
    bones:   ['Bones', 'Skull'],
    trinket: ['Sun-Disc', 'Seal', 'Token'],
    key:     ['Vault-Key', 'Cipher-Key'],
    gem:     ['Topaz', 'Sapphire'],
    crystal: ['Crystal', 'Prism'],
    sword:   ['Gladius', 'Blade', 'Sun-Sword'],
  },
  depths: {
    urn:     ['Vessel', 'Black-Urn'],
    bones:   ['Bones', 'Remnants'],
    crystal: ['Shard', 'Crystal'],
    gem:     ['Eye-Gem', 'Humstone'],
    trinket: ['Token', 'Ring'],
    key:     ['Key', 'Tooth-Key'],
  },
  // Unrecorded is told apart by WHAT IT IS: a seamless vessel is not mistaken
  // for a scrapper's cookpot, and the adjective says so once it is read.
  unrecorded: {
    urn:     ['Vessel', 'Jar'],
    bones:   ['Bones', 'Long-Bones'],
    crystal: ['Crystal', 'Shard'],
    gem:     ['Ring', 'Stone'],
    trinket: ['Device', 'Fold'],
    key:     ['Key', 'Keyform'],
  },
};

// The adjectives. Society: when its origin is read. Free Kingdoms are Silver
// and the Outer Lands Outer (David, 2026-11-28).
export const SOCIETY_ADJ = {
  scrapper: 'Scrap', bandit: 'Bandit', free: 'Silver', aurelion: 'Aurelion',
  empire: 'Imperial', outer: 'Outer', depths: 'Deep', unrecorded: 'Seamless',
};
// Wear: when Swift reads it. In order of strength (what it does to a price),
// strongest first, so the one that matters most names the thing.
export const WEAR_ADJ = [
  ['effacement', 'Scoured'], ['inscribed', 'Inscribed'], ['repair', 'Mended'],
  ['grave-dirt', 'Buried'], ['staining', 'Stained'], ['polish', 'Worn'],
];
// What anyone can see.
export const COARSE_ADJ = { crude: 'Crude', made: 'Fine', alien: 'Strange' };

export const MAX_NAME = 20;
export const title = (s) => String(s).replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

// The noun for one address. Null when no pool exists, so the caller keeps the
// kind's plain label rather than this file inventing one.
export function nounOf(seed, key, kind, society) {
  const pool = NOUN_POOLS[society] && NOUN_POOLS[society][kind];
  if (!pool || !pool.length) return null;
  const str = String(key);
  let acc = 0;
  for (let i = 0; i < str.length; i++) acc = (acc * 31 + str.charCodeAt(i)) >>> 0;
  return hpick(pool, seed, acc, 0xa010);
}

// The adjective from what is read: { origin: {state, society, label}, wear: [{cat, legible}] },
// the shape sim/record.js viewOf() returns.
export function adjectiveOf(view) {
  if (view.origin.state === 'read') return SOCIETY_ADJ[view.origin.society];
  const legible = new Set(view.wear.filter((w) => w.legible).map((w) => w.cat));
  for (const [cat, adj] of WEAR_ADJ) if (legible.has(cat)) return adj;
  return COARSE_ADJ[view.origin.label] || 'Fine';
}

// Every noun in the table, for the coverage gate: a noun nothing can reach is
// dead content that looks exactly like working content.
export function allNouns() {
  const out = [];
  for (const [society, kinds] of Object.entries(NOUN_POOLS))
    for (const [kind, nouns] of Object.entries(kinds))
      for (const noun of nouns) out.push({ society, kind, noun });
  return out;
}
