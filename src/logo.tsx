/* Logo Meridian : un méridien (globe stylisé) traversé par une courbe qui monte. Monochrome. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg className="brand-logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Meridian">
      <rect x="2" y="2" width="60" height="60" rx="14" fill="#ececee" />
      <g fill="none" stroke="#0b0b0c" strokeWidth="2" strokeLinecap="round" opacity="0.5">
        <circle cx="32" cy="32" r="19" />
        <ellipse cx="32" cy="32" rx="8.5" ry="19" />
      </g>
      <path d="M12 46 L24 35 L31 40 L42 24 L52 17" fill="none" stroke="#0b0b0c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="17" r="3.6" fill="#0b0b0c" />
    </svg>
  );
}

export const APP_NAME = 'Meridian';