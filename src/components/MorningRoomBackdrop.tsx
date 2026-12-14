interface MorningRoomBackdropProps {
  brandColor: string;
}

export function MorningRoomBackdrop({ brandColor }: MorningRoomBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-visible select-none"
    >
      {/* Warm sunlit paper daylight atmosphere */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(110% 85% at 12% 8%, #FFFDF7 0%, #F5F1E8 48%, #EAE3D5 85%, #E0D7C6 100%)',
        }}
      />

      {/* Original SVG architectural room: left morning windows, distant city skyline, right structural column, and glass desk horizon */}
      <svg
        className="h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="morningWindowWash" x1="0" y1="0" x2="980" y2="700" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFDF6" stopOpacity="0.95" />
            <stop offset="28%" stopColor="#C9E9ED" stopOpacity="0.52" />
            <stop offset="68%" stopColor="#F5F1E8" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#F5F1E8" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="skyHorizonWash" x1="0" y1="120" x2="1280" y2="450" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C9E9ED" stopOpacity="0.55" />
            <stop offset="55%" stopColor="#E4EFF0" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#F5F1E8" stopOpacity="0.06" />
          </linearGradient>

          <linearGradient id="rightColumnShade" x1="1270" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#142328" stopOpacity="0.16" />
            <stop offset="12%" stopColor="#142328" stopOpacity="0.11" />
            <stop offset="100%" stopColor="#142328" stopOpacity="0.22" />
          </linearGradient>

          <linearGradient id="glassDeskSurface" x1="180" y1="590" x2="1280" y2="900" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C9E9ED" stopOpacity="0.46" />
            <stop offset="45%" stopColor="#FBF8F1" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#C9E9ED" stopOpacity="0.28" />
          </linearGradient>

          <linearGradient id="glassDeskSpecular" x1="0" y1="590" x2="1440" y2="590" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
            <stop offset="35%" stopColor="#C9E9ED" stopOpacity="0.95" />
            <stop offset="80%" stopColor="#142328" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#142328" stopOpacity="0.3" />
          </linearGradient>
        </defs>

        {/* Far layer: Morning sky & distant city skyline */}
        <g className="room-parallax-far">
          <rect x="0" y="0" width="1286" height="442" fill="url(#skyHorizonWash)" />

          {/* Soft morning sun orb glowing near left window */}
          <circle cx="156" cy="112" r="96" fill="#FFFBF0" fillOpacity="0.72" />
          <circle cx="156" cy="112" r="154" fill="#C9E9ED" fillOpacity="0.22" />

          {/* Distant riverfront city skyline silhouette (layered depth, zero masks) */}
          <path
            d="M 120 432 L 240 432 L 240 392 L 288 392 L 288 432 L 368 432 L 368 370 L 424 370 L 424 432 L 510 432 L 510 344 L 566 344 L 566 432 L 664 432 L 664 388 L 728 388 L 728 432 L 820 432 L 820 356 L 884 356 L 884 432 L 990 432 L 990 330 L 1062 330 L 1062 432 L 1144 432 L 1144 378 L 1228 378 L 1228 432 L 1286 432 L 1286 452 L 120 452 Z"
            fill="#142328"
            fillOpacity="0.065"
          />
          <path
            d="M 180 436 L 410 436 L 410 402 L 474 402 L 474 436 L 620 436 L 620 384 L 686 384 L 686 436 L 940 436 L 940 368 L 1016 368 L 1016 436 L 1286 436"
            stroke="#142328"
            strokeOpacity="0.18"
            strokeWidth="1.4"
          />
          {/* Subtle river water shimmer line */}
          <line x1="0" y1="444" x2="1286" y2="444" stroke="#006456" strokeOpacity="0.16" strokeWidth="1.5" />
        </g>

        {/* Mid layer: Sunlit architectural windows + unmasked anime.js morning rays + right structural column */}
        <g className="room-parallax-mid">
          {/* Left window morning sunlight shaft */}
          <polygon points="0,0 740,0 1040,900 0,900" fill="url(#morningWindowWash)" />

          {/* Window frames & architectural mullions */}
          <line x1="112" y1="0" x2="112" y2="780" stroke="#142328" strokeOpacity="0.16" strokeWidth="2" />
          <line x1="114" y1="0" x2="114" y2="780" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1" />
          <line x1="296" y1="0" x2="296" y2="780" stroke="#142328" strokeOpacity="0.13" strokeWidth="1.5" />
          <line x1="0" y1="296" x2="1286" y2="296" stroke="#142328" strokeOpacity="0.11" strokeWidth="1.2" />

          {/* Unmasked morning light rays drawn cleanly via anime.js svg.createDrawable */}
          <path
            className="room-light-ray"
            d="M 18 48 L 760 390"
            stroke="#C9E9ED"
            strokeOpacity="0.85"
            strokeWidth="1.6"
          />
          <path
            className="room-light-ray"
            d="M 74 22 L 980 420"
            stroke={brandColor}
            strokeOpacity="0.28"
            strokeWidth="1.2"
          />
          <path
            className="room-light-ray"
            d="M 12 164 L 620 510"
            stroke="#8A460C"
            strokeOpacity="0.16"
            strokeWidth="1.1"
          />

          {/* Dark architectural structural column on the right */}
          <rect x="1286" y="0" width="154" height="900" fill="url(#rightColumnShade)" />
          <line x1="1286" y1="0" x2="1286" y2="900" stroke="#142328" strokeOpacity="0.28" strokeWidth="2" />
          <line x1="1284" y1="0" x2="1284" y2="900" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1" />
        </g>

        {/* Near layer: Glass desk surface beside the morning window */}
        <g className="room-parallax-desk">
          <polygon points="0,618 1440,590 1440,900 0,900" fill="url(#glassDeskSurface)" />
          <line x1="0" y1="618" x2="1440" y2="590" stroke="url(#glassDeskSpecular)" strokeWidth="2.5" />
          {/* Subtle architectural reflection lines across the glass table */}
          <line x1="80" y1="712" x2="640" y2="700" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.2" />
          <line x1="780" y1="696" x2="1240" y2="686" stroke="#C9E9ED" strokeOpacity="0.6" strokeWidth="1.2" />
        </g>
      </svg>
    </div>
  );
}
