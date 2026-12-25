import React, { useMemo } from 'react';
import { VERDICT_CONFETTI_COUNT } from '../config/constants';

interface ConfettiOverlayProps {
  visible: boolean;
}

interface ConfettiPiece {
  id: number;
  leftPct: number;
  delayMs: number;
  durationMs: number;
  widthPx: number;
  heightPx: number;
  swayPx: number;
  color: string;
}

const CONFETTI_COLORS = [
  '#ef4444',
  '#3b82f6',
  '#facc15',
  '#f472b6',
  '#22d3ee',
  '#34d399',
  '#ffffff',
  '#fb923c',
];

/** 原著「无罪」全景欢呼漫天彩色纸屑粒子层（纯 CSS 3D 翻转飘落，无外部依赖） */
export const ConfettiOverlay: React.FC<ConfettiOverlayProps> = ({ visible }) => {
  const pieces = useMemo<ConfettiPiece[]>(() => {
    return Array.from({ length: VERDICT_CONFETTI_COUNT }, (_, idx) => {
      // 确定性伪随机分布，避免渲染抖动
      const seed1 = ((idx * 37 + 13) % 97) / 97;
      const seed2 = ((idx * 53 + 29) % 89) / 89;
      const seed3 = ((idx * 71 + 7) % 83) / 83;

      return {
        id: idx,
        leftPct: Math.round(seed1 * 98 * 10) / 10,
        delayMs: Math.round(seed2 * 900),
        durationMs: 1450 + Math.round(seed3 * 1050),
        widthPx: 8 + (idx % 3) * 4,
        heightPx: 14 + ((idx + 1) % 3) * 5,
        swayPx: (idx % 2 === 0 ? 1 : -1) * (18 + Math.round(seed1 * 38)),
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      };
    });
  }, []);

  if (!visible) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-35 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece"
          style={
            {
              left: `${p.leftPct}%`,
              width: `${p.widthPx}px`,
              height: `${p.heightPx}px`,
              backgroundColor: p.color,
              animationDelay: `${p.delayMs}ms`,
              animationDuration: `${p.durationMs}ms`,
              '--confetti-sway': `${p.swayPx}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
