import React from 'react';

interface BrandLogoProps {
  variant?: 'red-white' | 'white' | 'black';
  symbolOnly?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'red-white',
  symbolOnly = false,
  size = 'md',
  className = '',
}) => {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 36 : 28;
  const textSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  const frameStroke = variant === 'black' ? '#090909' : '#F5F5F5';
  const accentFill =
    variant === 'red-white' ? '#E03131' : variant === 'black' ? '#090909' : '#F5F5F5';
  const textColor = variant === 'black' ? 'text-[#090909]' : 'text-[#F5F5F5]';
  const subColor = variant === 'red-white' ? 'text-[#E03131]' : textColor;

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Outer heavy structural iron frame with chamfered corners */}
        <path
          d="M6 3H30L33 6V30L30 33H6L3 30V6L6 3Z"
          stroke={frameStroke}
          strokeWidth="2.2"
        />
        {/* Film sprockets / structural notches */}
        <rect x="7" y="8" width="3" height="4" fill={frameStroke} opacity="0.55" />
        <rect x="7" y="16" width="3" height="4" fill={frameStroke} opacity="0.55" />
        <rect x="7" y="24" width="3" height="4" fill={frameStroke} opacity="0.55" />
        <rect x="26" y="8" width="3" height="4" fill={frameStroke} opacity="0.55" />
        <rect x="26" y="16" width="3" height="4" fill={frameStroke} opacity="0.55" />
        <rect x="26" y="24" width="3" height="4" fill={frameStroke} opacity="0.55" />
        {/* Inner vertical 9:16 production viewport */}
        <rect
          x="13"
          y="7"
          width="10"
          height="22"
          rx="1"
          stroke={frameStroke}
          strokeWidth="1.6"
        />
        {/* Precision red focal bar / iron beam */}
        <rect x="15.5" y="13" width="5" height="10" fill={accentFill} />
      </svg>
      {!symbolOnly && (
        <div className="flex items-baseline gap-1.5 tracking-tight leading-none">
          <span className={`font-bold ${textSize} ${textColor} tracking-[0.06em]`}>IRONFRAME</span>
          <span className={`font-semibold text-[11px] ${subColor} tracking-[0.14em]`}>AI</span>
        </div>
      )}
    </div>
  );
};
