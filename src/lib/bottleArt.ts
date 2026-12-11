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
  // Bestsellers added 2026-12 (names as the catalog spells them, normalized).
  { brand: "yvessaintlaurent", names: ["y"], art: require("../../assets/bottles/ysl-y.svg") },
  { brand: "yvessaintlaurent", names: ["blackopium"], art: require("../../assets/bottles/ysl-black-opium.svg") },
  { brand: "prada", names: ["lunarossacarbon"], art: require("../../assets/bottles/prada-luna-rossa-carbon.svg") },
  { brand: "valentino", names: ["uomoborninroma", "valentinouomoborninroma", "borninromauomo"], art: require("../../assets/bottles/valentino-born-in-roma-uomo.svg") },
  { brand: "valentino", names: ["donnaborninroma", "valentinodonnaborninroma", "borninromadonna"], art: require("../../assets/bottles/valentino-born-in-roma-donna.svg") },
  { brand: "jeanpaulgaultier", names: ["ultramale"], art: require("../../assets/bottles/jpg-ultra-male.svg") },
  { brand: "jeanpaulgaultier", names: ["lebeau", "lebeauleparfum"], art: require("../../assets/bottles/jpg-le-beau.svg") },
  { brand: "armani", names: ["code", "armanicode"], art: require("../../assets/bottles/armani-code.svg") },
  { brand: "armani", names: ["strongerwithyou", "emporioarmanistrongerwithyou"], art: require("../../assets/bottles/armani-stronger-with-you.svg") },
  { brand: "dior", names: ["missdior", "missdior2012"], art: require("../../assets/bottles/dior-miss-dior.svg") },
  { brand: "dior", names: ["hommeintense", "diorhommeintense", "hommeintense2007", "hommeintense2011", "hommeintense2025"], art: require("../../assets/bottles/dior-homme-intense.svg") },
  { brand: "chanel", names: ["cocomademoiselle"], art: require("../../assets/bottles/chanel-coco-mademoiselle.svg") },
  { brand: "chanel", names: ["allurehommesport"], art: require("../../assets/bottles/chanel-allure-homme-sport.svg") },
  { brand: "tomford", names: ["oudwood"], art: require("../../assets/bottles/tom-ford-oud-wood.svg") },
  { brand: "tomford", names: ["lostcherry"], art: require("../../assets/bottles/tom-ford-lost-cherry.svg") },
  { brand: "creed", names: ["greenirishtweed"], art: require("../../assets/bottles/creed-green-irish-tweed.svg") },
  { brand: "creed", names: ["silvermountainwater"], art: require("../../assets/bottles/creed-silver-mountain-water.svg") },
  { brand: "azzaro", names: ["themostwanted", "mostwanted"], art: require("../../assets/bottles/azzaro-the-most-wanted.svg") },
  { brand: "rabanne", names: ["invictus"], art: require("../../assets/bottles/rabanne-invictus.svg") },
  { brand: "dolceandgabbana", names: ["lightblue"], art: require("../../assets/bottles/dg-light-blue.svg") },
  { brand: "gucci", names: ["bloom", "guccibloom"], art: require("../../assets/bottles/gucci-bloom.svg") },
  { brand: "hermes", names: ["terredhermes"], art: require("../../assets/bottles/hermes-terre-dhermes.svg") },
  { brand: "viktorandrolf", names: ["spicebomb"], art: require("../../assets/bottles/vr-spicebomb.svg") },
  { brand: "arianagrande", names: ["cloud"], art: require("../../assets/bottles/ariana-grande-cloud.svg") },
  { brand: "kayali", names: ["vanilla28", "vanilla"], art: require("../../assets/bottles/kayali-vanilla-28.svg") },
  { brand: "maisonmargiela", names: ["jazzclub", "replicajazzclub"], art: require("../../assets/bottles/margiela-jazz-club.svg") },
  { brand: "maisonmargiela", names: ["bythefireplace", "replicabythefireplace"], art: require("../../assets/bottles/margiela-by-the-fireplace.svg") },
  { brand: "initio", names: ["sideeffect"], art: require("../../assets/bottles/initio-side-effect.svg") },
  { brand: "lattafa", names: ["khamrah"], art: require("../../assets/bottles/lattafa-khamrah.svg") },
  { brand: "armaf", names: ["clubdenuitintenseman", "cdnim"], art: require("../../assets/bottles/armaf-club-de-nuit-intense-man.svg") },
  { brand: "byredo", names: ["gypsywater"], art: require("../../assets/bottles/byredo-gypsy-water.svg") },
  { brand: "parfumsdemarly", names: ["delina"], art: require("../../assets/bottles/pdm-delina.svg") },
  { brand: "carolinaherrera", names: ["badboy"], art: require("../../assets/bottles/ch-bad-boy.svg") },
  { brand: "montblanc", names: ["explorer"], art: require("../../assets/bottles/montblanc-explorer.svg") },
  { brand: "burberry", names: ["her", "burberryher"], art: require("../../assets/bottles/burberry-her.svg") },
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
  emporioarmani: "armani",
  maisonmartinmargiela: "maisonmargiela",
  margiela: "maisonmargiela",
  kayalifragrances: "kayali",
  lattafaperfumes: "lattafa",
  initioparfumsprives: "initio",
  hermesparis: "hermes",
  dolcegabbana: "dolceandgabbana",
  dg: "dolceandgabbana",
  azzaroparis: "azzaro",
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
  const n = normalize(name);

  // Try the name as written and without the brand in front ("Dior Sauvage",
  // "Gucci Bloom"), each with and without a concentration word at the end
  // ("Sauvage Eau de Parfum").
  const names = [n];
  if (b && n.startsWith(b) && n.length > b.length) names.push(n.slice(b.length));
  for (const candidate of names) {
    const exact = LOOKUP.get(`${b}|${candidate}`);
    if (exact) return exact;
    for (const suffix of CONCENTRATION_SUFFIXES) {
      if (candidate.endsWith(suffix) && candidate.length > suffix.length) {
        const base = LOOKUP.get(`${b}|${candidate.slice(0, -suffix.length)}`);
        if (base) return base;
      }
    }
  }
  return null;
}
