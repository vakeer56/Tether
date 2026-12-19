interface TetherLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

/**
 * Original Tether brand symbol: three connected industrial facilities united
 * by curved collaborative paths around a central continuity node.
 */
export function TetherLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: TetherLogoProps) {
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const textSize =
    size === 'sm'
      ? 'text-[1.15rem]'
      : size === 'lg'
      ? 'text-[1.85rem]'
      : 'text-[1.32rem]';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 36 36"
        fill="none"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        {/* Curved collaborative network paths */}
        <path
          d="M9.5 11.5 C14.5 7.5, 21.5 7.5, 26.5 11.5"
          stroke="#2457E6"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M9.5 11.5 C8.5 18.5, 11.5 24, 18 27"
          stroke="#172B3A"
          strokeOpacity="0.65"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M26.5 11.5 C27.5 18.5, 24.5 24, 18 27"
          stroke="#2457E6"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Internal tether cross-links converging to shared hub */}
        <path
          d="M9.5 11.5 L18 17.5 L26.5 11.5 M18 17.5 L18 27"
          stroke="#2457E6"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Facility nodes */}
        <circle cx="9.5" cy="11.5" r="3.4" fill="#FFFFFF" stroke="#172B3A" strokeWidth="2.1" />
        <circle cx="26.5" cy="11.5" r="3.4" fill="#FFFFFF" stroke="#2457E6" strokeWidth="2.1" />
        <circle cx="18" cy="27" r="3.4" fill="#FFFFFF" stroke="#168A68" strokeWidth="2.1" />
        {/* Central continuity hub */}
        <circle cx="18" cy="17.5" r="2.6" fill="#2457E6" />
      </svg>

      {showWordmark && (
        <span
          className={`font-display font-bold tracking-[-0.04em] leading-none text-[#172B3A] ${textSize}`}
        >
          tether<span className="text-[#2457E6]">.</span>
        </span>
      )}
    </span>
  );
}
