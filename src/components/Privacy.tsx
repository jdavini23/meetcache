export default function Privacy() {
  return (
    <main className="min-h-screen bg-cream px-6 py-16 text-ink">
      <article className="mx-auto max-w-2xl space-y-6 leading-relaxed">
        <a href="/" className="font-serif text-2xl font-semibold">Cache<span className="text-terracotta">.</span></a>
        <h1 className="font-serif text-4xl">Privacy and your data</h1>
        <p>Cache stores the child context and conversations you provide so it can offer relevant parenting guidance.</p>
        <p>You can download a copy of your saved context and chat history from your Cache account at any time. You can also permanently delete your account and application data from the same place.</p>
        <p>On our public pages, such as the home page, we use Meta's pixel to measure whether our Facebook and Instagram ads lead to waitlist signups. It never loads inside the Cache app or on care guides, and we don't send Meta your email address or anything about your child.</p>
        <p>When you delete your account, Cache removes your application data immediately. Our service providers may retain encrypted backups for their normal backup lifecycle.</p>
        <p>Cache provides general parenting guidance and is not medical, mental-health, or emergency care. If someone may be in immediate danger, contact local emergency services or an appropriate professional.</p>
      </article>
    </main>
  );
}
