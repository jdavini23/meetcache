# Positioning and Page Outline

**Version:** v1 · **Date:** 2026-12-06
Built with the `obviously-awesome` (positioning canvas) and `storybrand-messaging` (BrandScript, website wireframe) skills, from `.agents/product-marketing.md`. Nothing here is validated yet: every claim is a hypothesis until the pilot.

## Positioning canvas

| Component | Answer |
|---|---|
| Competitive alternatives | 1. Talking it over in passing and each parent following their own instincts (the real default). 2. Each parent googling or asking ChatGPT separately. 3. Parenting books, Instagram accounts and single-user coaching apps. |
| Unique attributes | Remembers this child across every conversation (routines, temperament, what worked). One family that both parents use, with the same memories and the same answers. Parent-approved memories that show who added them. A care guide link for anyone else who watches the child (Phase 1b). |
| Value themes | **Stop starting from zero:** answers that already know your kid. **Same page, same plan:** both parents handle the moment the same way. **Hand off without a manual** (secondary): whoever watches your kid gets what works. |
| Best-fit customers | Two-parent households with a child aged 1–6 who do most of the care themselves (often no family nearby), where at least one parent already asks AI or Google for parenting help. |
| Market category | Parenting app. Familiar shelf; the "shared by two parents" angle does the differentiating. Avoid "AI parenting coach" as the lead (crowded, single-user). |
| Relevant trends | Both parents working and splitting care; more families living far from relatives; parents already using AI chat for parenting, and finding it forgets. |
| Positioning statement | For two-parent families with young kids, Cache is the parenting app you share with your partner. It remembers what works for your child, so you both get the same next step. |
| Proof points | None yet. Use the product example (Cache recalling what one parent noted) and the privacy controls; add pilot quotes when they exist. |

**Current landing page score: 5/10.** The "remembers your child" theme is clear and well written. The page has no second parent, no stakes, and no proof, and its category reads as a generic AI coach. Reaching 10/10 needs the partner angle in the hero and plan, a short stakes section, and real pilot proof.

## BrandScript (SB7)

| Element | Cache |
|---|---|
| Hero wants | To handle the hard moments well, together. |
| External problem | Every chat starts from zero, and two parents end up with two playbooks. |
| Internal problem | Feeling like you're guessing, or like you're the only one holding it all. |
| Philosophical problem | What you've learned about your own kid shouldn't live in one tired person's head. |
| Villain | Starting from zero at 8pm: the blank chat box, the half-remembered thing that helped last Tuesday. |
| Guide: empathy | Joe: a dad of one with another on the way, no family nearby, who wanted one place he and his wife could both use. |
| Guide: authority | Honest instead of borrowed: show the product remembering, and the parent's control over data. No invented numbers or testimonials. |
| Plan | 1. Tell Cache about your kid. 2. Invite your partner. 3. Ask when something comes up, and you'll both get the same next step. |
| Direct CTA | Join the waitlist (until launch), then "Start your family". |
| Failure (stakes) | Another bedtime argument; mixed signals that make the meltdown last longer; advice written for an average kid. Keep it gentle: no fear selling to tired parents. |
| Success | Calmer evenings; you both handle bedtime the same way; what works stays known even when one of you is away. |
| One-liner | Most parents end up parenting from two playbooks. Cache remembers what works for your child, so you and your partner get the same next step. |

## Page outline (mapped to today's sections)

| # | Section | Today's component | Verdict | Direction |
|---|---|---|---|---|
| 1 | Hero | `Hero.tsx` | Rewrite | Headline names the desire, subhead the how, one CTA. Candidates below. |
| 2 | Stakes | none | New, short | Two or three lines: "Two parents, two playbooks, and a chat that forgets what helped." |
| 3 | Demo | `ProductExample.tsx` | Keep, rework | Same bedtime example, but Cache cites what the *other* parent noted ("Sam saw that 20 minutes earlier helped on Tuesday"). This one moment shows both value themes. |
| 4 | Plan | `HowItWorks.tsx` | Rewrite | The 3-step plan above; step 2 is the partner invite. |
| 5 | Versus a blank chat | `GeneralAIComparison.tsx` | Keep, tighten | Already the strongest copy. Add "and your partner's chat doesn't know either". |
| 6 | When someone else has your kid | none | New, small | Care guide (Phase 1b), framed as part of launch. |
| 7 | Guide | `FounderNote.tsx` | Update | Add "no family nearby" and "parent together"; keep it short (the guide is not the hero). |
| 8 | Trust | `TrustSafety.tsx`, `Privacy.tsx` | Keep, add one line | Partner controls: either parent can remove the other; private chats stay private. |
| 9 | Final CTA | `FinalCTA.tsx` | Rewrite | Restate the success picture and the same CTA. |

**Headline candidates** (recommendation first):
1. "Parent from the same page." Sub: "Cache remembers what works for your child, so you and your partner get the same next step when bedtime, big emotions or transitions get hard."
2. "Two parents. One plan that fits your kid."
3. "Parenting guidance that knows your family." (closest to today's page; safest, least distinctive)

Page title and meta should move with the hero: `Cache | The parenting app you share with your partner`.

## Next

Section-by-section copy with the `copywriting` skill, then `copy-editing` and `cro`, then build it.
