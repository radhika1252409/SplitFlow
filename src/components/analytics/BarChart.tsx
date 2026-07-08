import React, { useState } from 'react';

interface BarItem {
  label: string;
  value: number;
  secondaryValue?: number; // Optional budget cap or previous month values
  color?: string;
}

interface BarChartProps {
  data: BarItem[];
  height?: number;
}

export const BarChart: React.FC<BarChartProps> = ({ data, height = 200 }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center text-slate-500 text-xs" style={{ height }}>
        No comparative data available
      </div>
    );
  }

  const maxVal = Math.max(...data.map(d => Math.max(d.value, d.secondaryValue || 0)), 1);

  return (
    <div className="w-full flex flex-col justify-center space-y-4 py-2" style={{ minHeight: height }}>
      {data.map((item, idx) => {
        const pct = (item.value / maxVal) * 100;
        const secondaryPct = item.secondaryValue ? (item.secondaryValue / maxVal) * 100 : 0;
        const defaultColor = item.color || '#10b981'; // Default brand-500

        return (
          <div
            key={idx}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className={`space-y-1.5 transition-all text-left relative ${
              hoveredIdx === idx ? 'opacity-100 scale-[1.01]' : 'opacity-90'
            }`}
          >
            {/* Labels and values row */}
            <div className="flex justify-between items-center text-xs font-semibold">
              <span className="text-slate-300 block truncate max-w-[150px]">{item.label}</span>
              <div className="flex items-center gap-2">
                <span className="text-white font-extrabold">₹{item.value.toLocaleString()}</span>
                {item.secondaryValue !== undefined && (
                  <span className="text-[10px] text-slate-500 font-mono">
                     / ₹{item.secondaryValue.toLocaleString()}
                  </span>
                )}
              </div>
            </div>

            {/* Combined Track Bar */}
            <div className="relative h-3 w-full bg-slate-900 border border-slate-850/60 rounded-lg overflow-hidden flex items-center">
              
              {/* Optional Secondary Value Bar (rendered as a thin marker or lower background layer) */}
              {item.secondaryValue !== undefined && (
                <div
                  className="absolute top-0 bottom-0 bg-slate-800 border-r border-slate-700 opacity-60 transition-all duration-500"
                  style={{ width: `${secondaryPct}%` }}
                  title={`Target/Limit: ₹${item.secondaryValue}`}
                />
              )}

              {/* Main Spending Bar */}
              <div
                className="absolute top-0 bottom-0 rounded-l-md transition-all duration-500 rounded-r"
                style={{
                  width: `${pct}%`,
                  backgroundColor: defaultColor,
                  opacity: hoveredIdx === idx ? 0.95 : 0.8,
                }}
              />
            </div>

            {/* Hover Tooltip/Detail */}
            {hoveredIdx === idx && item.secondaryValue !== undefined && (
              <div className="text-[10px] font-bold text-slate-400 mt-1 flex justify-between animate-fade-in">
                <span>Utilization: {Math.round((item.value / (item.secondaryValue || 1)) * 100)}%</span>
                <span className={item.value > item.secondaryValue ? 'text-rose-400' : 'text-slate-500'}>
                  {item.value > item.secondaryValue 
                    ? `Over budget by ₹${(item.value - item.secondaryValue).toLocaleString()}` 
                    : `₹${(item.secondaryValue - item.value).toLocaleString()} remaining`}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
