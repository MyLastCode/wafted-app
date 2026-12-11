# Task: find reference photos of perfume bottles

You're helping redraw the bottle illustrations in a fragrance app. An artist will draw
each bottle as a simple flat illustration, and needs good reference photos to get the
shape, cap and colours right. Your job is only to **find the photos and record their
URLs**. Don't download, edit or draw anything.

## Input

`bottles.json` (next to this file) lists the bottles. Each entry has a `key`, the
`brand` and the fragrance `name`, an empty `images` list and an empty `note`.

## For each bottle

1. Search the web for the bottle (for example `Dior Sauvage eau de parfum bottle`).
   Good sources, best first: the brand's own product page, then large retailers
   (Sephora, Ulta, Nordstrom, Notino, FragranceNet, Douglas), then Wikimedia Commons.
2. Pick **2 or 3 photos** that show:
   - **this exact fragrance**: not a flanker (Intense, Elixir, Le Parfum, Sport...),
     not a gift set, not the box on its own. If the plain version and a concentration
     look the same, either is fine.
   - **the bottle straight on, from the front**, whole, with its cap on;
   - ideally on a plain white or light background, at least about 400px tall;
   - no hands, no lifestyle scene, no other bottles in front of it.
   One photo from a slight angle that shows the cap or the side shape is a useful extra.
3. For each photo, record the **direct image URL** (the address of the image itself,
   ending in .jpg, .jpeg, .png or .webp, or an image CDN link: open the image in a new
   tab and copy that address) and the **page** you found it on.
4. If you can't find a good photo, leave `images` empty and say why in `note`
   (for example "only the 2024 redesign found", "only flanker photos").

Spend at most a few minutes per bottle. It's fine to skip one and note it.

## Output

Return `bottles.json` with the same entries, filled in, and nothing else:

```json
[
  {
    "key": "dior-sauvage",
    "brand": "Dior",
    "name": "Sauvage",
    "images": [
      {"url": "https://example-cdn.com/products/sauvage-edt-100ml.jpg", "page": "https://www.example.com/sauvage"},
      {"url": "https://upload.wikimedia.org/wikipedia/commons/x/xx/Sauvage.jpg", "page": "https://commons.wikimedia.org/wiki/File:Sauvage.jpg"}
    ],
    "note": ""
  }
]
```

Keep every `key` exactly as given; the artist uses it to match photos to bottles.

## Rules

- Only use pages you can open normally, without logging in.
- Don't submit forms, sign up, accept anything beyond cookie banners, or buy anything.
- Photos are used only as drawing references. They won't be published or copied into
  the app.
