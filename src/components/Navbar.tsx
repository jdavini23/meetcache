interface NavbarProps {
  onJoinClick: () => void;
}

export const NAV_LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQ' }
];

export default function Navbar({ onJoinClick }: NavbarProps) {
  return (
    <nav
      id="top-navigation"
      aria-label="Main"
      className="sticky top-0 z-50 w-full backdrop-blur-md bg-cream/80 border-b border-ink/10 py-4 sm:py-5 transition-all duration-200"
    >
      <div className="max-w-6xl mx-auto px-6 flex items-center justify-between gap-6">
        <a
          id="nav-logo"
          href="#top"
          aria-label="Cache, back to top"
          className="whitespace-nowrap font-serif text-2xl font-bold tracking-tight text-ink select-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
          onClick={(event) => {
            event.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          Cache<span className="text-terracotta">.</span>
          <span className="hand-label ml-1.5 hidden sm:inline-block -rotate-6 rounded-full bg-sage/15 px-2 !text-base align-middle text-moss">beta</span>
        </a>

        <ul className="hidden md:flex items-center gap-7 font-sans text-sm text-ink/70">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="rounded transition-colors duration-200 hover:text-terracotta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-4 sm:gap-5">
          <a
            id="nav-sign-in"
            href="/app"
            className="whitespace-nowrap font-sans text-sm font-medium text-ink/70 rounded transition-colors duration-200 hover:text-terracotta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
          >
            Sign in
          </a>
          <button
            id="nav-cta-button"
            onClick={onJoinClick}
            className="whitespace-nowrap font-sans text-sm font-medium border border-ink px-4 sm:px-5 py-2 rounded-full hover:bg-ink hover:text-cream transition-colors duration-200 cursor-pointer shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
          >
            Join the waitlist
          </button>
        </div>
      </div>
    </nav>
  );
}
