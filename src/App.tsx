import Navbar from './components/Navbar';
import Hero from './components/Hero';
import ProductExample from './components/ProductExample';
import HowItWorks from './components/HowItWorks';
import GeneralAIComparison from './components/GeneralAIComparison';
import TrustSafety from './components/TrustSafety';
import FounderNote from './components/FounderNote';
import CareGuide from './components/CareGuide';
import FinalCTA from './components/FinalCTA';
import Footer from './components/Footer';
import CacheApp from './components/CacheApp';
import Privacy from './components/Privacy';
import SharedGuide from './components/SharedGuide';
import { guideTokenFromPath } from './lib/guides';

interface AppProps {
  /** Set when rendering outside a browser, such as the build-time prerender. */
  pathname?: string;
}

export default function App({ pathname = window.location.pathname }: AppProps) {
  if (pathname.startsWith('/app')) return <CacheApp />;
  if (pathname === '/privacy') return <Privacy />;
  if (pathname.startsWith('/g/')) return <SharedGuide token={guideTokenFromPath(pathname)} />;
  const handleScrollToSignup = () => {
    const formElement = document.getElementById('hero-form-container');
    if (formElement) {
      formElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const emailInput = document.getElementById('hero-email-input') as HTMLInputElement | null;
      if (emailInput) {
        setTimeout(() => {
          emailInput.focus();
        }, 800); // Wait for the smooth scroll to finish/center
      }
    }
  };

  return (
    <div className="min-h-screen bg-cream flex flex-col selection:bg-terracotta/20 selection:text-terracotta overflow-x-hidden">
      {/* Sticky Top Navigation */}
      <Navbar onJoinClick={handleScrollToSignup} />

      {/* Main Content Sections */}
      <main className="flex-1">
        <Hero />
        <GeneralAIComparison />
        <ProductExample />
        <HowItWorks />
        <CareGuide />
        <TrustSafety />
        <FounderNote />
        <FinalCTA />
      </main>

      {/* 7. Footer */}
      <Footer />
    </div>
  );
}
