import React, { useEffect, useState } from 'react';
import {
  BADGE_EVIDENCE_ID,
  FALLBACK_POINTER_COORD,
  POINTER_MAX_PERCENT,
} from '../config/constants';
import type { EvidenceCloseupData, PointerCoord } from '../types/protocol';
import type { LocaleDict } from '../i18n/locales/zh';
import { BADGE_IMG, EVIDENCE_BG, POINTER_IMG } from '../engine/assetMap';

interface EvidenceCloseupProps {
  data: EvidenceCloseupData | null;
  highlightReady: boolean;
  dict: LocaleDict;
}

function isValidCoord(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 100 && y >= 0 && y <= 100;
}

function resolvePointerCoord(data: EvidenceCloseupData): PointerCoord {
  if (data.pointer && isValidCoord(data.pointer.x, data.pointer.y)) {
    return data.pointer;
  }
  const box = data.highlight_box;
  if (
    box &&
    isValidCoord(box.x, box.y) &&
    Number.isFinite(box.w) &&
    Number.isFinite(box.h) &&
    box.w > 0 &&
    box.h > 0
  ) {
    return {
      x: Math.min(POINTER_MAX_PERCENT, box.x + box.w / 2),
      y: Math.min(POINTER_MAX_PERCENT, box.y + box.h / 2),
    };
  }
  return FALLBACK_POINTER_COORD;
}

export const EvidenceCloseup: React.FC<EvidenceCloseupProps> = ({
  data,
  highlightReady,
  dict,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [pointerFailed, setPointerFailed] = useState(false);

  const imageSrc =
    data?.image_url || (data?.evidence_id === BADGE_EVIDENCE_ID ? BADGE_IMG : '');

  useEffect(() => {
    setImgFailed(false);
  }, [imageSrc]);

  if (!data) return null;

  const pointer = resolvePointerCoord(data);
  const calloutText = data.callout || dict.stage.fallbackCallout;
  const titleText = data.title || dict.stage.fallbackEvidenceTitle;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[8%] bottom-[28%] z-30 flex items-center justify-center px-4">
      <div
        className="court-panel-frame relative flex h-full max-h-[94%] w-[78%] max-w-[560px] flex-col overflow-hidden rounded-sm bg-[#0b1933]/95 p-2.5"
        style={{
          backgroundImage: `url(${EVIDENCE_BG})`,
          backgroundSize: 'cover',
        }}
      >
        {/* 特写顶部标题栏 */}
        <div className="mb-1.5 flex items-center justify-between rounded-sm border border-blue-400/40 bg-[#071022]/90 px-2.5 py-1">
          <span className="font-pixel truncate text-xs text-amber-200 sm:text-sm">
            {titleText}
          </span>
          <span className="rounded-xs bg-blue-600/85 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white">
            {dict.stage.evidenceTag}
          </span>
        </div>

        {/* 证物图片与弹跳指证小手指 */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-sm border border-slate-600/60 bg-slate-950/90">
          {imageSrc && !imgFailed ? (
            <div className="relative flex h-full w-full items-center justify-center">
              <img
                src={imageSrc}
                alt={titleText}
                onError={() => setImgFailed(true)}
                className="max-h-full max-w-full object-contain select-none"
                draggable={false}
              />

              {/* 仅展示弹跳指证小手指（无红框遮挡） */}
              {highlightReady && (
                <div className="pointer-events-none absolute inset-0">
                  <div
                    className="animate-pointer-bounce absolute z-20"
                    style={{
                      left: `${pointer.x}%`,
                      top: `${pointer.y}%`,
                    }}
                  >
                    {!pointerFailed ? (
                      <img
                        src={POINTER_IMG}
                        alt=""
                        onError={() => setPointerFailed(true)}
                        className="h-11 w-11 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.9)] sm:h-14 sm:w-14"
                        draggable={false}
                      />
                    ) : (
                      <span className="text-3xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                        👆
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center p-4 text-center">
              <div className="mb-2 text-3xl">📄</div>
              <div className="font-pixel text-sm text-amber-200">{titleText}</div>
            </div>
          )}
        </div>

        {/* 关键标注条 */}
        {highlightReady && calloutText && (
          <div className="mt-1.5 rounded-sm border border-amber-400/75 bg-[#081329]/95 px-3 py-1 text-center shadow">
            <span className="font-pixel text-xs text-amber-100 sm:text-sm">
              {calloutText}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
