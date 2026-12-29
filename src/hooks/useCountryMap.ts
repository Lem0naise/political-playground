import { useEffect, useState } from 'react';
import { loadCountryMap } from '@/lib/districts';

export function useCountryMap(country: string) {
  const [loaded, setLoaded] = useState('');
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!country) return;
    let active = true;
    loadCountryMap(country).then(
      () => { if (active) setLoaded(country); },
      () => { if (active) setFailure(country); },
    );
    return () => { active = false; };
  }, [country, attempt]);
  return {
    ready: loaded === country,
    failed: !!country && failure === country && loaded !== country,
    retry: () => { setFailure(''); setAttempt(value => value + 1); },
  };
}
