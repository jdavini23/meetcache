import { useEffect, useState } from 'react';

function matches(query: string) {
  try { return window.matchMedia?.(query).matches ?? false; } catch { return false; }
}

// Tracks a CSS media query. Without matchMedia (tests, old browsers) it reports false.
export function useMediaQuery(query: string) {
  const [isMatch, setIsMatch] = useState(() => matches(query));
  useEffect(() => {
    let list: MediaQueryList | undefined;
    try { list = window.matchMedia?.(query); } catch { return; }
    if (!list?.addEventListener) return;
    const update = () => setIsMatch(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return isMatch;
}
