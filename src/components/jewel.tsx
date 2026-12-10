import type { ReactNode } from "react";

/**
 * Small jewellery marks used beside text labels: stone-shape outlines, gem colour
 * dots and metal swatches. They decorate a label that is always written out, so
 * nothing is told by colour alone.
 */

/** A small gold diamond used as an ornament between words and rules. */
export function Lozenge({ className = "", size = 7 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" className={className} aria-hidden>
      <path d="M5 0l5 5-5 5-5-5z" fill="currentColor" />
    </svg>
  );
}

/* ---------- Gem colours from stone names ---------- */

const GEMS: [RegExp, string, string?][] = [
  [/emerald|malachite|jade|aventur|green|peridot|onyx green|tsavorite/i, "#2f8f5b"],
  [/ruby|garnet|red|maroon|jasper|spinel/i, "#b3243f"],
  [/pink|rose quartz|rose|blush|morganite/i, "#e58aa6"],
  [/sapphire|lapis|blue|iolite|navy/i, "#2d55b0"],
  [/turquoise|aqua|teal|apatite|topaz/i, "#2fa8b4"],
  [/amethyst|purple|violet|lavender/i, "#7d4fa6"],
  [/citrine|yellow|gold(en)? ?stone|sunstone|amber/i, "#e0a526"],
  [/carnelian|orange|coral|peach/i, "#e06a35"],
  [/tiger|smoky|brown|coffee|champagne/i, "#9b6a2f"],
  [/black|obsidian|onyx|hematite|spinel black/i, "#2a2a2e"],
  [/pearl|mop|mother of pearl|moonstone|howl|shell|opal/i, "#f1ebe0", "#cfc4b1"],
  [/navratna|multi|mix|rainbow/i, "conic-gradient(#b3243f,#e0a526,#2f8f5b,#2d55b0,#7d4fa6,#b3243f)"],
  [/cz|diamond|white|crystal|zircon|clear|polki|kundan/i, "#eef3f7", "#b7c3cc"],
];

export function gemColour(name: string): { fill: string; ring: string } {
  for (const [re, fill, ring] of GEMS) if (re.test(name)) return { fill, ring: ring ?? "transparent" };
  return { fill: "#d9d2c5", ring: "#b9af9f" };
}

/** A faceted round gem, coloured from the stone's name. */
export function GemDot({ name, size = 12 }: { name: string; size?: number }) {
  const { fill, ring } = gemColour(name);
  const isGradient = fill.startsWith("conic");
  return (
    <span
      className="relative inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: fill, boxShadow: `inset 0 0 0 1px ${ring === "transparent" ? "rgba(0,0,0,0.12)" : ring}` }}
      aria-hidden
    >
      {!isGradient && (
        <span
          className="absolute rounded-full"
          style={{ left: "22%", top: "18%", width: "34%", height: "30%", background: "rgba(255,255,255,0.6)", filter: "blur(0.4px)" }}
        />
      )}
    </span>
  );
}

/** Stone names as gem chips: "CZ, MALACHITE" -> two chips. */
export function GemChips({ text, max = 4 }: { text: string; max?: number }) {
  const names = text
    .split(/,|\+|\band\b|\//i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length) return <span className="text-ink-3">–</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {names.slice(0, max).map((n, i) => (
        <span key={i} className="inline-flex max-w-[180px] items-center gap-1.5 rounded-full border border-border bg-surface px-2 py-0.5 text-[11.5px] leading-tight">
          <GemDot name={n} size={9} />
          <span className="truncate">{titleCase(n)}</span>
        </span>
      ))}
      {names.length > max && <span className="text-[11.5px] text-ink-3">+{names.length - max}</span>}
    </div>
  );
}

/* ---------- Metal swatches ---------- */

