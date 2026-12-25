import React from 'react';

export const LogoMark: React.FC = () => {
  return (
    <div className="inline-flex flex-col items-start select-none leading-none">
      <div className="flex items-baseline gap-1 font-display font-bold tracking-tight text-[21px]">
        <span className="text-white">True</span>
        <span className="text-blue-400">Route</span>
      </div>
      {/* Animated glowing route logo directly below "Route" */}
      <div className="relative w-full h-3 mt-0.5 flex items-center tr-route-glow">
        <svg
          viewBox="0 0 112 12"
          fill="none"
          className="w-full h-3 overflow-visible"
          aria-hidden="true"
        >
          {/* Soft ambient trail */}
          <path
            d="M4 9 C 24 9, 32 3, 56 3 C 80 3, 88 9, 108 6"
            stroke="#3b82f6"
            strokeOpacity="0.28"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Flowing animated route line */}
          <path
            d="M4 9 C 24 9, 32 3, 56 3 C 80 3, 88 9, 108 6"
            stroke="url(#tr-logo-grad)"
            strokeWidth="1.8"
            strokeLinecap="round"
            className="tr-route-dash"
          />
          {/* Origin dot */}
          <circle cx="4" cy="9" r="2.4" fill="#e2e8f0" />
          {/* Destination dot */}
          <circle cx="108" cy="6" r="2.6" fill="#60a5fa" />
          <defs>
            <linearGradient id="tr-logo-grad" x1="4" y1="9" x2="108" y2="6" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e2e8f0" />
              <stop offset="0.5" stopColor="#60a5fa" />
              <stop offset="1" stopColor="#3b82f6" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
};
