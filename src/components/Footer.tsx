import { NAV_LINKS } from './Navbar';
import { INTENT_PAGES } from '../lib/intentPages';

interface FooterProps {
  /** False on pages other than the landing page, so links lead back to it. */
  onHome?: boolean;
}

export default function Footer({ onHome = true }: FooterProps) {
  const currentYear = new Date().getFullYear();
  const linkClass = 'rounded transition-colors duration-200 hover:text-terracotta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta';

  return (
    <footer id="main-footer" className="bg-cream px-6 pb-14 mt-auto">
      <div className="max-w-6xl mx-auto pt-12 border-t border-ink/10 grid gap-10 sm:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <a
            id="footer-logo"
            href={onHome ? '#top' : '/'}
            className={`font-serif text-2xl font-bold tracking-tight text-ink ${linkClass}`}
            onClick={onHome ? (event) => {
              event.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } : undefined}
          >
            Cache<span className="text-terracotta">.</span>
          </a>
          <p id="footer-tagline" className="mt-3 max-w-xs text-sm leading-relaxed text-ink/65">
            The parenting app you share with your partner. Made for parents of kids ages 1 to 6.
          </p>
        </div>

        <nav aria-label="Product">
          <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink/50">Product</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-ink/75">
            {NAV_LINKS.map((link) => (
              <li key={link.href}><a href={onHome ? link.href : `/${link.href}`} className={linkClass}>{link.label}</a></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Guides">
          <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink/50">Guides</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-ink/75">
            {INTENT_PAGES.map((page) => (
              <li key={page.path}><a href={page.path} className={linkClass}>{page.linkLabel}</a></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Account and legal">
          <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink/50">Cache</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-ink/75">
            <li><a href="/app" className={linkClass}>Sign in</a></li>
            <li><a href="/privacy" className={linkClass}>Privacy</a></li>
          </ul>
        </nav>
      </div>

      <div className="max-w-6xl mx-auto mt-10 flex flex-col gap-2 text-[11px] leading-relaxed text-ink/50 sm:flex-row sm:justify-between">
        <span>&copy; {currentYear} Cache. General parenting guidance, not medical or emergency care.</span>
        <a href="https://www.meetcache.com" className={linkClass}>meetcache.com</a>
      </div>
    </footer>
  );
}
