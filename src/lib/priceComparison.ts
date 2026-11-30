// bestfragranceprices.com compares prices across many discounters
// (FragranceNet, Jomashop, ...). It has no public API, so for now we link to
// its search results instead of showing prices in the app.
//
// Verified pattern: https://bestfragranceprices.com/fragrances?q=dior+sauvage
const COMPARE_BASE = "https://bestfragranceprices.com/fragrances";

export function comparePricesUrl(name: string, brand: string): string {
  // Brand first reads like a real search ("Dior Sauvage"), and avoids
  // repeating it when the name already starts with the brand.
  const query = name.toLowerCase().startsWith(brand.toLowerCase())
    ? name
    : `${brand} ${name}`;
  return `${COMPARE_BASE}?q=${encodeURIComponent(query.trim()).replace(/%20/g, "+")}`;
}
