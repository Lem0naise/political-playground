import { countryDisplayName, countryEmblem } from '@/lib/countryMetadata';

interface Props {
  country: string;
  className?: string;
}

/**
 * Crisp local monogram emblem in country-specific colours. Shared across real,
 * historical, union and fictional countries so no flag emoji or external asset
 * is needed.
 */
export default function CountryEmblem({ country, className }: Props) {
  const emblem = countryEmblem(country);
  const name = countryDisplayName(country);
  const codeLength = emblem.short.length;
  const fontSize = codeLength >= 4 ? 7.2 : codeLength === 3 ? 8.4 : 10;
  return (
    <svg
      className={`country-emblem${className ? ` ${className}` : ''}`}
      viewBox="0 0 36 24"
      role="img"
      aria-label={`${name} emblem`}
    >
      <rect x="0.5" y="0.5" width="35" height="23" rx="5" fill={emblem.bg} />
      <path
        d="M26.5 0.5H31.5A4 4 0 0 1 35.5 4.5V19.5A4 4 0 0 1 31.5 23.5H24L29 12Z"
        fill={emblem.accent}
        opacity="0.9"
      />
      <text
        x="14.5"
        y="12.4"
        textAnchor="middle"
        dominantBaseline="central"
        fill={emblem.fg}
        fontSize={fontSize}
        fontWeight="800"
        letterSpacing={codeLength >= 4 ? '0.02em' : '0.05em'}
        fontFamily="Outfit, system-ui, sans-serif"
      >
        {emblem.short}
      </text>
    </svg>
  );
}
