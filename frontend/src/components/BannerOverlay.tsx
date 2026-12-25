import React, { useEffect, useState } from 'react';
import type { BannerType, Lang } from '../types/protocol';
import type { VerdictPhase } from '../engine/eventQueue';
import { getDict } from '../i18n';
import { getBannerImagePath, isVerdictBanner } from '../engine/assetMap';

interface BannerOverlayProps {
  banner: BannerType | null;
  verdictPhase: VerdictPhase;
  bannerLang: Lang;
  uiLang: Lang;
}

export const BannerOverlay: React.FC<BannerOverlayProps> = ({
  banner,
  verdictPhase,
  bannerLang,
  uiLang,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const imgSrc = banner ? getBannerImagePath(banner, bannerLang) : null;

  useEffect(() => {
    setImgFailed(false);
  }, [imgSrc, banner]);

  if (!banner) return null;

  // 原著级「无罪 / 有罪」左右分拍巨字砸屏（无全屏黑幕，保留裁判长清晰居中）
  if (isVerdictBanner(banner)) {
    if (verdictPhase === 'idle') return null;

    const isNotGuilty = banner === 'NOT_GUILTY';
    const [leftChar, rightChar] = getDict(uiLang).verdictSplit[banner];
    const isEnglish = uiLang === 'en';
    const showLeft = verdictPhase === 'left' || verdictPhase === 'both' || verdictPhase === 'burst';
    const showRight = verdictPhase === 'both' || verdictPhase === 'burst';
    const isBursting = verdictPhase === 'burst';

    const sizeClass = isEnglish
      ? 'text-[min(17vw,28vh)]'
      : 'text-[min(34vw,48vh)]';
    const toneClass = isNotGuilty ? 'verdict-text-not-guilty' : 'verdict-text-guilty';

    return (
      <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden select-none">
        {/* 左侧顶天立地巨字（夹立于裁判长头部与双肩左侧） */}
        {showLeft && (
          <div className="absolute top-[6vh] left-[3vw]">
            <div
              className={`font-pixel font-black leading-none whitespace-nowrap ${sizeClass} ${toneClass} ${
                isBursting ? 'animate-verdict-burst-left' : 'animate-verdict-char-slam'
              }`}
            >
              {leftChar}
            </div>
          </div>
        )}

        {/* 右侧顶天立地巨字（夹立于裁判长头部与双肩右侧） */}
        {showRight && (
          <div className="absolute top-[6vh] right-[3vw]">
            <div
              className={`font-pixel font-black leading-none whitespace-nowrap ${sizeClass} ${toneClass} ${
                isBursting ? 'animate-verdict-burst-right' : 'animate-verdict-char-slam'
              }`}
            >
              {rightChar}
            </div>
          </div>
        )}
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
