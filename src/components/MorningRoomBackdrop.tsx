interface MorningRoomBackdropProps {
  brandColor: string;
}

export function MorningRoomBackdrop({ brandColor }: MorningRoomBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-visible select-none"
    >
      {/* Warm paper daylight canvas */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 90% at 14% 12%, rgba(255, 252, 244, 0.96) 0%, rgba(245, 241, 232, 0.94) 55%, rgba(232, 226, 214, 0.98) 100%)',
        }}
      />

      {/* Original SVG architectural window geometry, morning rays, and right structural column */}
      <svg
        className="h-full w-full opacity-90"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="morningWindowWash" x1="0" y1="0" x2="900" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C9E9ED" stopOpacity="0.42" />
            <stop offset="52%" stopColor="#F5F1E8" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#F5F1E8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="horizonMist" x1="0" y1="420" x2="1440" y2="420" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C9E9ED" stopOpacity="0.28" />
            <stop offset="65%" stopColor="#142328" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#142328" stopOpacity="0.14" />
          </linearGradient>
        </defs>

        {/* Left window sunlight wash */}
        <polygon points="0,0 760,0 520,900 0,900" fill="url(#morningWindowWash)" />

        {/* Architectural window mullions on left */}
        <line x1="110" y1="0" x2="110" y2="740" stroke="#142328" strokeOpacity="0.08" strokeWidth="1.5" />
        <line x1="290" y1="0" x2="290" y2="740" stroke="#142328" strokeOpacity="0.07" strokeWidth="1" />
        <line x1="0" y1="290" x2="1220" y2="290" stroke="#142328" strokeOpacity="0.07" strokeWidth="1" />

        {/* Restrained city skyline horizon on the right */}
        <path
          d="M 180 412 L 420 412 L 420 396 L 478 396 L 478 412 L 640 412 L 640 384 L 704 384 L 704 412 L 960 412 L 960 370 L 1030 370 L 1030 412 L 1220 412"
          stroke="#142328"
          strokeOpacity="0.12"
          strokeWidth="1.25"
        />
        <rect x="0" y="412" width="1440" height="4" fill="url(#horizonMist)" />

        {/* Unmasked morning light rays drawn smoothly via anime.js */}
        <path
          className="room-light-ray"
          d="M 24 64 L 640 340"
          stroke="#C9E9ED"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <path
          className="room-light-ray"
          d="M 88 40 L 820 365"
          stroke={brandColor}
          strokeOpacity="0.14"
          strokeWidth="1"
        />
        <path
          className="room-light-ray"
          d="M 16 180 L 540 440"
          stroke="#142328"
          strokeOpacity="0.08"
          strokeWidth="1"
        />

        {/* Desk horizon & warm surface plane reflection */}
        <line x1="0" y1="670" x2="1440" y2="670" stroke="#142328" strokeOpacity="0.1" strokeWidth="1" />

        {/* Dark structural column on the right */}
        <rect x="1286" y="0" width="154" height="900" fill="#142328" fillOpacity="0.06" />
        <line x1="1286" y1="0" x2="1286" y2="900" stroke="#142328" strokeOpacity="0.16" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
