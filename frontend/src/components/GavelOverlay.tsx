import React, { useEffect, useState } from 'react';
import { GAVEL_FRAME_1_MS, GAVEL_FRAME_2_MS } from '../config/constants';
import { GAVEL_ASSETS } from '../engine/assetMap';

interface GavelOverlayProps {
  visible: boolean;
  fallbackLabel: string;
}

export const GavelOverlay: React.FC<GavelOverlayProps> = ({ visible, fallbackLabel }) => {
  const [frame, setFrame] = useState<0 | 1 | 2>(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setFrame(0);
    setFailed(false);
    const t1 = window.setTimeout(() => setFrame(1), GAVEL_FRAME_1_MS);
    const t2 = window.setTimeout(() => setFrame(2), GAVEL_FRAME_2_MS);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [visible]);

  if (!visible) return null;

  const gavelSrc =
    frame === 0 ? GAVEL_ASSETS.gavel1 : frame === 1 ? GAVEL_ASSETS.gavel2 : GAVEL_ASSETS.gavel3;

  if (failed) {
    return (
      <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#23140b]/90">
        <div className="animate-court-shake font-pixel rounded-lg border-4 border-amber-400 bg-amber-950/90 px-8 py-5 text-3xl text-amber-200 shadow-2xl">
          🔨 {fallbackLabel}
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden bg-black">
      <img
        src={GAVEL_ASSETS.bg}
        alt=""
        onError={() => setFailed(true)}
        className="pixelated absolute inset-0 h-full w-full object-cover"
        draggable={false}
      />
      <img
        src={GAVEL_ASSETS.block}
        alt=""
        onError={() => setFailed(true)}
        className="pixelated absolute inset-0 h-full w-full object-contain"
        draggable={false}
      />
      <img
        src={gavelSrc}
        alt=""
        onError={() => setFailed(true)}
        className="pixelated absolute inset-0 h-full w-full object-contain"
        draggable={false}
      />
      {frame === 2 && (
        <img
          src={GAVEL_ASSETS.impact}
          alt=""
          className="pixelated absolute inset-0 h-full w-full object-contain mix-blend-screen"
          draggable={false}
        />
      )}
    </div>
  );
};