const METALS: [RegExp, string][] = [
  [/rose/i, "linear-gradient(135deg,#f6d5c8,#d79a86 55%,#a8695a)"],
  [/oxid|black|antique/i, "linear-gradient(135deg,#8a8a8a,#4a4a4a 55%,#232323)"],
  [/rhodium|nickel|nickle|white gold|platinum/i, "linear-gradient(135deg,#ffffff,#d5d9dd 50%,#9aa2aa)"],
  [/gold/i, "linear-gradient(135deg,#f7e8c4,#d8ae63 50%,#a3762a)"],
  [/brass/i, "linear-gradient(135deg,#efd9a1,#c49a43 55%,#8a6a22)"],
  [/copper/i, "linear-gradient(135deg,#f0b892,#c4703f 55%,#8a4520)"],
  [/silver|925/i, "linear-gradient(135deg,#fbfbfb,#cfd2d6 50%,#8f959b)"],
];

export function metalSwatch(name: string) {
  for (const [re, bg] of METALS) if (re.test(name)) return bg;
  return null;
}

/** A metal name with a small metallic swatch before it. */
export function Metal({ name, children }: { name: string; children?: ReactNode }) {
  const bg = metalSwatch(name);
  return (
    <span className="inline-flex items-center gap-1.5">
      {bg && <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.15)]" style={{ background: bg }} aria-hidden />}
      {children ?? name}
    </span>
  );
}

/* ---------- Stone shapes ---------- */

const SHAPES: [RegExp, ReactNode][] = [
  [/pear(?!l)|drop|tear/i, <path key="p" d="M12 2.5C8 8 5.5 11.5 5.5 15a6.5 6.5 0 0013 0c0-3.5-2.5-7-6.5-12.5zM12 2.5v19M5.8 14h12.4" />],
  [/marquise|navette/i, <path key="m" d="M12 2.5c5 4 7 6.5 7 9.5s-2 5.5-7 9.5c-5-4-7-6.5-7-9.5s2-5.5 7-9.5zM5 12h14M12 2.5v19" />],
  [/heart/i, <path key="h" d="M12 20.5S3.5 15 3.5 9a4.5 4.5 0 018.5-2.1A4.5 4.5 0 0120.5 9c0 6-8.5 11.5-8.5 11.5zM12 7v13.5" />],
  [/oval/i, <><ellipse key="o" cx="12" cy="12" rx="6.5" ry="9" /><path key="o2" d="M5.5 12h13M12 3v18" /></>],
  [/princess|square/i, <path key="s" d="M5 5h14v14H5zM5 5l14 14M19 5L5 19" />],
  [/baguette|straight|rectangle|tapper|taper/i, <path key="b" d="M8 3h8v18H8zM10 5h4v14h-4z" />],
  [/trillion|triangle|trilliant/i, <path key="t" d="M12 3.5l9 16H3zM12 3.5v16M3 19.5l9-6 9 6" />],
  [/emerald cut|radiant|octagon/i, <path key="r" d="M8 3h8l3 3v12l-3 3H8l-3-3V6zM8.5 6h7v12h-7z" />],
  [/cushion/i, <path key="c" d="M7 4h10a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V7a3 3 0 013-3zM8.5 8h7v8h-7z" />],
  [/round|brilliant|circle|pearl/i, <><circle key="c1" cx="12" cy="12" r="8.5" /><path key="c2" d="M12 3.5l4 4.5-4 4-4-4zM3.5 12l4.5-4M20.5 12L16 8M12 12v8.5" /></>],
];

/** Outline of a cut stone, by its shape name ("Pear", "Marquise", …). */
export function StoneShape({ shape, size = 16, className = "" }: { shape: string; size?: number; className?: string }) {
  const glyph = SHAPES.find(([re]) => re.test(shape))?.[1] ?? <path d="M7 4h10l4 5.5L12 20 3 9.5zM3 9.5h18M9.5 4L8 9.5l4 10.5 4-10.5L14.5 4" />;
  const { fill } = gemColour(shape);
  const tinted = !/^#(d9d2c5|eef3f7|f1ebe0)/i.test(fill) && !fill.startsWith("conic");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={tinted ? `${fill}22` : "none"}
      stroke={tinted ? fill : "currentColor"}
      strokeWidth={1.4}
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {glyph}
    </svg>
  );
}

function titleCase(s: string) {
  if (s.length <= 3) return s.toUpperCase();
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\bCz\b/g, "CZ")
    .replace(/\bMop\b/g, "MOP");
}
