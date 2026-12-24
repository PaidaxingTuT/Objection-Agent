import React from 'react';
import { MAX_HP } from '../config/constants';

interface HealthBarProps {
  hp: number;
  maxHp?: number;
  damagedKey: number;
  label: string;
}

export const HealthBar: React.FC<HealthBarProps> = ({
  hp,
  maxHp = MAX_HP,
  damagedKey,
  label,
}) => {
  const clamped = Math.max(0, Math.min(maxHp, hp));

  return (
    <div
      className="flex items-center gap-2 rounded-sm border-2 border-amber-400/75 bg-[#081329]/92 px-3 py-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.75)] backdrop-blur-xs"
      title={`${label}: ${clamped}/${maxHp}`}
    >
      <span className="font-pixel hidden text-xs tracking-wider text-amber-200 sm:inline">
        {label}
      </span>
      <div
        key={damagedKey}
        className={`flex items-center gap-1 ${damagedKey > 0 ? 'animate-hp-damage' : ''}`}
      >
        {Array.from({ length: maxHp }).map((_, idx) => {
          const active = idx < clamped;
          return (
            <span
              key={idx}
              className={`font-pixel inline-flex h-6 w-4 items-center justify-center rounded-xs border-2 text-sm font-bold transition-all duration-300 ${
                active
                  ? 'border-emerald-200 bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-[0_0_10px_rgba(52,211,153,0.85)]'
                  : 'border-slate-700 bg-slate-900/85 text-slate-600 opacity-45'
              }`}
            >
              !
            </span>
          );
        })}
      </div>
    </div>
  );
};
