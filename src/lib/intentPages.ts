// Search-focused guide pages. Each one answers a question parents search for,
// then shows where Cache helps. Every page here is prerendered to
// dist/<slug>.html, listed in the sitemap and routed in vercel.json.
// Keep claims general and true: no statistics, studies or quotes we can't cite.

export interface IntentSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface IntentFaq {
  question: string;
  answer: string;
}

export interface IntentPage {
  path: string;
  /** Under 60 characters so it isn't cut off in results. */
  title: string;
  /** Under 160 characters. */
  description: string;
  /** Short label shown in footers and related links. */
  linkLabel: string;
  eyebrow: string;
  h1: string;
  intro: string[];
  sections: IntentSection[];
  /** How Cache fits, kept separate from the advice so the advice reads as advice. */
  cacheHeading: string;
  cacheParagraphs: string[];
  faq: IntentFaq[];
  /** YYYY-MM-DD of the last real content change; feeds the sitemap's lastmod. */
  updated: string;
}

export const INTENT_PAGES: IntentPage[] = [
  {
    path: '/for-two-parents',
    title: 'A parenting app for two parents | Cache',
    description: 'Cache keeps one shared picture of your child for both parents: what helps, what triggers, what you tried. For families with kids ages 1 to 6.',
    linkLabel: 'For two parents',
    eyebrow: 'For two parents',
    h1: 'A parenting app built for two parents, not one.',
    intro: [
      "Most parenting help is written for one person reading alone. But most bedtimes, meltdowns and mornings get handled by whichever parent is closest. One of you finds the thing that works. The other one wasn't there, so they start from scratch.",
      'Cache is a parenting app you share with your co-parent. It keeps one picture of your child that you both add to and both use, so the next step is the same no matter who is on duty.'
    ],
    sections: [
      {
        heading: 'Why parenting on the same page is hard',
        paragraphs: [
          "It's rarely a disagreement about values. It's an information gap. One parent knows the bath goes better if it comes before dinner, or that a five-minute warning stops the meltdown at the park. That knowledge lives in one head, and it doesn't travel.",
          'Kids notice the gap. When the routine changes depending on who is home, transitions get harder and each parent ends up negotiating from zero.'
        ]
      },
      {
        heading: 'What actually helps two parents stay consistent',
        paragraphs: ['A few shared basics help, whatever tool you use:'],
        bullets: [
          'One written routine for the hard times of day, like bedtime, mornings and leaving the house.',
          'A short list of what calms your child down and what makes it worse.',
          'Notes on what you tried, so a failed approach doesn\'t get tried again next week by the other parent.',
          'A quick way to hand off: "here\'s what worked tonight" without writing a manual.'
        ]
      },
      {
        heading: 'Where a shared notes app falls short',
        paragraphs: [
          'A shared note or group chat holds the information, but nobody reads it at 7:45pm with a crying toddler. What you need in the moment is the next step, drawn from what has already worked for your kid.'
        ]
      }
    ],
    cacheHeading: 'How Cache works for two parents',
    cacheParagraphs: [
      "You tell Cache about your child: age, routines, temperament, what helps. Invite your partner with one email. From then on, when either of you asks for help, Cache answers using everything you've both saved, and new things that work get added to the same shared profile.",
      'Your own conversations stay private unless you choose to share one. The shared part is the picture of your child. It works for one parent too, and the partner features are there when you want them.'
    ],
    faq: [
      {
        question: 'Do both parents need an account?',
        answer: 'Each parent signs in with their own email so conversations stay private, but you share one child profile. Your partner joins from an invite link.'
      },
      {
        question: 'Does Cache work for separated or co-parenting families?',
        answer: 'Cache is built around two adults sharing what works for the same child. Any two caregivers who both want that can use it. A sitter or daycare can get a read-only care guide link without an account.'
      },
      {
        question: 'Is Cache free?',
        answer: "Cache is free while it's in beta, and no card is needed. We'll tell you before anything changes."
      }
    ],
    updated: '2026-12-10'
  },
  {
    path: '/toddler-bedtime',
    title: 'Toddler bedtime battles: a calmer routine | Cache',
    description: 'Practical ways to make toddler bedtime calmer: a predictable routine, fewer decisions at lights out, and one plan both parents follow.',
    linkLabel: 'Toddler bedtime',
    eyebrow: 'Toddler bedtime',
    h1: 'Toddler bedtime battles, and how to make the evening calmer.',
    intro: [
      'Bedtime is where a lot of parents of toddlers hit their limit. Your child is tired, you are tired, and every step from bath to lights out becomes a negotiation.',
      "There is no single trick that works for every child. What helps most families is boring in the best way: a routine your child can predict, fewer choices at the end of the day, and both parents doing it the same way."
    ],
    sections: [
      {
        heading: 'Make the routine predictable',
        paragraphs: [
          'Toddlers resist what they can\'t see coming. A short routine in the same order every night tells them what happens next, so there is less to fight about.'
        ],
        bullets: [
          'Keep it to a few steps, such as bath, pajamas, teeth, two books, song, lights out.',
          'Start at roughly the same time each night.',
          'Use a picture chart if your child likes to "check" what is next.',
          'Give a heads-up before transitions: "Two more pages, then teeth."'
        ]
      },
      {
        heading: 'Offer small choices, not open questions',
        paragraphs: [
          '"Do you want to go to bed?" invites a no. "Blue pajamas or the dinosaur ones?" gives your child some control without reopening the whole plan. Two options is plenty.'
        ]
      },
      {
        heading: 'Plan for the stalling',
        paragraphs: [
          'One more drink, one more hug, the light is too bright. Build the usual requests into the routine (water on the nightstand, a set number of hugs) so you can answer calmly with "We already did that, it\'s sleep time now."',
          "If your child gets out of bed, a quiet, repetitive walk back with very little talk tends to work better than a new negotiation each time."
        ]
      },
      {
        heading: 'Do it the same way, whoever is on duty',
        paragraphs: [
          'A routine only stays predictable if both parents run it. If one of you sings two songs and the other sings five, your toddler will reasonably ask for five every night. Agree on the steps, and write down what is working so the other parent can pick it up.'
        ]
      },
      {
        heading: 'When to talk to your pediatrician',
        paragraphs: [
          'Check in with your child\'s doctor if your child snores loudly, seems to stop breathing during sleep, is very sleepy during the day, or if sleep problems suddenly change or worry you. Bedtime resistance is common. You don\'t need to wait until it is severe to ask.'
        ]
      }
    ],
    cacheHeading: 'How Cache helps at bedtime',
    cacheParagraphs: [
      'Cache remembers your child\'s bedtime routine, what has helped before and what made it worse. When bedtime falls apart, either parent can ask "solo bedtime and she\'s melting down about the bath" and get a next step built on what already worked for your kid.',
      'When something new works, save it, and your partner sees it the next night.'
    ],
    faq: [
      {
        question: 'How long should a toddler bedtime routine take?',
        answer: 'Many families aim for a routine that is short enough to repeat every night without dread, often 20 to 45 minutes. Consistency matters more than length.'
      },
      {
        question: 'Why does my toddler fight bedtime more with one parent?',
        answer: 'Children often test limits differently with each adult, especially if the routine differs. Running the same steps in the same order with both parents usually reduces it.'
      },
      {
        question: 'Is Cache a sleep training program?',
        answer: "No. Cache doesn't push a method. It starts from what you already do and what has worked for your child, then suggests a next step that fits."
      }
    ],
    updated: '2026-12-10'
  },
  {
    path: '/big-emotions',
    title: 'Toddler tantrums and big emotions: what helps | Cache',
    description: 'What helps when a toddler or preschooler has big emotions: stay calm, name the feeling, hold the limit, and learn what sets off your child.',
    linkLabel: 'Big emotions',
    eyebrow: 'Big emotions',
    h1: 'When your toddler has big emotions: what helps in the moment.',
    intro: [
      'Tantrums, meltdowns and sudden tears are a normal part of being 1 to 6. Young children feel things fully before they have the words or the brakes to manage them.',
      'You can\'t prevent every meltdown, and that isn\'t the goal. The goal is to get through the moment safely, help your child calm down, and notice the patterns so the next one is a little easier.'
    ],
    sections: [
      {
        heading: 'In the moment',
        paragraphs: ['When your child is already upset, reasoning rarely lands. Focus on calm and safety first:'],
        bullets: [
          'Get close and lower your voice. Your calm is something they can borrow.',
          'Name the feeling simply: "You\'re really mad that the park is over."',
          'Hold the limit kindly. You can accept the feeling and still not buy the toy.',
          'Keep everyone safe. Move breakable things or move your child if needed.',
          'Talk less. Save the lesson for later, when everyone is calm.'
        ]
      },
      {
        heading: 'After it passes',
        paragraphs: [
          'Reconnect with a hug or a quiet moment. For older toddlers and preschoolers, a short, simple recap helps: "You were sad we left. Next time we\'ll do a two-minute warning."'
        ]
      },
      {
        heading: 'Look for the pattern',
        paragraphs: [
          'Big emotions often cluster around the same things: hunger, tiredness, transitions, being rushed, or a specific sensory trigger. Noticing your child\'s pattern is the most useful thing you can do, because it lets you head off the next one.'
        ],
        bullets: [
          'When did it happen, and what came right before?',
          'What helped them calm down, and what made it worse?',
          'Was it different with each parent?'
        ]
      },
      {
        heading: 'When to get more support',
        paragraphs: [
          'Talk to your pediatrician if outbursts are very frequent or long, involve hurting themselves or others, seem to be getting worse over time, or if you are worried for any reason. Asking early is always fine.'
        ]
      }
    ],
    cacheHeading: 'How Cache helps with big emotions',
    cacheParagraphs: [
      'Cache keeps the triggers you have noticed and what has calmed your child before, then uses them when you ask for help mid-meltdown. Both parents see the same notes, so the partner who wasn\'t there last time still knows that the two-minute warning works.',
      'Cache offers general parenting guidance, not medical or mental-health care, and points you to the right help if something sounds urgent.'
    ],
    faq: [
      {
        question: 'Are tantrums normal at this age?',
        answer: 'Yes. Tantrums and meltdowns are common for toddlers and preschoolers as they learn to handle strong feelings. Talk to your pediatrician if you are worried about how often or how intense they are.'
      },
      {
        question: 'Should I ignore a tantrum?',
        answer: 'Staying calm and not giving in to the demand is different from ignoring your child. Many parents stay nearby, keep things safe, and say little until the storm passes.'
      },
      {
        question: 'What age is Cache for?',
        answer: 'Cache is made for parents of children ages 1 to 6.'
      }
    ],
    updated: '2026-12-10'
  },
  {
    path: '/cache-vs-chatgpt',
    title: 'Cache vs ChatGPT for parenting help | Cache',
    description: 'How Cache compares with ChatGPT and other AI chats for parenting: what each does well, and why Cache keeps one shared profile of your child.',
    linkLabel: 'Cache vs ChatGPT',
    eyebrow: 'Cache vs ChatGPT',
    h1: 'Cache vs ChatGPT for parenting: which one fits your family?',
    intro: [
      'Plenty of parents already ask ChatGPT or another AI chat about sleep, tantrums and picky eating. It can be genuinely useful. So it is fair to ask what a parenting-specific app adds.',
      'The short answer: general AI chats are built to help with everything, and you set up the parenting part yourself. Cache is built for one job, remembering what works for your child and sharing it with your partner.'
    ],
    sections: [
      {
        heading: 'What general AI chats do well',
        paragraphs: [
          'ChatGPT and similar tools are fast, broad and good at explaining things. With features like memory and projects, you can give them background on your child and even share a project with someone else, if you set it up and keep it current.'
        ]
      },
      {
        heading: 'Where parents get stuck',
        paragraphs: ['The work of turning a general chat into a parenting system lands on you:'],
        bullets: [
          'You decide what to save, where, and keep it up to date as your child changes.',
          'Your partner needs the same setup, or their answers start from less context than yours.',
          'Advice for "a toddler" isn\'t the same as advice that knows what already failed for yours.',
          'There is no simple way to give a sitter just the essentials.'
        ]
      },
      {
        heading: 'Side by side',
        paragraphs: [],
        bullets: [
          'Built for: ChatGPT is for almost anything. Cache is for parents of kids ages 1 to 6.',
          'Your child\'s context: in ChatGPT, whatever you set up yourself. In Cache, a child profile of routines, triggers and what helped, built as you go.',
          'Your partner: in ChatGPT, possible with shared projects you manage. In Cache, invite them with one email and you both use the same profile.',
          'Sitters and daycare: in Cache, a one-page care guide you send as a link.',
          'Price: Cache is free during the beta.'
        ]
      },
      {
        heading: 'When a general chat is the better pick',
        paragraphs: [
          'If you want one assistant for everything, or you only need a quick answer now and then, a general AI chat is a fine choice.'
        ]
      }
    ],
    cacheHeading: 'Where Cache is different',
    cacheParagraphs: [
      'Cache starts with what you already know about your kid, saves what works as you go, and uses it in every answer, for both parents. You decide what it keeps, and you can edit, download or delete it anytime.',
      'Like any AI tool, Cache offers general guidance, not medical or emergency care.'
    ],
    faq: [
      {
        question: 'Can I use Cache and ChatGPT together?',
        answer: 'Yes. Cache is focused on your child and your co-parent. Use whatever you like for everything else.'
      },
      {
        question: 'What does Cache remember about my child?',
        answer: 'Only what you or your partner choose to save, such as routines, triggers, and what helped or didn\'t. You can edit or remove any note, and download or delete everything.'
      },
      {
        question: 'Do I need to download an app?',
        answer: "No. Cache runs in your phone's browser and you sign in with an emailed link."
      }
    ],
    updated: '2026-12-10'
  }
];

export function intentPageFor(pathname: string): IntentPage | undefined {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return INTENT_PAGES.find((page) => page.path === clean);
}
