/**
 * The sign-in page's centrepiece: a brilliant-cut stone drawn in gold lines that draw
 * themselves in, with a light sweeping across, a slowly turning halo and twinkling
 * sparkles. Decoration only. `id` keeps the SVG ids apart when it is drawn twice.
 */

const GIRDLE = [60, 115, 170, 230, 285, 340];
const TABLE = [130, 165, 200, 235, 270];
const CULET: [number, number] = [200, 336];
const OUTLINE = "60,172 130,118 270,118 340,172 200,336";
/** The crown's facets: a zigzag between the table and the girdle. */
const CROWN = "M60 172 L130 118 L115 172 L165 118 L170 172 L200 118 L230 172 L235 118 L285 172 L270 118 L340 172";
const SPARKLES: { x: number; y: number; s: number; d: number }[] = [
  { x: 52, y: 92, s: 9, d: 0 },
  { x: 352, y: 118, s: 7, d: 1.1 },
  { x: 318, y: 300, s: 10, d: 2.2 },
  { x: 86, y: 286, s: 6, d: 0.6 },
  { x: 214, y: 60, s: 8, d: 1.7 },
  { x: 372, y: 224, s: 5, d: 2.8 },
  { x: 30, y: 196, s: 5, d: 1.4 },
];
const star = (s: number) => `M0 ${-s} L${s * 0.22} ${-s * 0.22} L${s} 0 L${s * 0.22} ${s * 0.22} L0 ${s} L${-s * 0.22} ${s * 0.22} L${-s} 0 L${-s * 0.22} ${-s * 0.22} Z`;

export function GemArt({ id, className = "" }: { id: string; className?: string }) {
  const gold = `${id}-gold`;
  const body = `${id}-body`;
  const clip = `${id}-clip`;
  const sheen = `${id}-sheen`;
  const glow = `${id}-glow`;
  // Each line draws in after the one before.
  const delay = (n: number) => ({ animationDelay: `${0.15 + n * 0.09}s` });
  let n = 0;
  return (
    <svg viewBox="0 0 400 420" className={className} aria-hidden>
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f7e3b3" />
          <stop offset="0.5" stopColor="#d8ae63" />
          <stop offset="1" stopColor="#a3762a" />
        </linearGradient>
        <linearGradient id={body} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7e3b3" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#d8ae63" stopOpacity="0.07" />
          <stop offset="1" stopColor="#a3762a" stopOpacity="0.02" />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff7e6" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={glow} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#d8ae63" stopOpacity="0.35" />
          <stop offset="1" stopColor="#d8ae63" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clip}>
          <polygon points={OUTLINE} />
        </clipPath>
      </defs>

      {/* glow behind */}
      <ellipse cx="200" cy="200" rx="190" ry="170" fill={`url(#${glow})`} className="login-fade" />

      {/* halo */}
      <g className="login-spin" opacity="0.55">
        <circle cx="200" cy="210" r="184" fill="none" stroke={`url(#${gold})`} strokeWidth="0.8" strokeDasharray="2 7" />
        <path d="M200 20 l5 6 -5 6 -5 -6z" fill="#d8ae63" />
        <path d="M200 388 l4 5 -4 5 -4 -5z" fill="#d8ae63" opacity="0.7" />
      </g>
      <g className="login-spin-back" opacity="0.35">
        <circle cx="200" cy="210" r="168" fill="none" stroke="#d8ae63" strokeWidth="0.6" />
        <circle cx="32" cy="210" r="2.6" fill="#f7e3b3" />
        <circle cx="368" cy="210" r="1.8" fill="#f7e3b3" />
      </g>

      {/* the stone */}
      <g className="login-float">
        <polygon points={OUTLINE} fill={`url(#${body})`} className="login-fade" />
        <g clipPath={`url(#${clip})`}>
          <g transform="skewX(-18)">
            <rect x="70" y="100" width="90" height="250" fill={`url(#${sheen})`} className="login-sheen" />
          </g>
        </g>
        <g fill="none" stroke={`url(#${gold})`} strokeLinejoin="round" strokeLinecap="round">
          <polygon points={OUTLINE} pathLength={1} strokeWidth="2" className="login-draw" style={delay(n++)} />
          <line x1="60" y1="172" x2="340" y2="172" pathLength={1} strokeWidth="1.6" className="login-draw" style={delay(n++)} />
          <path d={CROWN} pathLength={1} strokeWidth="1.1" className="login-draw" style={delay(n++)} />
          {GIRDLE.slice(1, -1).map((x) => (
            <line key={x} x1={x} y1="172" x2={CULET[0]} y2={CULET[1]} pathLength={1} strokeWidth="1" opacity="0.85" className="login-draw" style={delay(n++)} />
          ))}
          {/* lower girdle facets */}
          <path d="M60 172 L142 230 L200 172 L258 230 L340 172" pathLength={1} strokeWidth="0.9" opacity="0.7" className="login-draw" style={delay(n++)} />
          <path d={`M${TABLE[0]} 118 L${TABLE[2]} 146 L${TABLE[4]} 118`} pathLength={1} strokeWidth="0.8" opacity="0.55" className="login-draw" style={delay(n++)} />
        </g>
        {/* the table's catch-light */}
        <g opacity="0.18">
          <path d="M150 128 L190 128 L176 146 Z" fill="#fff7e6" className="login-fade" style={{ animationDelay: "1.8s" }} />
        </g>
      </g>

      {/* sparkles */}
      {SPARKLES.map((p, i) => (
        <path key={i} d={star(p.s)} transform={`translate(${p.x} ${p.y})`} fill="#f7e3b3" className="login-twinkle" style={{ animationDelay: `${p.d}s` }} />
      ))}
    </svg>
  );
}
