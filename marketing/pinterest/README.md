# Pinterest pins

Tall pins (1000×1500, 2:3) that send Pinterest searchers to the guide pages, plus a
printable bedtime routine chart to use as a lead magnet.

- `pins.json`: boards, and every pin's copy, board, guide page and image layout.
- `render.mjs`: renders the pins, the chart PDF, and `pins.md` / `pins.csv` (title,
  description, alt text, board and UTM-tagged link per pin).

```sh
CHROMIUM_PATH=/opt/pw-browsers/chromium node marketing/pinterest/render.mjs
node marketing/pinterest/render.mjs bedtime-routine   # one pin
```

Output lands in `marketing/pinterest/out/` (git-ignored). Fonts come from Google Fonts,
so rendering needs a network connection. The script fails if any text leaves the safe
area or runs into the footer link.

Links are tagged `utm_source=pinterest&utm_medium=social&utm_campaign=<batch>&utm_content=<pin id>`.
`utm_medium=social` matches the TikTok and Instagram short links. The waitlist stores
source, medium and campaign today; `utm_content` is stored once the pixel PR lands.

Pin types: `headline`, `steps`, `swap`, `script`, `compare`, `printable`. Wrap the accent
phrase of a headline in `*asterisks*`. A pin with `hold` is rendered but flagged in
`pins.md`: don't post it until its reason is resolved.

Copy rules are the same as the carousels (`.agents/positioning.md`,
`.agents/product-marketing.md`): write to two parents ("you and your partner"), never
"mommy", "hack", "fix" or "AI-powered", keep tips general and in line with the guide page
the pin links to, and only claim what Cache does today. Titles stay under 100 characters,
descriptions and alt text under 500.
