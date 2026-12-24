import React, { useState } from 'react';
import type { SpeakerId } from '../types/protocol';
import type { LocaleDict } from '../i18n/locales/zh';
import { CHARACTER_THEMES, TEXTBOX_ARROW, TEXTBOX_BG } from '../engine/assetMap';

interface DialogueBoxProps {
  visible: boolean;
  speaker: SpeakerId;
  text: string;
  isTypingComplete: boolean;
  waitingForAdvance: boolean;
  dict: LocaleDict;
  onAdvance: () => void;
}

export const DialogueBox: React.FC<DialogueBoxProps> = ({
  visible,
  speaker,
  text,
  isTypingComplete,
  waitingForAdvance,
  dict,
  onAdvance,
}) => {
  const [boxFailed, setBoxFailed] = useState(false);
  const [arrowFailed, setArrowFailed] = useState(false);

  if (!visible) return null;

  const speakerName = dict.speakers[speaker] || speaker;
  const theme = CHARACTER_THEMES[speaker] ?? CHARACTER_THEMES.system;

  return (
    <div
      className="pointer-events-auto h-[23vh] min-h-[132px] max-h-[210px] w-full max-w-5xl cursor-pointer select-none transition-all duration-200 [@media(max-height:450px)]:min-h-[104px]"
      onClick={(e) => {
        e.stopPropagation();
        onAdvance();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onAdvance();
        }
      }}
    >
      {/* 角色名牌 */}
        <div className="relative z-10 -mb-1 ml-1 inline-flex items-center">
          <div
            className="font-pixel rounded-t-sm border-2 border-b-0 px-3.5 py-0.5 text-xs tracking-wider text-white shadow sm:text-sm md:text-base"
            style={{
              backgroundColor: theme.bgColor,
              borderColor: '#f59e0b',
            }}
          >
            {speakerName}
          </div>
        </div>

        {/* 主对话框容器 */}
        <div className="relative h-[calc(100%-26px)] w-full overflow-hidden rounded-b-sm rounded-tr-sm border-2 border-amber-400/80 bg-[#071329]/92 shadow-[0_10px_32px_rgba(0,0,0,0.88)]">
          {!boxFailed && (
            <img
              src={TEXTBOX_BG}
              alt=""
              onError={() => setBoxFailed(true)}
              className="pixelated pointer-events-none absolute inset-0 h-full w-full object-fill opacity-95"
              draggable={false}
            />
          )}

          <div className="relative z-10 flex h-full w-full flex-col justify-between px-4 py-3 sm:px-6 sm:py-4">
            <p className="font-pixel overflow-y-auto pr-7 text-base leading-relaxed text-white sm:text-xl md:text-2xl [@media(max-height:450px)]:text-base [@media(max-height:450px)]:leading-5">
              {text}
            </p>

            {/* 右下角跳动步进箭头 */}
            {isTypingComplete && waitingForAdvance && (
              <div className="pointer-events-none absolute right-4 bottom-2.5 flex items-center gap-2">
                <span className="hidden text-xs text-amber-200/85 sm:inline">
                  {dict.stage.clickToContinue}
                </span>
                {!arrowFailed ? (
                  <img
                    src={TEXTBOX_ARROW}
                    alt=""
                    onError={() => setArrowFailed(true)}
                    className="pixelated h-5 w-5 object-contain"
                    draggable={false}
                  />
                ) : (
                  <span className="font-pixel animate-bounce text-base text-amber-300">▼</span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
  );
};
