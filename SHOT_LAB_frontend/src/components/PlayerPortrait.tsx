import React from 'react';

interface PlayerPortraitProps {
  name: string;
  number: string;
  size?: 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  className?: string;
}

export const PlayerPortrait: React.FC<PlayerPortraitProps> = ({
  name,
  number,
  size = 'lg',
  highlighted = false,
  className = '',
}) => {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const dimensions =
    size === 'sm'
      ? 'w-[70px] h-[78px]'
      : size === 'md'
        ? 'w-[172px] h-[204px]'
        : 'w-[210px] h-[248px]';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-[#0c182f] border transition-colors duration-150 ${
        highlighted
          ? 'border-[#f97316]/80'
          : 'border-white/25 group-hover:border-[#f97316]'
      } ${dimensions} ${className}`}
      aria-label={`${name} portrait`}
    >
      <svg
        viewBox="0 0 160 190"
        className="w-full h-full"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`glow-${size}`} cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#f97316" stopOpacity={highlighted ? '0.16' : '0.09'} />
            <stop offset="100%" stopColor="#091224" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="160" height="190" fill={`url(#glow-${size})`} />

        {/* Subtle geometric player silhouette matching the hand-drawn portrait */}
        <circle
          cx="80"
          cy="62"
          r="25"
          fill="#122343"
          stroke={highlighted ? '#f97316' : '#e2e8f0'}
          strokeWidth={size === 'sm' ? '3.5' : '2.2'}
        />

        {/* Shoulders & jersey torso */}
        <path
          d="M 38 188 L 44 128 C 46 108 60 96 80 96 C 100 96 114 108 116 128 L 122 188 Z"
          fill="#122343"
          stroke={highlighted ? '#f97316' : '#e2e8f0'}
          strokeWidth={size === 'sm' ? '3.5' : '2.2'}
          strokeLinejoin="round"
        />

        {/* Subtle jersey V-neck trim */}
        <path
          d="M 66 98 L 80 116 L 94 98"
          fill="none"
          stroke="#f97316"
          strokeWidth={size === 'sm' ? '3' : '2'}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.85"
        />

        {/* Jersey number */}
        <text
          x="80"
          y="154"
          textAnchor="middle"
          fill="#f8fafc"
          fontFamily="IBM Plex Mono, monospace"
          fontWeight="600"
          fontSize={size === 'sm' ? '26' : '24'}
          opacity="0.9"
        >
          #{number}
        </text>
      </svg>

      {size !== 'sm' && (
        <span className="absolute top-2 right-2.5 text-[11px] font-mono text-white/45 tracking-wider">
          {initials}
        </span>
      )}
    </div>
  );
};
