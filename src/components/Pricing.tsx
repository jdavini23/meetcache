import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';

interface PricingProps {
  onJoinClick: () => void;
}

type Billing = 'monthly' | 'yearly';

export const PRICES = {
  monthly: { amount: '$5.99', period: '/month' },
  yearly: { amount: '$49', period: '/year' }
} as const;

const FREE_FEATURES = [
  'One shared profile for your child',
  'Invite your partner to the same family',
  'Saved notes Cache uses in every answer',
  '10 questions to Cache a day for each parent',
  'Download or delete your data anytime'
];

const FAMILY_FEATURES = [
  'Everything in Free',
  'Ask Cache as often as you need',
  'Covers you and your partner',
  '7-day free trial, cancel anytime'
];

export default function Pricing({ onJoinClick }: PricingProps) {
  const [billing, setBilling] = useState<Billing>('yearly');
  const price = PRICES[billing];

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="scroll-mt-20 px-6 py-16 md:py-28 bg-white/35 border-b border-ink/10"
    >
      <div className="max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-100px' }}
          transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1.0] }}
          className="text-center max-w-2xl mx-auto"
        >
          <span className="hand-label hand-tilt text-moss">Pricing</span>
          <h2 id="pricing-heading" className="mt-5 font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">
            Free while we're in beta.
          </h2>
          <p className="mt-5 font-sans text-base text-ink/75 leading-relaxed">
            Every family in the beta uses all of Cache for free, and we don't ask for a card. Below are the plans we plan to offer after the beta. We'll tell you well before anything changes, and nobody is charged without choosing a plan.
          </p>
        </motion.div>

        <div className="mt-8 flex justify-center">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-full border border-ink/10 bg-white p-1 shadow-sm">
            {(['monthly', 'yearly'] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={billing === option}
                onClick={() => setBilling(option)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta ${billing === option ? 'bg-ink text-cream' : 'text-ink/70 hover:text-ink'}`}
              >
                {option === 'monthly' ? 'Monthly' : 'Yearly'}
                {option === 'yearly' && (
                  <span className={`ml-2 text-[11px] font-semibold ${billing === option ? 'text-cream/80' : 'text-clay'}`}>Save 31%</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 md:gap-6">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7 }}
            className="flex flex-col rounded-[32px] border border-ink/10 bg-white p-8 shadow-[0_10px_30px_-15px_rgba(43,38,34,0.1)]"
          >
            <p className="hand-label -rotate-2 text-moss">After the beta</p>
            <h3 className="mt-1 font-serif text-2xl font-medium text-ink">Free</h3>
            <p className="mt-2 text-sm text-ink/65">For trying Cache on the hard moments.</p>
            <p className="mt-6 flex items-baseline gap-1">
              <span className="font-serif text-5xl font-medium tracking-tight text-ink">$0</span>
              <span className="text-sm text-ink/60">per family</span>
            </p>
            <ul className="mt-8 flex-1 space-y-3">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-3 text-sm leading-relaxed text-ink/80">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              id="pricing-free-cta"
              onClick={onJoinClick}
              className="mt-8 w-full rounded-xl border border-ink px-6 py-3 text-[15px] font-semibold text-ink transition-colors duration-200 hover:bg-ink hover:text-cream active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2"
            >
              Join the waitlist
            </button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="relative flex flex-col overflow-hidden rounded-[32px] bg-ink p-8 text-cream shadow-xl"
          >
            <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-terracotta/15 blur-3xl" aria-hidden="true" />
            <div className="relative flex items-center justify-between gap-3">
              <div>
                <p className="hand-label -rotate-2 text-cream/70">After the beta</p>
                <h3 className="mt-1 font-serif text-2xl font-medium">Family</h3>
              </div>
              <span className="hand-label rotate-3 rounded-full bg-terracotta px-3 pb-1 pt-0.5 !text-xl text-white">For two parents</span>
            </div>
            <p className="relative mt-2 text-sm text-cream/70">For families who lean on Cache every week.</p>
            <p className="relative mt-6 flex items-baseline gap-1" aria-live="polite">
              <span className="font-serif text-5xl font-medium tracking-tight">{price.amount}</span>
              <span className="text-sm text-cream/70">{price.period} per family</span>
            </p>
            <p className="relative mt-1 text-xs text-cream/60">
              {billing === 'yearly' ? 'About $4.08 a month, billed yearly.' : 'Or $49 a year if you pay yearly.'}
            </p>
            <ul className="relative mt-8 flex-1 space-y-3">
              {FAMILY_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-3 text-sm leading-relaxed text-cream/85">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-terracotta" aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              id="pricing-family-cta"
              onClick={onJoinClick}
              className="relative mt-8 w-full rounded-xl bg-terracotta px-6 py-3 text-[15px] font-semibold text-white shadow-sm transition-opacity duration-200 hover:opacity-90 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
            >
              Join the waitlist
            </button>
          </motion.div>
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-ink/60">
          Planned prices in USD, and they may change before the beta ends. During the beta there's nothing to pay.
        </p>
      </div>
    </section>
  );
}
