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
import Features from './components/Features';
import Pricing from './components/Pricing';
import FAQ from './components/FAQ';
import Testimonials from './components/Testimonials';
import IntentPage from './components/IntentPage';
import { guideTokenFromPath } from './lib/guides';
import { intentPageFor } from './lib/intentPages';
import { scrollToSignup } from './lib/scrollToSignup';

interface AppProps {
  /** Set when rendering outside a browser, such as the build-time prerender. */
  pathname?: string;
}

export default function App({ pathname = window.location.pathname }: AppProps) {
  if (pathname.startsWith('/app')) return <CacheApp />;
  if (pathname === '/privacy') return <Privacy />;
  if (pathname.startsWith('/g/')) return <SharedGuide token={guideTokenFromPath(pathname)} />;
  const intentPage = intentPageFor(pathname);
  if (intentPage) return <IntentPage page={intentPage} />;
  return (
    <div id="top" className="landing-type min-h-screen bg-cream flex flex-col selection:bg-terracotta/20 selection:text-terracotta overflow-x-hidden">
      {/* Sticky Top Navigation */}
      <Navbar onJoinClick={scrollToSignup} />

      {/* Main Content Sections */}
      <main className="flex-1">
        <Hero />
        <GeneralAIComparison />
        <ProductExample />
        <HowItWorks />
        <Features />
        <CareGuide />
        <TrustSafety />
        <Testimonials />
        <FounderNote />
        <Pricing onJoinClick={scrollToSignup} />
        <FAQ />
        <FinalCTA />
      </main>

      <Footer />
    </div>
  );
}
