// Hand-drawn bottle illustrations (assets/bottles/*.svg), shown whenever a
// fragrance has no real photo. Matched by brand + name rather than by
// database ID, so the same drawing appears for the catalog entry, for
// bottles people add from the catalog, and for bottles typed in by hand.
//
// To add a bottle: put the SVG in assets/bottles/ and add an entry below.
// (Keep arc flags in SVG paths separated by spaces, e.g. "a6 6 0 0 1 ...";
// iOS's SVG decoder can misread the compact form.)

type Entry = {
  brand: string; // normalized, see normalize()
  names: string[]; // normalized; first one is the main name
  art: number; // what require() returns for a bundled image
};

const ENTRIES: Entry[] = [
  { brand: "dior", names: ["sauvage"], art: require("../../assets/bottles/dior-sauvage.svg") },
  { brand: "creed", names: ["aventus"], art: require("../../assets/bottles/creed-aventus.svg") },
  {
    brand: "maisonfranciskurkdjian",
    names: ["baccaratrouge540", "br540"],
    art: require("../../assets/bottles/mfk-baccarat-rouge-540.svg"),
  },
  { brand: "parfumsdemarly", names: ["layton"], art: require("../../assets/bottles/pdm-layton.svg") },
  {
    brand: "rabanne",
    names: ["1million", "onemillion"],
    art: require("../../assets/bottles/rabanne-1-million.svg"),
  },
  {
    brand: "chanel",
    names: ["bleudechanel"],
    art: require("../../assets/bottles/chanel-bleu-de-chanel.svg"),
  },
  {
    brand: "chanel",
    names: ["no5", "n5", "nr5", "number5", "chanelno5"],
    art: require("../../assets/bottles/chanel-no-5.svg"),
  },
  {
    brand: "armani",
    names: ["acquadigio", "acquadigiopourhomme"],
    art: require("../../assets/bottles/armani-acqua-di-gio.svg"),
  },
  { brand: "jeanpaulgaultier", names: ["lemale"], art: require("../../assets/bottles/jpg-le-male.svg") },
  { brand: "lelabo", names: ["santal33"], art: require("../../assets/bottles/le-labo-santal-33.svg") },

  // Batch 2
  {
    brand: "lancome",
    names: ["lavieestbelle"],
    art: require("../../assets/bottles/lancome-la-vie-est-belle.svg"),
  },
  {
    brand: "carolinaherrera",
    names: ["goodgirl"],
    art: require("../../assets/bottles/carolina-herrera-good-girl.svg"),
  },
  { brand: "yvessaintlaurent", names: ["libre"], art: require("../../assets/bottles/ysl-libre.svg") },
  { brand: "mugler", names: ["angel"], art: require("../../assets/bottles/mugler-angel.svg") },
  { brand: "mugler", names: ["alien"], art: require("../../assets/bottles/mugler-alien.svg") },
  { brand: "viktorandrolf", names: ["flowerbomb"], art: require("../../assets/bottles/vr-flowerbomb.svg") },
  {
    brand: "tomford",
    names: ["tobaccovanille", "tobaccovanilla"],
    art: require("../../assets/bottles/tom-ford-tobacco-vanille.svg"),
  },
  { brand: "versace", names: ["eros"], art: require("../../assets/bottles/versace-eros.svg") },
  { brand: "marcjacobs", names: ["daisy"], art: require("../../assets/bottles/marc-jacobs-daisy.svg") },
  { brand: "dior", names: ["jadore"], art: require("../../assets/bottles/dior-jadore.svg") },
];

// Different spellings of the same house in the catalog and in what people type.
const BRAND_ALIASES: Record<string, string> = {
  christiandior: "dior",
  pacorabanne: "rabanne",
  giorgioarmani: "armani",
  mfk: "maisonfranciskurkdjian",
  franciskurkdjian: "maisonfranciskurkdjian",
  pdm: "parfumsdemarly",
  jpg: "jeanpaulgaultier",
  ysl: "yvessaintlaurent",
  saintlaurent: "yvessaintlaurent",
  thierrymugler: "mugler",
  viktorrolf: "viktorandrolf",
  vandr: "viktorandrolf",
  lancomeparis: "lancome",
  herrera: "carolinaherrera",
};

// Concentration words that don't change the bottle enough to need their
// own drawing, e.g. "Sauvage Eau de Parfum" uses the Sauvage art.
const CONCENTRATION_SUFFIXES = [
  "extraitdeparfum",
  "eaudeparfum",
  "eaudetoilette",
  "eaudecologne",
  "extrait",
  "parfum",
  "cologne",
  "edp",
  "edt",
];

// "Acqua di Giò" -> "acquadigio", "N°5" -> "n5", "Dolce&Gabbana" -> "dolceandgabbana".
// normalize("NFD") splits accented letters into letter + accent mark, and
// the first replace() drops the accent marks.
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

// Built once: "brand|name" -> art.
const LOOKUP = new Map<string, number>();
for (const entry of ENTRIES) {
  for (const name of entry.names) LOOKUP.set(`${entry.brand}|${name}`, entry.art);
}

export function bottleArtFor(
  brand?: string | null,
  name?: string | null,
): number | null {
  if (!name) return null;
  const rawBrand = normalize(brand ?? "");
  const b = BRAND_ALIASES[rawBrand] ?? rawBrand;
  let n = normalize(name);

  // People sometimes include the brand in the name ("Dior Sauvage").
  if (b && n.startsWith(b) && n.length > b.length) {
    const withoutBrand = n.slice(b.length);
    if (LOOKUP.has(`${b}|${withoutBrand}`)) n = withoutBrand;
  }

  const exact = LOOKUP.get(`${b}|${n}`);
  if (exact) return exact;

  for (const suffix of CONCENTRATION_SUFFIXES) {
    if (n.endsWith(suffix) && n.length > suffix.length) {
      const base = LOOKUP.get(`${b}|${n.slice(0, -suffix.length)}`);
      if (base) return base;
    }
  }
  return null;
}
