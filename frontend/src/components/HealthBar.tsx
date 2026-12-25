import React, { useEffect, useRef, useState } from 'react';
import { MAX_HP } from '../config/constants';

interface HealthBarProps {
  hp: number;
  maxHp?: number;
  damagedKey: number;
  label: string;
}

/** 每点 HP 对应的斜切分段小格数（5 点 HP = 10 个斜切亮青蓝格） */
const SEGMENTS_PER_HP = 2;

export const HealthBar: React.FC<HealthBarProps> = ({
  hp,
  maxHp = MAX_HP,
  damagedKey,
  label,
}) => {
  const clamped = Math.max(0, Math.min(maxHp, hp));
  const totalSegments = maxHp * SEGMENTS_PER_HP;
  const activeSegments = clamped * SEGMENTS_PER_HP;
  const isCritical = clamped === 1;

  const prevSegmentsRef = useRef(activeSegments);
  const [losingRange, setLosingRange] = useState<[number, number] | null>(null);

  // 扣血瞬间对刚减少的右侧段触发红白闪烁过渡
  useEffect(() => {
    const prev = prevSegmentsRef.current;
    prevSegmentsRef.current = activeSegments;
    if (activeSegments < prev) {
      setLosingRange([activeSegments, prev]);
      const timer = window.setTimeout(() => setLosingRange(null), 520);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [activeSegments]);

  return (
    <div
      key={damagedKey}
      role="progressbar"
      aria-label={`${label}: ${clamped}/${maxHp}`}
      aria-valuemin={0}
      aria-valuemax={maxHp}
      aria-valuenow={clamped}
      title={`${label}: ${clamped}/${maxHp}`}
      className={`h-5 w-40 overflow-hidden rounded-[2px] border-2 border-slate-100 bg-slate-300/95 p-[2px] shadow-[0_2px_0_#0f172a,0_5px_14px_rgba(0,0,0,0.78)] sm:h-[22px] sm:w-48 ${
        damagedKey > 0 ? 'animate-hp-damage' : ''
      }`}
    >
      {/* 浅灰斜纹底槽 + 向右上方倾斜的分段血量格块 */}
      <div className="health-bar-track relative flex h-full w-full items-stretch gap-[2px] overflow-hidden bg-slate-300 px-[3px]">
        {Array.from({ length: totalSegments }).map((_, idx) => {
          const isFilled = idx < activeSegments;
          const isLosing =
            losingRange !== null && idx >= losingRange[0] && idx < losingRange[1];

          return (
            <span
              key={idx}
              className={`-skew-x-[22deg] flex-1 transition-all duration-300 ${
                isFilled
                  ? isCritical
                    ? 'animate-pulse bg-gradient-to-b from-red-400 via-red-500 to-red-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]'
                    : 'bg-gradient-to-b from-sky-300 via-sky-500 to-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)]'
                  : isLosing
                    ? 'animate-hp-segment-loss'
                    : 'bg-slate-400/55'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
};
