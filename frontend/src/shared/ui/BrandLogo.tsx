export function BrandLogo() {
  return (
    <div className="topbar-brand" translate="no">
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <defs>
          <linearGradient
            id="vpb-brand-crest"
            x1="2"
            y1="2"
            x2="30"
            y2="30"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#00A859" />
            <stop offset="55%" stopColor="#008248" />
            <stop offset="100%" stopColor="#045D56" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="7.5" fill="url(#vpb-brand-crest)" />
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="7"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <g fill="#E30613" stroke="#FFFFFF" strokeWidth="1.15" strokeLinejoin="round">
          <path d="M15.25 12.5L11.2 7.45C10.8 6.95 10 7.24 10 7.92V13.35C10 14.28 10.37 15.17 11.03 15.83L15.25 20.05V12.5Z" />
          <path d="M16.75 12.5L20.8 7.45C21.2 6.95 22 7.24 22 7.92V13.35C22 14.28 21.63 15.17 20.97 15.83L16.75 20.05V12.5Z" />
          <path d="M15.25 21.65L10.05 16.45C9.18 15.58 8 15.1 6.77 15.1H5.68C5.04 15.1 4.71 15.85 5.12 16.34L12.42 25.02C13.14 25.87 14.16 26.38 15.25 26.45V21.65Z" />
          <path d="M16.75 21.65L21.95 16.45C22.82 15.58 24 15.1 25.23 15.1H26.32C26.96 15.1 27.29 15.85 26.88 16.34L19.58 25.02C18.86 25.87 17.84 26.38 16.75 26.45V21.65Z" />
        </g>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
        <span style={{ fontSize: "16px", fontWeight: 700, letterSpacing: "-0.02em" }}>
          RevGuard
        </span>
        <span
          style={{
            fontSize: "13px",
            fontWeight: 600,
            color: "var(--brand-primary)",
          }}
        >
          VPBank SME
        </span>
      </div>
    </div>
  );
}
