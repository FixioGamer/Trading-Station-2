/* Logo Meridian : une gemme à facettes (valeur, précision) sur une tuile vert profond. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Meridian">
      <rect x="2" y="2" width="60" height="60" rx="15" fill="#04201a" />
      <polygon points="32,10 53,25 32,54 11,25" fill="#10b981" />
      <polygon points="32,10 53,25 11,25" fill="#6ee7b7" />
      <polygon points="11,25 32,54 32,25" fill="#059669" />
      <polygon points="32,25 53,25 32,54" fill="#10b981" />
    </svg>
  );
}

export const APP_NAME = 'Meridian';