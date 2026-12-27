/** The night sky over the cards in the corner. The Dipper is made of the
 * user's own projects and lacks one star; a comet brings a new version. */
import type { ReactNode } from "react";
import { cx } from "./ui";

export interface Lamp { name: string; color: string }

/** x, y and size of the small stars behind. */
const DUST = [[14, 22, 1], [52, 30, 0.8], [66, 104, 1], [98, 16, 1.2], [118, 108, 0.8], [140, 30, 0.8], [148, 88, 1], [198, 22, 1], [206, 74, 0.8], [222, 118, 1], [286, 88, 1.2], [300, 26, 0.8], [312, 60, 1], [326, 104, 0.8], [20, 58, 0.8], [282, 14, 0.8]] as const;
/** From the end of the handle to the bowl; the seventh is the one that lacks. */
const DIPPER = [[36, 92], [78, 62], [116, 57], [160, 64], [172, 102], [246, 98]] as const;
const LAST = [258, 44] as const;
/** GitHub's own star, around zero. */
const FIVE = "M0-11 3.2-4 10.8-3.2 5.1 1.9 6.7 9.4 0 5.5-6.7 9.4-5.1 1.9-10.8-3.2-3.2-4Z";
const path = (points: readonly (readonly [number, number])[]) => `M${points.map((p) => p.join(" ")).join("L")}`;

function Sky({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 340 128" aria-hidden className={cx("ws-sky block", className)}>
      {DUST.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className="ws-dust" />)}
      {children}
    </svg>
  );
}

export function Dipper({ lamps, lit, className }: { lamps: readonly Lamp[]; lit: boolean; className?: string }) {
  return (
    <Sky className={className}>
      <path d={`${path(DIPPER)}M172 102L160 64`} pathLength={1} className="ws-line" />
      <path d={path([DIPPER[3], LAST, DIPPER[5]])} className={cx("ws-link", lit && "ws-link-on")} />
      {DIPPER.map(([x, y], i) => (
        <g key={x} className="ws-lamp" style={{ animationDelay: `${120 + i * 90}ms` }}>
          <title>{lamps[i]?.name}</title>
          <circle cx={x} cy={y} r={11} fill={lamps[i]?.color ?? "white"} opacity={0.2} />
          <circle cx={x} cy={y} r={lamps[i] ? 5.5 : 4} style={{ fill: lamps[i] ? `color-mix(in oklab, ${lamps[i].color} 72%, white)` : "#dfe5f5" }} />
        </g>
      ))}
      <g transform={`translate(${LAST.join(" ")})`}>
        <path d={FIVE} className={cx("ws-last", lit && "ws-last-on")} />
        {lit ? [0, 72, 144, 216, 288].map((turn) => <path key={turn} d="M0-17V-23" transform={`rotate(${turn + 36})`} className="ws-ray" />) : null}
      </g>
    </Sky>
  );
}

export function Comet({ className }: { className?: string }) {
  return (
    <Sky className={className}>
      <g className="ws-comet">
        <defs>
          <linearGradient id="ws-tail" gradientUnits="userSpaceOnUse" x1={246} y1={42} x2={86} y2={112}>
            <stop stopColor="#ffd257" stopOpacity={0.85} />
            <stop offset={1} stopColor="#ffd257" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d="M243 35.6 86 112 249 48.4Z" fill="url(#ws-tail)" opacity={0.55} />
        <path d="M222 38 160 65.1M236 62 150 99.6" stroke="url(#ws-tail)" className="ws-tail" />
        <circle cx={246} cy={42} r={16} fill="#f5b301" opacity={0.18} />
        <circle cx={246} cy={42} r={7} fill="#ffd257" />
      </g>
    </Sky>
  );
}

/** The same comet, small enough for a line in the side panel. */
export const Spark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={className}>
    <path d="M14.6 5.6 2 19l15.4-10Z" fill="#ffd257" opacity={0.45} />
    <circle cx={16.5} cy={7.5} r={6} fill="#f5b301" opacity={0.28} />
    <circle cx={16.5} cy={7.5} r={3} fill="#ffd257" />
  </svg>
);
