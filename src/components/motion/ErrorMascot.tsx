import React from 'react';

type ErrorMascotProps = {
  label?: string;
};

const ErrorMascot: React.FC<ErrorMascotProps> = ({
  label = 'Adastro explorer drifting in space'
}) => {
  return (
    <div className="relative mx-auto flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
      <svg viewBox="0 0 240 240" role="img" aria-label={label} className="h-full w-full text-primary">
        <defs>
          <linearGradient id="helmet" x1="0" x2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.2" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.4" />
          </linearGradient>
          <linearGradient id="rocket" x1="0" x2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        <circle cx="120" cy="120" r="96" fill="currentColor" opacity="0.08" />
        <circle cx="54" cy="76" r="6" fill="currentColor" opacity="0.35" />
        <circle cx="190" cy="96" r="4" fill="currentColor" opacity="0.28" />
        <circle cx="178" cy="168" r="5" fill="currentColor" opacity="0.25" />

        <g className="mascot-float">
          <circle cx="120" cy="120" r="42" fill="url(#helmet)" stroke="currentColor" strokeWidth="3" />
          <circle cx="120" cy="120" r="26" fill="currentColor" opacity="0.12" />
          <path
            d="M120 82c15 9 24 20 24 36v9c-7 6-15 9-24 9s-17-3-24-9v-9c0-16 9-27 24-36Z"
            fill="url(#rocket)"
            opacity="0.85"
          />
          <circle cx="120" cy="120" r="6" fill="currentColor" opacity="0.65" />
          <path d="M98 152c6 10 16 16 22 16s16-6 22-16" stroke="currentColor" strokeWidth="3" opacity="0.5" />
        </g>

        <circle cx="120" cy="120" r="70" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
        <g className="mascot-orbit">
          <circle cx="190" cy="120" r="6" fill="currentColor" opacity="0.5" />
          <rect x="185" y="108" width="10" height="4" rx="2" fill="currentColor" opacity="0.6" />
          <rect x="185" y="128" width="10" height="4" rx="2" fill="currentColor" opacity="0.6" />
          <circle cx="190" cy="120" r="2" fill="currentColor" opacity="0.9" />
        </g>
      </svg>
    </div>
  );
};

export default ErrorMascot;
