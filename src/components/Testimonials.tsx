import { motion } from 'motion/react';

interface Testimonial {
  quote: string;
  /** How the parent agreed to be credited, such as "Priya, mom of a 3-year-old". */
  attribution: string;
}

/**
 * Quotes from real early-access families, used only with their permission.
 * The section stays hidden until at least one is added here.
 */
export const TESTIMONIALS: Testimonial[] = [];

interface TestimonialsProps {
  items?: Testimonial[];
}

export default function Testimonials({ items = TESTIMONIALS }: TestimonialsProps) {
  if (items.length === 0) return null;

  return (
    <section
      id="testimonials"
      aria-labelledby="testimonials-heading"
      className="px-6 py-16 md:py-24 bg-cream border-b border-ink/10"
    >
      <div className="max-w-5xl mx-auto">
        <h2 id="testimonials-heading" className="text-center font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink">
          From families using Cache.
        </h2>
        <ul className={`mt-10 grid gap-5 ${items.length > 1 ? 'md:grid-cols-2' : ''} ${items.length > 2 ? 'lg:grid-cols-3' : ''}`}>
          {items.map((item, index) => (
            <motion.li
              key={item.attribution}
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 0.6, delay: index * 0.1 }}
              className="rounded-[28px] border border-ink/10 bg-white p-7 shadow-[0_10px_30px_-15px_rgba(43,38,34,0.1)]"
            >
              <figure>
                <blockquote className="font-serif text-lg italic leading-relaxed text-ink">“{item.quote}”</blockquote>
                <figcaption className="mt-5 text-xs font-semibold uppercase tracking-widest text-sage">{item.attribution}</figcaption>
              </figure>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}
