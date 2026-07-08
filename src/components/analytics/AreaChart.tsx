import React, { useState } from 'react';

interface AreaChartProps {
  data: { label: string; value: number }[];
  height?: number;
}

export const AreaChart: React.FC<AreaChartProps> = ({ data, height = 220 }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center text-slate-500 text-xs" style={{ height }}>
        No trend data available in selected range
      </div>
    );
  }

  // Dimension settings
  const width = 600;
  const paddingX = 45;
  const paddingY = 30;

  const maxVal = Math.max(...data.map(d => d.value), 10);
  const chartWidth = width - 2 * paddingX;
  const chartHeight = height - 2 * paddingY;

  // Generate coordinates
  const points = data.map((d, idx) => {
    const x = paddingX + (data.length > 1 ? (idx / (data.length - 1)) * chartWidth : chartWidth / 2);
    const y = height - paddingY - (d.value / maxVal) * chartHeight;
    return { x, y, label: d.label, value: d.value };
  });

  // SVG Path definitions
  let linePath = '';
  let areaPath = '';

  if (points.length > 0) {
    linePath = `M ${points[0].x} ${points[0].y} ` + points.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ');
    
    // Closed path for background gradient fill
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    const bottomY = height - paddingY;
    areaPath = `${linePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  }

  // Draw 4 y-axis helper gridlines
  const yGridLines = [0, 0.33, 0.66, 1].map(ratio => {
    const y = height - paddingY - ratio * chartHeight;
    const val = ratio * maxVal;
    return { y, val };
  });

  return (
    <div className="relative w-full text-slate-400">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
        <defs>
          {/* Neon Green Fill Gradient */}
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.00" />
          </linearGradient>
          {/* Stroke Gradient */}
          <linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#14b8a6" />
          </linearGradient>
        </defs>

        {/* Gridlines & Left Labels */}
        {yGridLines.map((grid, idx) => (
          <g key={idx} className="opacity-40">
            <line
              x1={paddingX}
              y1={grid.y}
              x2={width - paddingX}
              y2={grid.y}
              stroke="#1e293b"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
            <text
              x={paddingX - 10}
              y={grid.y + 4}
              textAnchor="end"
              className="text-[9px] fill-slate-500 font-bold font-mono"
            >
              ₹{grid.val.toFixed(0)}
            </text>
          </g>
        ))}

        {/* Area Gradient Fill */}
        {points.length > 0 && (
          <path d={areaPath} fill="url(#areaGrad)" className="transition-all duration-300" />
        )}

        {/* Line Stroke */}
        {points.length > 0 && (
          <path
            d={linePath}
            fill="none"
            stroke="url(#lineGrad)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-all duration-300"
          />
        )}

        {/* Data Circles on Line */}
        {points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={hoveredIdx === idx ? 6 : 3.5}
            className={`transition-all duration-200 fill-slate-950 stroke-brand-400 ${
              hoveredIdx === idx ? 'stroke-[3]' : 'stroke-[1.5]'
            }`}
          />
        ))}

        {/* Date Labels (x-axis) */}
        {points.length > 1 &&
          [0, Math.floor(points.length / 2), points.length - 1].map(idx => {
            const p = points[idx];
            if (!p) return null;
            return (
              <text
                key={idx}
                x={p.x}
                y={height - paddingY + 16}
                textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                className="text-[9px] fill-slate-500 font-extrabold"
              >
                {p.label}
              </text>
            );
          })}

        {/* Hover Bars (Invisible columns to trigger hover easily) */}
        {points.map((p, idx) => {
          const colWidth = chartWidth / data.length;
          return (
            <rect
              key={idx}
              x={p.x - colWidth / 2}
              y={paddingY}
              width={colWidth}
              height={chartHeight}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            />
          );
        })}
      </svg>

      {/* Floating HTML Tooltip relative overlay */}
      {hoveredIdx !== null && points[hoveredIdx] && (
        <div
          className="absolute bg-slate-950/95 border border-slate-800 p-2.5 rounded-xl text-left pointer-events-none z-15 shadow-xl glass-panel text-[10px] animate-fade-in"
          style={{
            left: `${(points[hoveredIdx].x / width) * 100}%`,
            top: `${(points[hoveredIdx].y / height) * 100 - 32}%`,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <span className="text-slate-400 block font-semibold">{points[hoveredIdx].label}</span>
          <span className="text-brand-400 font-extrabold text-xs block mt-0.5">
            ₹{points[hoveredIdx].value.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        </div>
      )}
    </div>
  );
};
