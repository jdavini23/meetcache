import FinalCTA from './FinalCTA';
import Footer from './Footer';
import { INTENT_PAGES, type IntentPage as IntentPageData } from '../lib/intentPages';

interface IntentPageProps {
  page: IntentPageData;
}

const linkClass = 'rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta';

export default function IntentPage({ page }: IntentPageProps) {
  const related = INTENT_PAGES.filter((other) => other.path !== page.path);

  return (
    <div className="landing-type min-h-screen bg-cream flex flex-col selection:bg-terracotta/20 selection:text-terracotta overflow-x-hidden">
      <nav aria-label="Main" className="sticky top-0 z-50 w-full backdrop-blur-md bg-cream/80 border-b border-ink/10 py-4 sm:py-5">
        <div className="max-w-6xl mx-auto px-6 flex items-center justify-between gap-6">
          <a href="/" className={`whitespace-nowrap font-serif text-2xl font-bold tracking-tight text-ink ${linkClass}`}>
            Cache<span className="text-terracotta">.</span>
            <span className="hand-label ml-1.5 hidden sm:inline-block -rotate-6 rounded-full bg-sage/15 px-2 !text-base align-middle text-moss">beta</span>
          </a>
          <div className="flex items-center gap-4 sm:gap-5">
            <a href="/app" className={`whitespace-nowrap font-sans text-sm font-medium text-ink/70 transition-colors duration-200 hover:text-terracotta ${linkClass}`}>
              Sign in
            </a>
            <a
              href="#final-cta-section"
              className="whitespace-nowrap font-sans text-sm font-medium border border-ink px-4 sm:px-5 py-2 rounded-full hover:bg-ink hover:text-cream transition-colors duration-200 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
            >
              Join the waitlist
            </a>
          </div>
        </div>
      </nav>

      <main className="flex-1">
        <article className="px-6 pt-12 pb-16 md:pt-20 md:pb-24">
          <div className="mx-auto max-w-2xl">
            <a href="/" className={`text-sm text-ink/60 hover:text-terracotta ${linkClass}`}>Cache</a>
            <span className="mx-2 text-sm text-ink/40" aria-hidden="true">/</span>
            <span className="hand-label hand-tilt inline-block text-terracotta">{page.eyebrow}</span>

            <h1 id="intent-headline" className="mt-5 font-serif text-[34px] sm:text-5xl leading-[1.1] font-medium tracking-tight text-ink">
              {page.h1}
            </h1>

            <div className="mt-6 space-y-4 text-base sm:text-lg leading-relaxed text-ink/80">
              {page.intro.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>

            {page.sections.map((section) => (
              <section key={section.heading} className="mt-12">
                <h2 className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-ink">{section.heading}</h2>
                <div className="mt-4 space-y-4 text-base leading-relaxed text-ink/80">
                  {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.bullets && (
                    <ul className="list-disc space-y-2 pl-5 marker:text-terracotta">
                      {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                    </ul>
                  )}
                </div>
              </section>
            ))}

            <section className="mt-14 rounded-[28px] border border-ink/10 bg-white px-6 py-8 sm:px-8 shadow-[0_10px_30px_-15px_rgba(43,38,34,0.1)]">
              <span className="hand-label text-sage">Where Cache fits</span>
              <h2 className="mt-3 font-serif text-2xl sm:text-3xl font-medium tracking-tight text-ink">{page.cacheHeading}</h2>
              <div className="mt-4 space-y-4 text-base leading-relaxed text-ink/80">
                {page.cacheParagraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
            </section>

            <section className="mt-14" aria-labelledby="intent-faq-heading">
              <h2 id="intent-faq-heading" className="font-serif text-2xl sm:text-3xl font-medium tracking-tight text-ink">Common questions</h2>
              <dl className="mt-6 space-y-6">
                {page.faq.map((item) => (
                  <div key={item.question}>
                    <dt className="font-serif text-lg font-medium text-ink">{item.question}</dt>
                    <dd className="mt-2 text-base leading-relaxed text-ink/75">{item.answer}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <nav aria-label="More guides" className="mt-14 border-t border-ink/10 pt-8">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink/50">More from Cache</h2>
              <ul className="mt-4 flex flex-wrap gap-3 text-sm">
                {related.map((other) => (
                  <li key={other.path}>
                    <a href={other.path} className={`inline-block rounded-full border border-ink/15 bg-white px-4 py-2 text-ink/80 hover:border-terracotta hover:text-terracotta ${linkClass}`}>
                      {other.linkLabel}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="/" className={`inline-block rounded-full border border-ink/15 bg-white px-4 py-2 text-ink/80 hover:border-terracotta hover:text-terracotta ${linkClass}`}>
                    How Cache works
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </article>

        <FinalCTA />
      </main>

      <Footer onHome={false} />
    </div>
  );
}
