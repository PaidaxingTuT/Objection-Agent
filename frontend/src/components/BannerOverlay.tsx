import React, { useEffect, useState } from 'react';
import type { BannerType, Lang } from '../types/protocol';
import { getDict } from '../i18n';
import { getBannerImagePath, isVerdictBanner } from '../engine/assetMap';

interface BannerOverlayProps {
  banner: BannerType | null;
  bannerLang: Lang;
  uiLang: Lang;
}

export const BannerOverlay: React.FC<BannerOverlayProps> = ({
  banner,
  bannerLang,
  uiLang,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const imgSrc = banner ? getBannerImagePath(banner, bannerLang) : null;

  useEffect(() => {
    setImgFailed(false);
  }, [imgSrc, banner]);

  if (!banner) return null;

  if (isVerdictBanner(banner)) {
    const isNotGuilty = banner === 'NOT_GUILTY';
    const text = getDict(uiLang).banners[banner];
    const isEnglish = uiLang === 'en';

    return (
      <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.45)_0%,rgba(0,0,0,0.84)_100%)] px-4">
        <div
          className={`animate-verdict-stamp font-pixel select-none text-center font-black leading-none whitespace-nowrap ${
            isEnglish
              ? 'text-[clamp(3.8rem,11vw,9.5rem)] tracking-[0.08em] pl-[0.08em]'
              : 'text-[clamp(5.5rem,18vw,14rem)] tracking-[0.28em] pl-[0.28em]'
          } ${isNotGuilty ? 'verdict-text-not-guilty' : 'verdict-text-guilty'}`}
        >
          {text}
        </div>
      </div>
    );
  }

  const fallbackText = getDict(bannerLang).banners[banner];
  const colorStyle =
    banner === 'OBJECTION'
      ? 'from-red-600 via-orange-500 to-yellow-400 border-yellow-200'
      : banner === 'HOLD_IT'
        ? 'from-blue-600 via-sky-500 to-cyan-300 border-cyan-100'
        : 'from-amber-500 via-orange-500 to-red-600 border-amber-100';

  return (
    <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center overflow-hidden bg-black/20 px-4">
      {imgSrc && !imgFailed ? (
        <img
          src={imgSrc}
          alt={fallbackText}
          onError={() => setImgFailed(true)}
          className="pixelated animate-banner-slam w-[74vw] max-w-[920px] max-h-[64vh] object-contain drop-shadow-[0_14px_34px_rgba(0,0,0,0.92)] select-none"
          draggable={false}
        />
      ) : (
        <div
          className={`animate-banner-slam font-pixel -rotate-6 rounded-xl border-[6px] bg-gradient-to-br px-10 py-5 text-6xl font-black tracking-wider text-white shadow-[0_16px_42px_rgba(0,0,0,0.92)] sm:px-14 sm:py-7 sm:text-8xl ${colorStyle}`}
        >
          {fallbackText}
        </div>
      )}
    </div>
  );
};
