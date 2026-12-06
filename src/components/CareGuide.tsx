import { Link2, MessageSquareText, Power } from 'lucide-react';
import { motion } from 'motion/react';

export default function CareGuide() {
  const details = [
    {
      icon: <MessageSquareText className="h-4 w-4" />,
      text: 'Built from what you have both approved, in the words you would use'
    },
    {
      icon: <Link2 className="h-4 w-4" />,
      text: 'Sent as a link by text, with no app or account for them'
    },
    {
      icon: <Power className="h-4 w-4" />,
      text: 'Yours to update or turn off anytime'
    }
  ];

  return (
    <section
      id="care-guide-section"
      className="px-6 py-16 md:py-24 bg-white/35 border-b border-ink/10"
      aria-labelledby="care-guide-heading"
    >
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-100px' }}
        transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1.0] }}
        className="max-w-5xl mx-auto grid gap-8 md:grid-cols-[1.1fr_1fr] md:items-center"
      >
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-terracotta">
            When someone else has your kid
          </span>
          <h2
            id="care-guide-heading"
            className="mt-5 font-serif text-3xl font-medium tracking-tight text-ink sm:text-4xl"
          >
            Hand off what works without writing a manual.
          </h2>
          <p className="mt-5 text-sm leading-relaxed text-ink/75 sm:text-base">
            A sitter for date night, daycare on day one, a friend while you're at the hospital. Cache turns what works for your child into a one-page guide they can open on their phone.
          </p>
        </div>

        <ul className="space-y-3 rounded-[28px] border border-ink/10 bg-white p-6 sm:p-8 shadow-[0_10px_30px_-15px_rgba(43,38,34,0.1)]">
          {details.map((detail) => (
            <li key={detail.text} className="flex items-center gap-3 text-sm leading-relaxed text-ink/80">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-terracotta/10 text-terracotta" aria-hidden="true">
                {detail.icon}
              </span>
              <span>{detail.text}</span>
            </li>
          ))}
        </ul>
      </motion.div>
    </section>
  );
}
