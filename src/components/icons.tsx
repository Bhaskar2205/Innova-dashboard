import type { ReactNode } from "react";

/** Small line icons (24px grid, 1.75 stroke), drawn to match each page. */
const PATHS: Record<string, ReactNode> = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="8" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
      <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
      <rect x="3.5" y="14.5" width="7" height="6" rx="1.5" />
    </>
  ),
  sampling: (
    <>
      <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
      <path d="M18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" />
    </>
  ),
  silver: (
    <>
      <path d="M12 3.5l8.5 4.5L12 12.5 3.5 8z" />
      <path d="M3.5 12L12 16.5 20.5 12" />
      <path d="M3.5 16L12 20.5 20.5 16" />
    </>
  ),
  brass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
    </>
  ),
  workers: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
      <path d="M16 5.2a3.5 3.5 0 010 6.6M18 14.8c1.9.7 3.1 2.4 3.5 5.2" />
    </>
  ),
  photos: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="M20.5 16l-5-5-8.5 8.5" />
    </>
  ),
  orders: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1M8.5 10h7M8.5 13.5h7M8.5 17h4" />
    </>
  ),
  production: (
    <>
      <path d="M3.5 20.5V10l5 3V10l5 3V6.5h7v14z" />
      <path d="M7 17h1.5M11.5 17H13M16 17h1.5" />
    </>
  ),
  stones: (
    <>
      <path d="M6.5 4h11l3.5 5-9 11.5L3 9z" />
      <path d="M3 9h18M9.5 4L8 9l4 11.5L16 9l-1.5-5" />
    </>
  ),
  quality: (
    <>
      <path d="M12 3l2.4 1.8 3-.1.9 2.9 2.4 1.8-1 2.8 1 2.8-2.4 1.8-.9 2.9-3-.1L12 21l-2.4-1.8-3 .1-.9-2.9-2.4-1.8 1-2.8-1-2.8 2.4-1.8.9-2.9 3 .1z" />
      <path d="M8.8 12.2l2.2 2.2 4.3-4.6" />
    </>
  ),
  calls: (
    <path d="M5 3.5h3.5l1.8 4.6-2.4 1.5a11 11 0 006.5 6.5l1.5-2.4 4.6 1.8V19a1.5 1.5 0 01-1.6 1.5C10.6 20 4 13.4 3.5 5.1A1.5 1.5 0 015 3.5z" />
  ),
  setup: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2L5.5 5.5" />
    </>
  ),
  rupee: (
    <path d="M7 4.5h10M7 9h10M7 4.5h3.5a4.5 4.5 0 010 9H7l7.5 7" />
  ),
  truck: (
    <>
      <path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3.5v3h-7" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17" cy="17.5" r="1.8" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5l9 16H3z" />
      <path d="M12 10v4M12 17v.3" />
    </>
  ),
  gauge: (
    <>
      <path d="M3.5 16a8.5 8.5 0 1117 0" />
      <path d="M12 16l4-5" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.3 12.3l2.5 2.5 5-5.3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  box: (
    <>
      <path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z" />
      <path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9" />
    </>
  ),
  clients: (
    <>
      <path d="M4 20.5v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1" />
      <circle cx="10" cy="8" r="3.6" />
      <path d="M17.2 4.8a3.6 3.6 0 0 1 0 6.4M20 20.5v-1a5 5 0 0 0-3-4.6" />
    </>
  ),
  team: (
    <>
      <rect x="3.5" y="6.5" width="17" height="13" rx="2" />
      <path d="M8.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 15.5 5v1.5" />
      <path d="M3.5 12h17M10.5 12v2h3v-2" />
    </>
  ),
  portal: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5z" />
    </>
  ),
  inbox: (
    <>
      <path d="M3.5 13.5l2.6-8a1.5 1.5 0 0 1 1.4-1h9a1.5 1.5 0 0 1 1.4 1l2.6 8v5a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3.5 18.5z" />
      <path d="M3.5 13.5h5l1.2 2.5h4.6l1.2-2.5h5" />
    </>
  ),
  expenses: (
    <>
      <rect x="4" y="4.5" width="16" height="15" rx="1.5" />
      <path d="M9 9h6M9 9c2.2 0 3 1 3 2.2S11.2 13.4 9 13.4h1.2L14.5 17M9 11.2h6" />
    </>
  ),
  attendance: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="1.5" />
      <path d="M4 9.5h16M8.5 3.5v4M15.5 3.5v4M9 14.5l2 2 4-4" />
    </>
  ),
  shipments: (
    <>
      <path d="M3.5 7.5h10v9h-10zM13.5 10.5h3.6l3.4 3.2v2.8h-7" />
      <circle cx="7" cy="17.5" r="1.6" />
      <circle cx="17" cy="17.5" r="1.6" />
    </>
  ),
  jobcard: (
    <>
      <rect x="5" y="4.5" width="14" height="16" rx="1.5" />
      <path d="M9 4.5V3.5h6v1" />
      <rect x="8" y="8" width="3.5" height="3.5" rx=".6" />
      <path d="M13.5 9h2.5M13.5 11h2.5M8 14.5h8M8 17h5" />
    </>
  ),
  pen: (
    <>
      <path d="M14.5 5.5l4 4L9 19H5v-4z" />
      <path d="M12.5 7.5l4 4" />
    </>
  ),
  grid: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="1.5" />
      <path d="M3.5 9h17M3.5 14.5h17M9 4v16M14.5 4v16" />
    </>
  ),
  filter: <path d="M4 5h16l-6.2 7.4V19l-3.6-1.8v-4.8z" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.2v2.3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4.5" />
      <path d="M11.3 11.7L20 3M16 7l3 3M13.5 9.5l2 2" />
    </>
  ),
  logout: (
    <>
      <path d="M14 4.5h4.5a1.5 1.5 0 011.5 1.5v12a1.5 1.5 0 01-1.5 1.5H14" />
      <path d="M10 8l-4 4 4 4M6 12h9.5" />
    </>
  ),
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className = "" }: { name: IconName | string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[name] ?? PATHS.box}
    </svg>
  );
}

/** Innov Creaton mark: a faceted stone in gold. */
export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <linearGradient id="ic-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3d79c" />
          <stop offset="0.55" stopColor="#c99a4b" />
          <stop offset="1" stopColor="#8f6420" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#ic-gold)" />
      <path d="M13 13h14l4 5.5L20 31 9 18.5z" fill="none" stroke="#1c1814" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 18.5h22M16.5 13L15 18.5 20 31l5-12.5L23.5 13" fill="none" stroke="#1c1814" strokeWidth="1.2" strokeLinejoin="round" opacity="0.75" />
    </svg>
  );
}
