import { AccordFamily } from "../constants/accords";

// Turns what we know about a fragrance into its accord families with
// percentages, e.g. [{ family: "woody", percent: 46 }, ...].
//
// Sources, best first:
// 1. Catalog accords (Fragrantica style: "warm spicy", "woody", "vanilla"),
//    which are listed strongest first.
// 2. Notes, split into top / heart / base when we have the catalog tiers.
//    Base notes count most (1 / 2 / 3), since they last longest.
// 3. Free-text notes the user typed, all weighted the same.

export type AccordShare = { family: AccordFamily; percent: number };

// Checked in this order, so specific words win over general ones
// ("fresh spicy" is spicy, not fresh; "white floral" is floral).
const KEYWORDS: [AccordFamily, string[]][] = [
  // Exceptions that would otherwise match a broader word below.
  ["floral", ["orange blossom", "orange flower"]],
  ["leather-smoky", ["leather", "smok", "birch", "tobacco", "cade", "suede", "burnt", "animalic"]],
  ["gourmand-sweet", ["vanilla", "tonka", "caramel", "praline", "coffee", "honey", "chocolate", "cacao", "cocoa", "sweet", "almond", "gourmand", "sugar", "rum", "whiskey", "nutty", "lactonic", "milk", "coconut", "beeswax"]],
  ["amber-oriental", ["amber", "labdanum", "benzoin", "myrrh", "incense", "ambroxan", "ambrox", "balsam", "resin", "oriental", "tolu", "olibanum", "frankincense", "opoponax"]],
  ["spicy", ["spic", "pepper", "cardamom", "cinnamon", "saffron", "clove", "nutmeg", "ginger", "cumin", "anise"]],
  ["citrus", ["citrus", "bergamot", "lemon", "mandarin", "grapefruit", "orange", "lime", "yuzu", "neroli", "petitgrain", "tangerine", "citron"]],
  ["fresh-aquatic", ["aquatic", "marine", "sea ", "sea notes", "salt", "calone", "ozon", "water", "rain", "fresh", "mineral", "metallic", "clean"]],
  ["green-aromatic", ["green", "aromatic", "lavender", "sage", "rosemary", "mint", "basil", "galbanum", "fig leaf", "herb", "tea", "violet leaf", "grass", "conifer", "pine", "camphor", "terpen", "thyme"]],
  ["floral", ["floral", "rose", "jasmine", "iris", "tuberose", "blossom", "violet", "peony", "lily", "magnolia", "ylang", "gardenia", "orchid", "freesia", "lilac", "geranium", "mimosa", "osmanthus"]],
  ["fruity", ["fruit", "apple", "pear", "peach", "blackcurrant", "cassis", "raspberry", "plum", "cherry", "berry", "tropical", "pineapple", "mango", "fig", "apricot", "melon", "lychee"]],
  ["woody", ["wood", "cedar", "sandal", "vetiver", "patchouli", "oud", "agarwood", "guaiac", "earthy", "moss", "cypress", "papyrus", "cashmeran", "iso e"]],
  ["powdery-musky", ["musk", "powder", "heliotrope", "ambrette", "aldehyd", "soap", "cotton", "orris"]],
];

export function familyForTerm(term: string): AccordFamily | null {
  const t = ` ${term.toLowerCase().trim()} `;
  for (const [family, words] of KEYWORDS) {
    if (words.some((w) => t.includes(w))) return family;
  }
  return null;
}

export type AccordSource = {
  accords?: string[] | null;
  notesTop?: string[] | null;
  notesMiddle?: string[] | null;
  notesBase?: string[] | null;
  // Comma-separated, as typed or as stored on a collection item.
  notes?: string | null;
};

const cache = new Map<string, AccordShare[]>();

export function accordProfile(source: AccordSource, max = 4): AccordShare[] {
  const key = JSON.stringify(source);
  const hit = cache.get(key);
  if (hit) return hit.slice(0, max);

  const scores = new Map<AccordFamily, number>();
  const add = (term: string, weight: number) => {
    const family = familyForTerm(term);
    if (family) scores.set(family, (scores.get(family) ?? 0) + weight);
  };

  const accords = (source.accords ?? []).filter(Boolean);
  if (accords.length > 0) {
    // Strongest first: 1st accord counts most, then tapering off.
    accords.forEach((a, i) => add(a, Math.max(1, 6 - i)));
  } else if (
    source.notesTop?.length ||
    source.notesMiddle?.length ||
    source.notesBase?.length
  ) {
    source.notesTop?.forEach((n) => add(n, 1));
    source.notesMiddle?.forEach((n) => add(n, 2));
    source.notesBase?.forEach((n) => add(n, 3));
  } else if (source.notes) {
    source.notes
      .split(/[,;\n]/)
      .map((n) => n.trim())
      .filter(Boolean)
      .forEach((n) => add(n, 1));
  }

  const total = [...scores.values()].reduce((a, b) => a + b, 0);
  const result = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([family, score]) => ({
      family,
      percent: Math.max(1, Math.round((score / total) * 100)),
    }));

  if (cache.size > 2000) cache.clear();
  cache.set(key, result);
  return result.slice(0, max);
}

// Just the families, for auras (2–3 blobs).
export function auraFamilies(source: AccordSource): AccordFamily[] {
  return accordProfile(source, 3).map((s) => s.family);
}
