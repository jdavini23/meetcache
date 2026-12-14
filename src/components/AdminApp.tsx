import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import AdminDashboard from './AdminDashboard';

// /admin shares the Cache sign-in: the founder signs in on /app and the same
// session works here. Whether this account may see anything is decided by the
// API (ADMIN_EMAILS); anyone else just sees a dead end.
export default function AdminApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [notAdmin, setNotAdmin] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <main className="app-shell grid place-items-center"><Loader2 className="size-6 animate-spin text-terracotta" aria-label="Loading" /></main>;

  if (!session || notAdmin) {
    return (
      <main className="app-shell px-4">
        <section className="app-card max-w-lg mx-auto mt-20">
          <h1 className="font-serif text-3xl">{session ? 'Nothing here.' : 'Sign in first.'}</h1>
          <p className="mt-3 text-sm text-ink/65">{session ? 'This page is not part of your Cache account.' : 'Sign in to Cache, then come back to this page.'}</p>
          <a href="/app" className="app-button mt-6">{session ? 'Back to Cache' : 'Sign in'}</a>
        </section>
      </main>
    );
  }

  return <AdminDashboard accessToken={session.access_token} onNotAdmin={() => setNotAdmin(true)} />;
}
