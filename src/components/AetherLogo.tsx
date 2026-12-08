interface AetherLogoProps {
  size?: number;
  decorative?: boolean;
}

export function AetherLogo({ size = 28, decorative = true }: AetherLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={decorative ? "true" : undefined}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "Aether AI"}
      className="shrink-0"
    >
      <defs>
        <linearGradient id="aether-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="10"
        fill="url(#aether-grad)"
        fillOpacity="0.16"
        stroke="url(#aether-grad)"
        strokeWidth="1.75"
      />
      <path
        d="M18 7.5L25.8 25.5H21.9L20.2 21.3H15.8L14.1 25.5H10.2L18 7.5ZM19.1 18.2L18 15.1L16.9 18.2H19.1Z"
        fill="url(#aether-grad)"
      />
      <circle cx="27.2" cy="9.2" r="2.1" fill="#38bdf8" />
    </svg>
  );
}
