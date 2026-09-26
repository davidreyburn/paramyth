// L1: what things are CALLED. A name is society × kind, chosen once per
// address and never stored — so the same pot is the same pot forever, and a
// "notched hanger" is always a bandit's blade and never Aurelion's.
//
// Content, not code. Every entry here was chosen, not generated: "Aurelion
// arming sword" and "notched cleaver" are good BECAUSE somebody picked them, and
// a mad-lib would flatten the exact texture this table exists to supply.
//
// Only the (society, kind) pairs that can actually occur are filled. A pair
// with no pool falls back to the kind's plain label, which is how containers,
// furniture and Company issue stay generic without a hole showing.

import { h, hpick } from './addr.js';

export const NAME_POOLS = {
  scrapper: {
    pot:     ['cracked cookpot', 'tar-bucket', 'dented stewpot'],
    bones:   ['dog bones', 'a scrapper’s finger-bones'],
    trinket: ['bent buckle', 'tin whistle', 'knucklebone charm'],
  },
  bandit: {
    pot:     ['stolen kettle', 'camp-pot, blackened'],
    bones:   ['a hanged man’s bones', 'picked-over bones'],
    trinket: ['cut purse-string', 'red-dyed armband', 'looted ring, resized'],
  },
  free: {
    pot:     ['Ashmark stoneware pot', 'Company billy-can', 'glazed crock'],
    bones:   ['a Company man’s bones', 'labourer’s bones'],
    trinket: ['Company token', 'Ashmark market-weight', 'tin saint'],
  },
  outer: {
    pot:     ['Isles salt-jar', 'sea-glazed pot'],
    urn:     ['shell-lidded urn', 'Isles ash-jar'],
    bones:   ['a sailor’s bones', 'whalebone fragments'],
    trinket: ['cowrie string', 'Isles compass-stone', 'sailor’s ear-ring'],
    key:     ['sea-chest key', 'verdigris ship-key'],
    gem:     ['uneven pearl', 'sea-agate'],
    sword:   ['Isles cutlass', 'hooked boarding-blade'],
  },
  aurelion: {
    pot:     ['cohort mess-pot', 'field cauldron'],
    urn:     ['war-dead urn', 'Cohort ash-urn', 'Grimhaven funerary urn'],
    bones:   ['a lanceman’s bones', 'a shieldbearer’s bones'],
    trinket: ['Cohort badge', 'oath-ring', 'campaign medal'],
    key:     ['armoury key', 'Grimhaven gate-key'],
    gem:     ['oath-garnet', 'signet stone'],
    sword:   ['Aurelion arming sword', 'Cohort short-sword', 'lancer’s sabre'],
  },
  empire: {
    pot:     ['Archive ink-pot', 'temple offering-bowl'],
    urn:     ['reliquary urn', 'Ascension ash-urn', 'Vault canopic jar'],
    bones:   ['an anointed’s bones', 'a Keeper’s bones'],
    trinket: ['sun-disc', 'Archive seal', 'Warden’s token'],
    key:     ['Vault key', 'Archive cipher-key'],
    gem:     ['sun-topaz', 'Vault sapphire'],
    crystal: ['Ascension crystal', 'temple prism'],
    sword:   ['imperial gladius', 'Warden’s blade', 'sun-etched sword'],
  },
  depths: {
    urn:     ['unnumbered vessel', 'sealed black urn'],
    bones:   ['bones that are not bones', 'the unnumbered’s bones'],
    crystal: ['hollow-crowned crystal', 'deep-lit shard'],
    gem:     ['eyeless gem', 'stone that hums'],
    trinket: ['Apostle’s token', 'ring of no metal'],
    key:     ['key to nothing found', 'nine-toothed key'],
  },
  // Unrecorded is told apart by WHAT IT IS, not by a stamp: it bears no sigil
  // and needs none, because a seamless vessel is not mistakable for a
  // scrapper's cookpot. "Physically unheard of" (DJ) is a name until it earns
  // a sprite.
  unrecorded: {
    urn:     ['seamless vessel', 'jar with no seam'],
    bones:   ['bones of no animal', 'too-long bones'],
    crystal: ['crystal, warm to the touch', 'wrong-angled crystal'],
    gem:     ['ring of black glass', 'stone that is not a stone'],
    trinket: ['thing of unknown use', 'folded metal'],
    key:     ['key with no wards', 'a shape like a key'],
  },
};

// The name for one address. Null when no pool exists, so the caller can fall
// back to the kind's label rather than this file inventing one.
export function nameOf(seed, key, kind, society) {
  const pool = NAME_POOLS[society] && NAME_POOLS[society][kind];
  if (!pool || !pool.length) return null;
  const str = String(key);
  let acc = 0;
  for (let i = 0; i < str.length; i++) acc = (acc * 31 + str.charCodeAt(i)) >>> 0;
  return hpick(pool, seed, acc, 0xa010);
}

// Every name in the table, for the coverage gate: a name nothing can reach is
// dead content that looks exactly like working content.
export function allNames() {
  const out = [];
  for (const [society, kinds] of Object.entries(NAME_POOLS))
    for (const [kind, names] of Object.entries(kinds))
      for (const name of names) out.push({ society, kind, name });
  return out;
}
