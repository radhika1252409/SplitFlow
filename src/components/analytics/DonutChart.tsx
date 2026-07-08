import React, { useState } from 'react';

interface DonutChartProps {
  data: { label: string; value: number }[];
  height?: number;
}

export const DonutChart: React.FC<DonutChartProps> = ({ data, height = 220 }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total = data.reduce((sum, d) => sum + d.value, 0);

  if (total === 0 || data.length === 0) {
    return (
      <div className="flex items-center justify-center text-slate-500 text-xs" style={{ height }}>
        No category distribution data available
      </div>
    );
  }

  // Dimension setup
  const size = 200;
  const radius = 65;
  const strokeWidth = 14;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius; // Approx 408.4

  // Category Theme Colors map
  const getCategoryColor = (label: string): string => {
    switch (label.toLowerCase()) {
      case 'food':
        return '#10b981'; // emerald-500
      case 'travel':
        return '#0ea5e9'; // sky-500
      case 'entertainment':
        return '#d946ef'; // fuchsia-500
      case 'utilities':
        return '#f59e0b'; // amber-500
      default:
        return '#64748b'; // slate-500
    }
  };

  // Compile offsets
  let cumulativePercent = 0;
  const segments = data.map((d, idx) => {
    const percent = d.value / total;
    const strokeLength = percent * circumference;
    const strokeOffset = circumference - strokeLength + (cumulativePercent * circumference);
    const color = getCategoryColor(d.label);
    
    cumulativePercent -= percent; // Rotate counter-clockwise for standard circle stack

    return {
      label: d.label,
      value: d.value,
      percent,
      strokeLength,
      strokeOffset,
      color,
      index: idx
    };
  });

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6" style={{ minHeight: height }}>
      {/* 1. SVG CIRCLE VIEWPORT */}
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full transform -rotate-90 select-none">
          {/* Base Background Track Circle */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#1e293b"
            strokeWidth={strokeWidth}
            className="opacity-20"
          />

          {/* Render Segments */}
          {segments.map((seg, idx) => (
            <circle
              key={idx}
              cx={center}
              cy={center}
              r={radius}
              fill="transparent"
              stroke={seg.color}
              strokeWidth={hoveredIdx === idx ? strokeWidth + 3 : strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={seg.strokeOffset}
              strokeLinecap={seg.percent > 0.02 ? 'round' : 'butt'}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="transition-all duration-300 cursor-pointer"
              style={{
                transformOrigin: 'center',
              }}
            />
          ))}
        </svg>

        {/* Center Total Text (Absolute overlap overlay) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          {hoveredIdx !== null && segments[hoveredIdx] ? (
            <>
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">
                {segments[hoveredIdx].label}
              </span>
              <span className="text-sm font-extrabold text-white mt-0.5">
                ₹{segments[hoveredIdx].value.toFixed(0)}
              </span>
              <span className="text-[9px] text-brand-400 font-extrabold font-mono">
                {Math.round(segments[hoveredIdx].percent * 100)}%
              </span>
            </>
          ) : (
            <>
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Total</span>
              <span className="text-base font-extrabold text-white mt-0.5">
                ₹{total.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </span>
              <span className="text-[9px] text-slate-500 font-semibold">{data.length} categories</span>
            </>
          )}
        </div>
      </div>

      {/* 2. LEGEND BADGES GRID */}
      <div className="flex-1 space-y-2.5 text-left w-full sm:w-auto">
        {segments.map((seg, idx) => (
          <div
            key={idx}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className={`flex items-center justify-between p-1.5 rounded-lg border transition-all cursor-pointer ${
              hoveredIdx === idx
                ? 'bg-slate-900 border-slate-800'
                : 'border-transparent hover:bg-slate-900/40'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="text-xs font-bold text-slate-200">{seg.label}</span>
            </div>
            <div className="text-right">
              <span className="text-xs font-extrabold text-white block">₹{seg.value.toLocaleString()}</span>
              <span className="text-[9px] text-slate-500 font-mono block">{Math.round(seg.percent * 100)}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
