import { useId } from 'react';

function WaveStage({ position }) {
  const uid = useId();
  const primaryId = `waveFillPrimary-${uid}`;
  const secondaryId = `waveFillSecondary-${uid}`;

  return (
    <div className={`neon-waves-stage neon-waves-stage-${position}`}>
      <svg
        className="neon-wave neon-wave-1"
        viewBox="0 0 2880 320"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={primaryId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary, #00FFD5)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--color-primary, #00FFD5)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          className="wave-fill"
          fill={`url(#${primaryId})`}
          d="M0,180 C360,90 1080,270 1440,180 C1800,90 2520,270 2880,180 L2880,320 L0,320 Z"
        />
        <path
          className="wave-stroke wave-stroke-primary"
          fill="none"
          d="M0,180 C360,90 1080,270 1440,180 C1800,90 2520,270 2880,180"
        />
      </svg>

      <svg
        className="neon-wave neon-wave-2"
        viewBox="0 0 2880 320"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={secondaryId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-secondary, #A855F7)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-secondary, #A855F7)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          className="wave-fill"
          fill={`url(#${secondaryId})`}
          d="M0,205 C420,280 1020,115 1440,205 C1860,280 2460,115 2880,205 L2880,320 L0,320 Z"
        />
        <path
          className="wave-stroke wave-stroke-secondary"
          fill="none"
          d="M0,205 C420,280 1020,115 1440,205 C1860,280 2460,115 2880,205"
        />
      </svg>

      <svg
        className="neon-wave neon-wave-3"
        viewBox="0 0 2880 320"
        preserveAspectRatio="none"
      >
        <path
          className="wave-stroke wave-stroke-accent"
          fill="none"
          d="M0,230 C320,155 1120,295 1440,230 C1760,155 2560,295 2880,230"
        />
      </svg>
    </div>
  );
}

export default function NeonWaveBackground() {
  return (
    <div className="neon-wave-bg" aria-hidden="true">
      <div className="neon-orb neon-orb-primary" />
      <div className="neon-orb neon-orb-secondary" />

      <WaveStage position="top" />
      <WaveStage position="bottom" />
    </div>
  );
}
