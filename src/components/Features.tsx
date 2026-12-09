import { Bookmark, MessageCircle, Users } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import PhoneFrame from './PhoneFrame';

interface Feature {
  id: string;
  eyebrow: string;
  icon: ReactNode;
  title: string;
  body: string;
  points: string[];
  screenshot: string;
  alt: string;
  /** A short handwritten note beside the screenshot. */
  note: string;
}

const FEATURES: Feature[] = [
  {
    id: 'feature-chat',
    eyebrow: 'Ask Cache',
    icon: <MessageCircle className="h-4 w-4" />,
    title: 'Help in the moment, built on what already worked.',
    body: "Type it the way you'd text a friend at 7pm. Cache answers from your child's routines and the things you've already tried.",
    points: [
      'Short, practical next steps you can use tonight',
      'Shows which saved notes it used, so you can see why',
      'Points you to urgent help when something sounds serious'
    ],
    note: 'it remembered what worked last week',
    screenshot: '/screens/chat.webp',
    alt: "Cache chat: a parent writes that it's a solo bedtime and Nora is melting down about bath. Cache replies with three steps that already worked for Nora and lists the three saved notes it used."
  },
  {
    id: 'feature-notes',
    eyebrow: 'Shared notes',
    icon: <Bookmark className="h-4 w-4" />,
    title: 'One picture of your child that you both keep.',
    body: 'Cache keeps what helps, what sets your child off, and what makes it harder. It suggests notes from your chats and saves only the ones you or your partner approve.',
    points: [
      'Shows who added each note',
      'Edit or remove any note whenever you like',
      'Every answer draws on the same notes, whoever is asking'
    ],
    note: 'your partner added these',
    screenshot: '/screens/shared-notes.webp',
    alt: "Nora's profile open to the Notes tab, titled What Cache remembers, with saved notes under What helps, Triggers, and What makes it harder, each marked as added by your partner."
  },
  {
    id: 'feature-family',
    eyebrow: 'Parenting together',
    icon: <Users className="h-4 w-4" />,
    title: 'Bring your partner in with one email.',
    body: "Your partner joins from an email link and sees the same profile and notes. When it's their turn at bedtime, Cache gives them the same next step it would give you.",
    points: [
      'Notes either of you adds show up for both',
      'Your own chats stay private unless you share one'
    ],
    note: 'one email, and you are both in',
    screenshot: '/screens/partner-invite.webp',
    alt: "Nora's profile open to the Family tab, titled Parenting together, with a partner's email entered and a Send invite button."
  }
];

export default function Features() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="scroll-mt-20 px-6 py-16 md:py-28 bg-white/35 border-b border-ink/10 overflow-hidden"
    >
      <div className="max-w-5xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1.0] }}
          className="text-center max-w-2xl mx-auto mb-14 md:mb-20"
        >
          <span className="hand-label hand-tilt text-terracotta">Inside Cache</span>
          <h2
            id="features-heading"
            className="mt-5 font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink"
          >
            Everything your family has learned, in one place you both use.
          </h2>
          <p className="mt-5 font-sans text-base text-ink/75 leading-relaxed">
            These are real screens from Cache, with a made-up family.
          </p>
        </motion.div>

        <div className="space-y-20 md:space-y-28">
          {FEATURES.map((feature, index) => (
            <motion.article
              key={feature.id}
              id={feature.id}
              aria-labelledby={`${feature.id}-title`}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-100px' }}
              transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1.0] }}
              className="grid items-center gap-10 md:grid-cols-2 md:gap-16"
            >
              <div className={index % 2 === 1 ? 'md:order-2' : ''}>
                <div className="relative">
                  <div
                    className={`pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl ${index % 2 === 1 ? 'bg-terracotta/10' : 'bg-sage/15'}`}
                    aria-hidden="true"
                  />
                  <p
                    aria-hidden="true"
                    className={`hand-label relative z-10 mb-3 flex items-end justify-center gap-1 !text-2xl text-terracotta ${index % 2 === 1 ? '-rotate-3 md:justify-end md:pr-2' : 'rotate-[-4deg] md:justify-start md:pl-2'}`}
                  >
                    {feature.note}
                    <svg viewBox="0 0 40 32" className={`h-7 w-9 shrink-0 ${index % 2 === 1 ? '-scale-x-100' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 4c12 1 24 7 30 22" />
                      <path d="M26 22l7 5 2-9" />
                    </svg>
                  </p>
                  <PhoneFrame src={feature.screenshot} alt={feature.alt} />
                </div>
              </div>

              <div className={index % 2 === 1 ? 'md:order-1' : ''}>
                <div className="hand-label inline-flex items-center gap-2 rounded-full border border-sage/20 bg-sage/10 px-3 py-1 !text-xl text-moss">
                  <span aria-hidden="true">{feature.icon}</span>
                  {feature.eyebrow}
                </div>
                <h3
                  id={`${feature.id}-title`}
                  className="mt-5 font-serif text-2xl sm:text-3xl font-medium tracking-tight text-ink"
                >
                  {feature.title}
                </h3>
                <p className="mt-4 font-sans text-base text-ink/75 leading-relaxed">{feature.body}</p>
                <ul className="mt-6 space-y-3">
                  {feature.points.map((point) => (
                    <li key={point} className="flex items-start gap-3 text-sm leading-relaxed text-ink/80">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-terracotta" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
