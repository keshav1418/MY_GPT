import { useId } from 'react';

export default function MyGPTLogo({ size = 24, className = '' }) {
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`mygpt-logo-svg ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-primary, #00FFD5)" />
          <stop offset="55%" stopColor="var(--color-secondary, #A855F7)" />
          <stop offset="100%" stopColor="var(--color-accent, #FF2E93)" />
        </linearGradient>
      </defs>

      <path
        d="M18 3L30.5 10.2V25.8L18 33L5.5 25.8V10.2L18 3Z"
        stroke={`url(#${gradId})`}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />

      <ellipse
        cx="18"
        cy="18"
        rx="9.5"
        ry="4.2"
        transform="rotate(-30 18 18)"
        stroke={`url(#${gradId})`}
        strokeWidth="1.5"
        opacity="0.75"
      />

      <path
        d="M18 10.5L19.8 16.2L25.5 18L19.8 19.8L18 25.5L16.2 19.8L10.5 18L16.2 16.2L18 10.5Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
}
