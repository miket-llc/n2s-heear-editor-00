import { useEffect, useRef, useState } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { HealPulse } from "../lib/hooks";

interface Props {
  pulse: HealPulse;
}

export function HealthPulse({ pulse }: Props) {
  const animatedPct = useAnimatedNumber(pulse.health_pct, 800);
  const reviewPct = pulse.review_total > 0
    ? Math.round((pulse.review_confirmed / pulse.review_total) * 100)
    : 0;

  return (
    <div className="health-pulse">
      {/* Main percentage */}
      <div className="pulse-hero">
        <div className="pulse-pct-ring">
          <svg viewBox="0 0 120 120" className="pulse-ring-svg">
            <circle cx="60" cy="60" r="52" className="pulse-ring-bg" />
            <circle
              cx="60" cy="60" r="52"
              className="pulse-ring-fill"
              style={{
                strokeDasharray: `${String(Math.round(2 * Math.PI * 52))}`,
                strokeDashoffset: `${String(Math.round(2 * Math.PI * 52 * (1 - animatedPct / 100)))}`,
              }}
            />
          </svg>
          <div className="pulse-pct-value">{Math.round(animatedPct)}<span className="pulse-pct-symbol">%</span></div>
          <div className="pulse-pct-label">healthy</div>
        </div>

        {/* Sparkline */}
        <div className="pulse-sparkline-wrap">
          <div className="pulse-sparkline-label">30-day trend</div>
          <Sparkline data={pulse.sparkline} />
        </div>
      </div>

      {/* Key counts */}
      <div className="pulse-counts">
        <PulseCount label="Entities" value={pulse.total_entities} delta={pulse.delta.entities} />
        <PulseCount
          label="Blessed"
          value={pulse.blessed_ocs}
          total={pulse.total_ocs}
          delta={pulse.delta.blessed}
        />
        <PulseCount label="Orphans" value={pulse.orphan_count} delta={pulse.delta.orphans} invert />
        <PulseCount label="Gaps" value={pulse.gap_count} delta={pulse.delta.gaps} invert />
        <PulseCount label="Reviewed" value={reviewPct} suffix="%" />
      </div>
    </div>
  );
}

function PulseCount({
  label,
  value,
  total,
  delta,
  invert,
  suffix,
}: {
  label: string;
  value: number;
  total?: number;
  delta?: number;
  invert?: boolean;
  suffix?: string;
}) {
  const deltaColor = delta === undefined || delta === 0
    ? ""
    : (invert ? delta < 0 : delta > 0) ? "delta-positive" : "delta-negative";

  return (
    <div className="pulse-count">
      <div className="pulse-count-value">
        {value.toLocaleString()}{suffix ?? ""}{total !== undefined && <span className="pulse-count-total">/{total}</span>}
      </div>
      <div className="pulse-count-label">{label}</div>
      {delta !== undefined && delta !== 0 && (
        <div className={`pulse-count-delta ${deltaColor}`}>
          {delta > 0 ? (
            <><TrendingUp size={12} /> +{delta}</>
          ) : delta < 0 ? (
            <><TrendingDown size={12} /> {delta}</>
          ) : (
            <><Minus size={12} /> 0</>
          )}
        </div>
      )}
    </div>
  );
}

function Sparkline({ data }: { data: { date: string; health_pct: number }[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return <div className="pulse-sparkline-empty">No trend data yet</div>;
  }

  const width = 200;
  const height = 48;
  const padding = 4;
  const min = Math.min(...data.map((d) => d.health_pct));
  const max = Math.max(...data.map((d) => d.health_pct));
  const range = max - min || 1;

  const points = data.map((d, i) => ({
    x: padding + (i / (data.length - 1 || 1)) * (width - padding * 2),
    y: padding + (1 - (d.health_pct - min) / range) * (height - padding * 2),
    pct: d.health_pct,
    date: d.date,
  }));

  const pathD = points.map((p, i) => `${i === 0 ? "M" : "L"} ${String(p.x)} ${String(p.y)}`).join(" ");
  const areaD = `${pathD} L ${String(points[points.length - 1]?.x ?? 0)} ${String(height)} L ${String(points[0]?.x ?? 0)} ${String(height)} Z`;

  return (
    <div className="pulse-sparkline">
      <svg viewBox={`0 0 ${String(width)} ${String(height)}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--emerald)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--emerald)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill="url(#sparkGrad)" />
        <path d={pathD} fill="none" stroke="var(--emerald)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {hoveredIdx !== null && points[hoveredIdx] && (
          <circle cx={points[hoveredIdx].x} cy={points[hoveredIdx].y} r="4" fill="var(--emerald)" stroke="var(--bg-void)" strokeWidth="2" />
        )}
      </svg>
      {/* Invisible hover targets */}
      <div className="sparkline-hover-targets">
        {points.map((p, i) => (
          <div
            key={i}
            className="sparkline-hover-target"
            style={{ left: `${String((p.x / width) * 100)}%` }}
            onMouseEnter={() => setHoveredIdx(i)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {hoveredIdx === i && (
              <div className="sparkline-tooltip">
                <div className="sparkline-tooltip-pct">{Math.round(p.pct)}%</div>
                <div className="sparkline-tooltip-date">{p.date}</div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Smoothly animate a number from its previous value to the current value. */
function useAnimatedNumber(target: number, duration: number): number {
  const [display, setDisplay] = useState(target);
  const prev = useRef(target);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const from = prev.current;
    const diff = target - from;
    if (diff === 0) return;

    const startTime = performance.now();
    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + diff * eased);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        prev.current = target;
      }
    };
    rafRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);

  return display;
}
