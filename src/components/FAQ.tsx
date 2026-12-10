import { Plus } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';

interface FaqItem {
  question: string;
  answer: ReactNode;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'Who is Cache for?',
    answer: "Parents of children ages 1 to 6, especially two parents who share bedtime, mornings, and the hard moments in between. It works for one parent too; the partner features are there when you want them."
  },
  {
    question: 'How is this different from asking a general AI chat?',
    answer: "A blank chat forgets your child every time and only knows what you typed that day. Cache keeps the routines, triggers, and past attempts you've saved, uses them in every answer, and shares them with your partner so you both start from the same place."
  },
  {
    question: 'What does my partner see?',
    answer: "Your partner joins from an email link and sees your child's profile and every note either of you saved. Your own conversations with Cache stay private unless you choose to share one."
  },
  {
    question: 'Will Cache tell me how to parent?',
    answer: "Cache starts with what you already do and what you've tried, then suggests a next step that fits. You decide what it saves, and you can edit or remove any note."
  },
  {
    question: 'Can a sitter or daycare use it?',
    answer: "Yes, without an account. Cache can turn what works for your child into a one-page care guide that you send as a link. You can update it or turn the link off anytime."
  },
  {
    question: 'Is there an app to download?',
    answer: "No download needed. Cache runs in your phone's browser, and you sign in with a link we email you, so there's no password to remember."
  },
  {
    question: 'What happens to what I share?',
    answer: (
      <>
        Cache stores the context and conversations you give it so it can offer relevant guidance. You can download everything or permanently delete your account from inside the app. Read the details in our{' '}
        <a href="/privacy" className="font-medium text-clay underline underline-offset-2 hover:text-terracotta">privacy page</a>.
      </>
    )
  },
  {
    question: 'Does Cache replace our pediatrician?',
    answer: "No. Cache offers general parenting guidance, not medical, mental-health, or emergency care. If something sounds urgent, Cache points you to the right help. When you're worried, call your doctor or local emergency services."
  },
  {
    question: 'How much does it cost, and when can I get in?',
    answer: "Cache is in beta, and it's free. We don't ask for a card. After the beta, we plan to keep a free plan with 10 questions a day for each parent, and add a Family plan at $5.99 a month or $49 a year that covers both parents, with a 7-day free trial. We'll tell you before that happens. We're inviting families from the waitlist in small groups as spots open."
  }
];

export default function FAQ() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="scroll-mt-20 px-6 py-16 md:py-28 bg-cream border-b border-ink/10"
    >
      <div className="max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1.0] }}
          className="text-center"
        >
          <span className="hand-label hand-tilt text-terracotta">Questions</span>
          <h2 id="faq-heading" className="mt-5 font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">
            What parents ask before they join.
          </h2>
        </motion.div>

        <div className="mt-10 divide-y divide-ink/10 rounded-[28px] border border-ink/10 bg-white px-6 shadow-[0_10px_30px_-15px_rgba(43,38,34,0.1)] sm:px-8">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded font-serif text-lg font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta [&::-webkit-details-marker]:hidden">
                {item.question}
                <Plus
                  className="h-5 w-5 shrink-0 text-terracotta transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-3 pr-8 text-sm leading-relaxed text-ink/75 sm:text-base">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
