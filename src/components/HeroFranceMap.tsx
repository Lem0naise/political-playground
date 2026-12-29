import { memo } from 'react';
import { getCountryDistricts } from '@/lib/districts';
import { useCountryMap } from '@/hooks/useCountryMap';

/**
 * Decorative example map for the front page: the real 577 French constituency
 * outlines from the shipped district geometry, not a projection. Static and
 * non-interactive; hidden from assistive tech because the hero copy explains
 * the premise on its own.
 */
const HeroFranceMap = memo(function HeroFranceMap() {
  const { ready } = useCountryMap('FRANCE');
  const FRANCE_DISTRICTS = getCountryDistricts('FRANCE')?.districts ?? [];
  return (
    <figure className="site-hero-map" aria-hidden="true">
      <svg className="site-hero-map-svg" viewBox="0 0 1000 700" focusable="false">
        <g>
          {ready && FRANCE_DISTRICTS.map(district => (
            <path key={district.id} d={district.path} />
          ))}
        </g>
      </svg>
      <figcaption className="site-hero-map-caption">
        Example: France · <span className="site-tabular">{FRANCE_DISTRICTS.length}</span> constituencies
      </figcaption>
    </figure>
  );
});

export default HeroFranceMap;
