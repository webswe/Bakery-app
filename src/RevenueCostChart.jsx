import React, { useEffect, useRef, useState } from "react";
import { money } from "./uiFormatters.js";

const currencyTick = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

function chartScale(daily) {
  const amounts = daily.flatMap((entry) => [entry.revenue, entry.cost]);
  const maximum = Math.max(0, ...amounts);
  const minimum = Math.min(0, ...amounts);
  const interval = (maximum - minimum || 4) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step =
    [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= interval) *
    magnitude;
  const low = Math.floor(minimum / step);
  const high = Math.max(low + 1, Math.ceil(maximum / step));
  return {
    minimum: low * step,
    maximum: high * step,
    ticks: Array.from(
      { length: high - low + 1 },
      (_, index) => (index + low) * step,
    ),
  };
}

export default function RevenueCostChart({ daily, style, label }) {
  const container = useRef(null);
  const [width, setWidth] = useState(680);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const size = Math.floor(entry.contentRect.width);
      if (size > 0) setWidth(size);
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  const { minimum, maximum, ticks } = chartScale(daily);
  const compact = width < 470;
  const height = compact ? 200 : 240;
  const left = compact ? 52 : 65;
  const right = width - 12;
  const top = 16;
  const bottom = height - 30;
  const slot = (right - left) / daily.length;
  const x = (index) => left + slot * (index + 0.5);
  const y = (value) =>
    bottom - ((value - minimum) / (maximum - minimum)) * (bottom - top);
  const baseline = y(0);
  const points = (key) =>
    daily.map((entry, index) => `${x(index)},${y(entry[key])}`).join(" ");
  const labeledDays = compact
    ? [1, Math.ceil(daily.length / 2), daily.length]
    : [1, 5, 10, 15, 20, 25, daily.length];

  return (
    <div className="revenue-chart">
      <div className="chart-key" aria-hidden="true">
        <span>
          <i /> Revenue
        </span>
        <span>
          <i /> Total costs
        </span>
      </div>
      <div className="chart-wrap" ref={container}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
          {ticks.map((value) => (
            <g key={value}>
              <line
                x1={left}
                x2={right}
                y1={y(value)}
                y2={y(value)}
                className={value === 0 ? "chart-baseline" : "chart-gridline"}
              />
              <text x={left - 8} y={y(value) + 4} textAnchor="end">
                {currencyTick.format(value)}
              </text>
            </g>
          ))}
          {style === "bars" ? (
            daily.map((entry, index) => (
              <g key={entry.day}>
                <title>
                  Day {entry.day} · {money(entry.revenue)} revenue ·{" "}
                  {money(entry.cost)} costs
                </title>
                {["revenue", "cost"].map((series, position) => {
                  const barWidth = slot * 0.33;
                  const value = y(entry[series]);
                  return (
                    <rect
                      key={series}
                      className={`${series}-bar`}
                      x={x(index) + (position ? 0.5 : -barWidth - 0.5)}
                      y={Math.min(value, baseline)}
                      width={barWidth}
                      height={Math.abs(baseline - value)}
                      rx={Math.min(3, barWidth / 2)}
                    />
                  );
                })}
              </g>
            ))
          ) : (
            <>
              <polygon
                className="revenue-area"
                points={`${x(0)},${baseline} ${points("revenue")} ${x(daily.length - 1)},${baseline}`}
              />
              <polyline className="revenue-line" points={points("revenue")} />
              <polyline className="cost-line" points={points("cost")} />
            </>
          )}
          {daily.map(
            (entry, index) =>
              labeledDays.includes(entry.day) && (
                <text
                  key={entry.day}
                  x={x(index)}
                  y={height - 9}
                  textAnchor="middle"
                >
                  {entry.day}
                </text>
              ),
          )}
        </svg>
      </div>
    </div>
  );
}
