import { AccordFamily } from "../constants/accords";
import type { IndexedEntry } from "../services/catalogCache";
import { accordProfile } from "./accordProfile";

// Groups the catalog by scent family for "Explore by scent family", and
// picks the day's "Scent of the Day". Both run on the catalog already on
// the device, so they cost no database reads.

export type FamilyMatch = { entry: IndexedEntry; percent: number };

// Built once per catalog array (the catalog is replaced, not mutated, when
// it refreshes, so a WeakMap keyed by the array is enough).
const indexes = new WeakMap<IndexedEntry[], Map<AccordFamily, FamilyMatch[]>>();

// Every bottle whose accords lean toward a family, strongest share first.
// A bottle counts for a family when that family is at least 25% of it, so
// "Woody" isn't padded with florals that have one cedar note.
export function familyIndex(catalog: IndexedEntry[]) {
  const hit = indexes.get(catalog);
  if (hit) return hit;
  const byFamily = new Map<AccordFamily, FamilyMatch[]>();
  for (const entry of catalog) {
    if (entry.accords.length === 0) continue;
    for (const share of accordProfile({ accords: entry.accords }, 3)) {
      if (share.percent < 25) continue;
      const list = byFamily.get(share.family) ?? [];
      list.push({ entry, percent: share.percent });
      byFamily.set(share.family, list);
    }
  }
  byFamily.forEach((list) =>
    list.sort((a, b) => b.percent - a.percent || a.entry.name.localeCompare(b.entry.name)),
  );
  indexes.set(catalog, byFamily);
  return byFamily;
}

// Today's date as a number (local time), e.g. 20261201.
function dayNumber(date: Date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

// A small, stable integer hash so a given day always lands on the same
// bottle for everyone, and the next day jumps somewhere unrelated.
function hash(n: number) {
  let x = n ^ 0x5bd1e995;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return (x ^ (x >>> 15)) >>> 0;
}

// The same pick all day, for every collector. Only bottles with at least
// three accords qualify, so the card always has a full accord breakdown.
export function scentOfTheDay(catalog: IndexedEntry[], date = new Date()) {
  const pool = catalog.filter((f) => f.accords.length >= 3);
  if (pool.length === 0) return null;
  const sorted = [...pool].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sorted[hash(dayNumber(date)) % sorted.length];
}
