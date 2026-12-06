/* Logo Meridian : un globe (méridiens) traversé par une courbe de marché qui monte. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Meridian">
      <defs>
        <linearGradient id="mg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0cf86" />
          <stop offset="1" stopColor="#b7832f" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#mg-bg)" />
      <g fill="none" stroke="#1a1710" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.9">
        <circle cx="32" cy="32" r="19" />
        <ellipse cx="32" cy="32" rx="8.5" ry="19" />
        <path d="M13.5 26h37M13.5 38h37" opacity="0.55" strokeWidth="1.8" />
      </g>
      <path d="M12 46 L24 35 L31 40 L42 24 L52 17" fill="none" stroke="#1a1710" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 46 L24 35 L31 40 L42 24 L52 17" fill="none" stroke="#fff6dc" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="17" r="3.4" fill="#fff6dc" stroke="#1a1710" strokeWidth="1.6" />
    </svg>
  );
}

export const APP_NAME = 'Meridian';