# Product Marketing Context

**Document version:** v1
**Last updated:** 2026-12-06

> Draft from the codebase (landing page, README, page meta) and the Cache for the Village spec. Lines marked **[Joe]** need the founder's answer; lines marked **[assumption]** are my guess until confirmed.

## Product Overview
**One-liner:** Cache keeps everyone who cares for your kid on the same page: it remembers what works for your child and shares it with the grandparents, sitters and co-parents who need it.
**What it does:** Parents tell Cache about their child once (routines, temperament, what has and hasn't worked) and ask it for help when a hard moment comes up; every answer builds on that history. Cache turns what the parent approves into a care guide they can share by text with anyone who watches their child, so every adult handles bedtime, meltdowns and transitions the same way. Later phases let caregivers ask Cache directly and send the parent a recap.
**Product category:** Parenting app / AI parenting coach today. Searchers look for "toddler sleep help", "parenting app", "babysitter instructions", "care notes for grandparents". **[Positioning decision, see Differentiation]**
**Product type:** Consumer web app (mobile-first, no install), passwordless email sign-in.
**Business model:** Free during early access. **[Joe: pricing plans, if any, for launch?]**

## Target Audience
**Target customers:** Parents of children ages 1–6 in the US, where at least one other adult regularly cares for the child (grandparent, sitter, nanny, co-parent, daycare).
**Decision-maker:** The parent who carries the "mental load" of the child's routines and history. Often but not always the mother. **[assumption]**
**Primary use case:** Getting a practical next step for a hard moment that fits *this* child, and making sure other caregivers do the same.
**Jobs to be done:**
- "Help me figure out what to try next with my kid, without explaining everything from scratch."
- "Let me hand my kid off without writing a manual or getting the same questions by text."
- "Make sure grandma and the sitter don't undo what we've been working on."
**Use cases:**
- Bedtime taking an hour again; naps and quiet time
- Big emotions and meltdowns (what calms this child, what makes it worse)
- Routines and transitions (leaving the park, drop-off, new sibling)
- Date night or a weekend away with grandparents in charge
- A new sitter or nanny's first day
- Two households or two parents with different approaches

## Personas
B2C, one buyer. The other adults matter because they are who the parent shares with, and they are the growth loop.

| Persona | Cares about | Challenge | Value we promise |
|---|---|---|---|
| Parent (buyer) | A calmer kid, consistency, not being the only one who knows everything | Every handoff means re-explaining; advice online is for an "average" child | Guidance that remembers your child, and a guide you can send in under 2 minutes |
| Grandparent | Doing it right, being trusted, not being lectured | Rules changed since they raised kids; feels judged | Exactly how this family does it, in plain words, on their phone |
| Sitter / nanny | Not getting it wrong, looking competent | Generic instructions, texting the parent mid-shift | The answers before they need to ask |
| Co-parent | Being on the same page, having a say | Different approaches in two places | One shared picture of the child **[open question in spec]** |

## Problems & Pain Points
**Core problem:** What a parent knows about their child lives in their head, so it's lost every time they ask a new AI chat or hand the kid to another adult.
**Why alternatives fall short:**
- General AI chats start from zero every time; you retype the age, the routine, the thing that helped last Tuesday.
- Parenting books, blogs and coaching apps give advice for an average child.
- Group texts and fridge notes go stale and can't answer "what do I do *now*?"
**What it costs them:** Time spent re-explaining; nights that take an hour; progress undone after a weekend at grandma's; arguments between adults about the "right" way.
**Emotional tension:** Worry they're getting it wrong; guilt about leaving; feeling like the only one holding it all; not wanting to boss grandparents around.

## Competitive Landscape
**Direct:** AI parenting coaches (Meltdown SOS, ParentCoach, Albinka, Breda, WiseParent, Kidsit) — help the parent in the moment, but they're for one adult and mostly don't remember the child across conversations.
**Secondary:** ChatGPT / Gemini / Claude used for parenting — capable, but every chat starts from zero and nothing reaches the other caregivers. Caregiver note apps (Handover, KidFile) — static documents that can't answer a question.
**Indirect:** Texting instructions, fridge notes, "just call me", books and Instagram parenting accounts, pediatrician advice lines.

## Differentiation
**Key differentiators:**
- Remembers this child: routines, temperament, what worked and what didn't.
- Shares the parent-approved picture with every caregiver through a link, no app or account.
- The parent stays in control of what's shared and approves anything Cache learns.
**How we do it differently:** Starts from the parent's own context instead of generic advice, and extends it to the whole village instead of one phone.
**Why that's better:** The child gets the same approach in every home; the parent stops being the switchboard.
**Why customers choose us:** **[Unproven until the pilot. Hypothesis: "I sent grandma the link and didn't get a single text all weekend."]**

## Objections
| Objection | Response |
|---|---|
| "I can just use ChatGPT." | You can, and you'll retype your kid's whole story every time, and grandma still won't know any of it. |
| "I don't want an AI telling me how to parent." | Cache starts with what you already do and what you've tried. You decide what it shares. |
| "I don't want my kid's info online." | You choose what's saved and shared, guide links can be revoked, and you can download or delete everything anytime. |
| "Grandma won't use an app." | There's no app for her. It's a link she opens from a text, in large type. |
| "Is this medical advice?" | No. Cache is everyday parenting guidance and points you to professionals or emergency services when that's what's needed. |

**Anti-persona:** Parents looking for diagnosis, therapy or crisis support; parents of teens; parents who want a scheduling or nanny-payroll tool; anyone who wants AI to monitor or talk to their child.

## Switching Dynamics
**Push:** Retyping context into every chat; advice that doesn't fit their kid; texting instructions before every handoff; a weekend away that undoes the routine.
**Pull:** Answers that know their kid; a guide that writes itself from what they've already said; caregivers who handle it the parent's way.
**Habit:** Texting grandma, "just call me if anything comes up", asking ChatGPT, asking friends.
**Anxiety:** Privacy of their child's information; AI getting it wrong; offending a grandparent by sending "rules"; one more app to keep up.

## Customer Language
**How they describe the problem:** **[Joe + pilot interviews: collect verbatim lines. Candidates to listen for: "I have to explain everything again", "grandma lets her do whatever", "I'm the only one who knows".]**
**How they describe us:** **[None yet. Capture from the first pilot families.]**
**Words to use:** your child, what works, what you've already tried, next step, routine, bedtime, big emotions, transitions, on the same page, grandparents, sitter, share, remember.
**Words to avoid:** "AI-powered" as a headline, "revolutionary", "hack", "optimize your child", "fix" (kids aren't broken), clinical terms (diagnose, disorder, therapy), "village" as jargon without explaining it.
**Glossary:**
| Term | Meaning |
|---|---|
| Context / memories | What the parent has told Cache about their child, which the parent can edit or delete |
| Care guide | The parent-approved, shareable page for caregivers |
| Caregiver | Any adult who watches the child: grandparent, sitter, nanny, co-parent, teacher |

## Brand Voice
| Attribute | Means | Doesn't mean | Example line |
|---|---|---|---|
| Warm and plain | Talks like a calm friend who has kids | Cutesy, emoji, "mama" talk | "Start with what you already know about your kid." |
| Specific | Real moments, real times, real details | Vague benefit language | "Moving bedtime 20 minutes earlier helped on Tuesday." |
| Respectful of the parent | The parent is the expert on their child; Cache helps them think | Lecturing, judging, "you should" | "Generic advice starts with an average child. Cache starts with the context you choose to share." |
| Honest | Says what it is and isn't | Overpromising outcomes | "Cache provides general parenting guidance and is not medical, mental-health, or emergency care." |

**Tone by context:**
- Support: short, calm, takes the blame for our own bugs.
- Launch: personal, from Joe as a dad, concrete before/after.
- Errors: plain and reassuring ("Cache is very busy. Try again in a moment.").
- Sales/landing: one real moment, then what changes; no hype.
- Social: founder voice, real stories with names changed.
- To caregivers: deferential and practical; never implies they've done it wrong.
**Terms we own:** "remembers what works", "the same page", care guide.
**Never use (and why):** "fix your child" (kids aren't problems), "AI nanny" (Cache never replaces a person), "guaranteed" (no outcome claims), "mommy" (excludes dads, co-parents, grandparents).

## Proof Points
**Metrics:** None yet (pre-launch).
**Customers:** None yet.
**Testimonials:** None yet. Do not invent any; the copywriting skill should leave a placeholder.
**Value themes:**
| Theme | Proof |
|---|---|
| Remembers your child | Product example: Cache recalls "20 minutes earlier helped Tuesday" |
| Parent in control | Download and delete everything; parent approves what is shared |
| Built by a parent | Founder note from Joe |
| Everyone on the same page | **[Pending: pilot families]** |

## Goals
**Business goal:** Launch publicly about six weeks after Phase 1 work starts (Launch plan in the spec), with 10 pilot families who have shared a guide.
**Conversion action:** Join the waitlist (email only) now; at launch, sign up and share a first guide.
**Current metrics:** Waitlist: 2 (the founders). No traffic baseline yet.

## Learnings
*Decisions and tested lessons. Newest first. Keep it to about 20 active entries.*
| Date | Learning | Evidence | Applies to | Status |
|---|---|---|---|---|
| 2026-12-06 | Lead with Village (everyone on the same page), not "AI parenting coach" | Decision: crowded coaching market; sharing is the growth loop. Unvalidated. | Landing page, launch, social | watch |
| 2026-12-06 | No fake-door or button tests before launch; validate by use and interviews | Decision: zero users, so a button measures nothing | All experiments | active |

## Changelog
*Newest first. One line per revision: what changed and why.*
- v1 (2026-12-06) — Initial context, drafted from the landing page, README and the Village spec; open items marked for Joe.
