# Product Marketing Context

**Document version:** v2
**Last updated:** 2026-12-06

> Drafted from the codebase and the Cache for the Village spec, then revised with Joe's answers. Lines marked **[assumption]** are still unconfirmed.

## Product Overview
**One-liner:** Parenting guidance that knows your family, so you and your partner handle the hard moments the same way.
**Founder story (Joe, in his words):** "I just wanted a place that I could go that would provide me information that understood my family and my situation and that my wife and I could use that could help us parent together better." Dad of one, with another on the way; no family close by, so it's the two of them, always.
**What it does:** Parents tell Cache about their child once (routines, temperament, what has and hasn't worked) and ask it for help when a hard moment comes up; every answer builds on that history. Both parents share one family: the same child profile, the same memories, the same answers, so they stop parenting from two different playbooks. When someone else watches the child (a sitter, daycare, a friend during a hospital stay, grandparents who visit), Cache turns what the parents approved into a care guide they can text over.
**Product category:** Parenting app / AI parenting coach today. Searchers look for "toddler sleep help", "parenting app", "babysitter instructions", "care notes for grandparents". **[Positioning decision, see Differentiation]**
**Product type:** Consumer web app (mobile-first, no install), passwordless email sign-in.
**Business model:** Free during early access. Planned pricing (landing page PR #55, billing PR #56): Free plan with 10 questions a day per parent; Family plan $5.99/month or $49/year per family, covering both parents, 7-day free trial.

## Target Audience
**Target customers:** Two-parent households with a child ages 1–6, in the US **[assumption]**, especially those without family nearby who do most of the care themselves. Families with regular outside caregivers are the extension, not the starting point.
**Decision-maker:** Either parent can start; the product only fully works once the second parent joins. The one who starts is usually the one carrying the "mental load" **[assumption]**.
**Primary use case:** Both parents getting the same practical next step for a hard moment, one that fits *this* child.
**Jobs to be done:**
- "Help me figure out what to try next with my kid, without explaining everything from scratch."
- "Help my partner and me get on the same page, so we're not parenting from two playbooks."
- "When someone else has to watch her, let me hand over what works without writing a manual."
**Use cases:**
- Bedtime taking an hour again; naps and quiet time
- Big emotions and meltdowns (what calms this child, what makes it worse)
- Routines and transitions (leaving the park, drop-off, new sibling)
- Date night or a weekend away with grandparents in charge
- A new sitter or nanny's first day
- Two parents with different instincts (one gives in at bedtime, one doesn't)
- The new-baby stretch: a toddler's routine falling apart, someone else watching her during the birth

## Personas
B2C. The two parents are the core users; the second parent joining is the first growth loop. Other caregivers are the second loop.

| Persona | Cares about | Challenge | Value we promise |
|---|---|---|---|
| Parent (buyer) | A calmer kid, consistency, not being the only one who knows everything | Every handoff means re-explaining; advice online is for an "average" child | Guidance that remembers your child, and a guide you can send in under 2 minutes |
| Grandparent | Doing it right, being trusted, not being lectured | Rules changed since they raised kids; feels judged | Exactly how this family does it, in plain words, on their phone |
| Sitter / nanny | Not getting it wrong, looking competent | Generic instructions, texting the parent mid-shift | The answers before they need to ask |
| Partner / co-parent | Being on the same page, having a say, not being "corrected" | Different instincts, details passed on in passing or lost | The same picture of the child and the same answers, from the same place |

## Problems & Pain Points
**Core problem:** What each parent knows about their child lives in their own head, so it's lost every time they ask a new AI chat, and the two of them end up handling the same moment two different ways.
**Why alternatives fall short:**
- General AI chats start from zero every time; you retype the age, the routine, the thing that helped last Tuesday.
- Parenting books, blogs and coaching apps give advice for an average child.
- Group texts and fridge notes go stale and can't answer "what do I do *now*?"
**What it costs them:** Time spent re-explaining; nights that take an hour; mixed signals that make the hard moments harder; arguments between partners about the "right" way, usually at 8pm when both are exhausted.
**Emotional tension:** Worry they're getting it wrong; feeling like the only one holding it all; not wanting to "manage" their partner; doing it alone without family nearby.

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
**Why that's better:** The child gets the same approach from both parents (and anyone else); neither parent has to be the switchboard.
**Why customers choose us:** **[Unproven until the pilot. Hypothesis: "My wife and I finally stopped arguing about bedtime because we're working from the same plan."]**

## Objections
| Objection | Response |
|---|---|
| "I can just use ChatGPT." | You can, and you'll retype your kid's whole story every time, and grandma still won't know any of it. |
| "I don't want an AI telling me how to parent." | Cache starts with what you already do and what you've tried. You decide what it shares. |
| "I don't want my kid's info online." | You choose what's saved and shared, guide links can be revoked, and you can download or delete everything anytime. |
| "My partner won't use another app." | They don't have to set anything up: they join your family with an email link and see what you've already saved. |
| "Grandma won't use an app." | There's no app for her. It's a link she opens from a text, in large type. |
| "Is this medical advice?" | No. Cache is everyday parenting guidance and points you to professionals or emergency services when that's what's needed. |

**Anti-persona:** Parents looking for diagnosis, therapy or crisis support; parents of teens; parents who want a scheduling or nanny-payroll tool; anyone who wants AI to monitor or talk to their child.

## Switching Dynamics
**Push:** Retyping context into every chat; two parents handling the same moment differently; advice that doesn't fit their kid; texting instructions before every handoff; a weekend away that undoes the routine.
**Pull:** Answers that know their kid; a guide that writes itself from what they've already said; caregivers who handle it the parent's way.
**Habit:** Talking it over in passing, each parent googling or asking ChatGPT separately, asking friends.
**Anxiety:** Privacy of their child's information; AI getting it wrong; offending a grandparent by sending "rules"; one more app to keep up.

## Customer Language
**How they describe the problem:** **[Joe + pilot interviews: collect verbatim lines. Candidates to listen for: "I have to explain everything again", "grandma lets her do whatever", "I'm the only one who knows".]**
**How they describe us:** **[None yet. Capture from the first pilot families.]**
**Words to use:** your child, your family, what works, what you've already tried, next step, routine, bedtime, big emotions, transitions, on the same page, together, your partner, share, remember.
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
| Built by a parent | Founder note from Joe: dad of one, another on the way, no family nearby |
| Parents on the same page | **[Pending: Joe and his wife, then pilot families]** |

## Goals
**Business goal:** Launch publicly about six weeks after Phase 1 work starts (Launch plan in the spec), with 10 pilot families who have shared a guide.
**Conversion action:** Join the waitlist (email only) now; at launch, sign up and share a first guide.
**Current metrics:** Waitlist: 2 (the founders). No traffic baseline yet.

## Learnings
*Decisions and tested lessons. Newest first. Keep it to about 20 active entries.*
| Date | Learning | Evidence | Applies to | Status |
|---|---|---|---|---|
| 2026-12-06 | Lead with "parent together" (both parents, one shared picture); outside caregivers are the extension | Founder's own need and family setup (no outside caregivers); co-parent is the most common second adult. Unvalidated. | Landing page, launch, social, Village spec | watch |
| 2026-12-06 | ~~Lead with Village caregivers (grandparents, sitters)~~ | Superseded same day: founders have no outside caregivers to test with | Landing page | retired |
| 2026-12-06 | No fake-door or button tests before launch; validate by use and interviews | Decision: zero users, so a button measures nothing | All experiments | active |

## Changelog
*Newest first. One line per revision: what changed and why.*
- v3 (2026-12-09) — Recorded planned pricing now that the landing page shows it and billing is being built.
- v2 (2026-12-06) — Repositioned the lead from outside caregivers to both parents working together, after Joe's answers; added founder story, set pricing as undecided, confirmed voice.
- v1 (2026-12-06) — Initial context, drafted from the landing page, README and the Village spec; open items marked for Joe.
