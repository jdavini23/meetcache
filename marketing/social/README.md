# Social carousels

Text-first carousel posts for TikTok and Instagram, rendered in Cache's brand.

- `posts.json`: every post: slides, captions, pinned comment, suggested day.
- `render.mjs`: renders each post at 1080×1920 (TikTok) and 1080×1350 (Instagram).

```sh
node marketing/social/render.mjs              # every post
node marketing/social/render.mjs 05-bedtime   # one post
```

Images and `captions.md` land in `marketing/social/out/` (git-ignored). Rendering loads
Fraunces and Inter from Google Fonts, so it needs a network connection. If Playwright's
browser is missing, run `npx playwright install chromium`, or point `CHROMIUM_PATH` at
an existing Chromium.

The script fails with a list of problems if a slide's text leaves the safe area: TikTok's
top tabs, right-hand buttons and bottom caption on the tall format, or the frame edge on
the square-ish one. Shorten the copy and render again.

## Writing a post

`links` sets the address shown on each platform's last slide (`meetcache.com/tiktok`,
`meetcache.com/instagram`). The site tags waitlist signups from those paths with their
channel, so typed-in visits are still attributed. In captions and pinned comments, write
`{link}` and the renderer fills in the right one for each platform in `captions.md`.

Add an object to `posts` with an `id`, `title`, `suggestedDay`, `captions` and `slides`.
Wrap the accent phrase of a headline in `*asterisks*`. Slide types:

| type | fields |
| --- | --- |
| `cover` | `title`, optional `eyebrow`, `sub`, `bubbles` (`label`, `text`, optional `kind`: `ask` or `answer`), `theme` |
| `statement` | `title`, optional `eyebrow`, `sub`, `body`, `note`, `theme` |
| `tip` | `n`, `total`, `title`, `body` |
| `list` | `title`, `items` (`title`, `body`), optional `eyebrow`, `note` |
| `chat` | `title`, `chips`, `parent`, `reply`, optional `eyebrow`, `note` |
| `cta` | `title`, optional `quote`, `body` (adds the meetcache.com button) |

`theme` is `light` (default) or `dark`. Keep claims about Cache to what the product
does today, and keep parenting tips general: no medical advice.
