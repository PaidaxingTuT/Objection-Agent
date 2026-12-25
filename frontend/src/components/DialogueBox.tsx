import React, { useLayoutEffect, useRef, useState } from 'react';
import type { SpeakerId } from '../types/protocol';
import type { LocaleDict } from '../i18n/locales/zh';
import { CHARACTER_THEMES, TEXTBOX_ARROW, TEXTBOX_BG } from '../engine/assetMap';

interface DialogueBoxProps {
  visible: boolean;
  speaker: SpeakerId;
  text: string;
  fullText: string;
  onPageLength: (length: number) => void;
  isTypingComplete: boolean;
  waitingForAdvance: boolean;
  dict: LocaleDict;
  onAdvance: () => void;
}

// 使用正文的字体、缩进和换行规则实测，按完整字素寻找当前页能容纳的最长前缀。
function measurePage(probe: HTMLElement, text: string, available: number) {
  probe.textContent = text;
  if (probe.offsetHeight <= available) return text.length;

  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);
  let low = segments.containing(0)!.segment.length;
  let high = text.length;
  while (low < high) {
    const mid = segments.containing(Math.floor((low + high) / 2))!;
    const end = mid.index + mid.segment.length;
    probe.textContent = text.slice(0, end);
    if (probe.offsetHeight <= available) low = end;
    else high = mid.index;
  }
  probe.textContent = text.slice(0, low);
  return low;
}

export const DialogueBox: React.FC<DialogueBoxProps> = ({
  visible,
  speaker,
  text,
  fullText,
  onPageLength,
  isTypingComplete,
  waitingForAdvance,
  dict,
  onAdvance,
}) => {
  const [boxFailed, setBoxFailed] = useState(false);
  const [arrowFailed, setArrowFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const paragraph = textRef.current;
    const space = box?.parentElement;
    if (!box || !paragraph || !space || !fullText) return;

    const layout = () => {
      // 扣除名牌、边框、内边距和箭头的空间。横屏时也至少留一整行。
      const style = getComputedStyle(paragraph);
      const lineHeight = parseFloat(style.lineHeight);
      const frameHeight = box.offsetHeight - paragraph.offsetHeight;
      const available = Math.max(
        Math.ceil(lineHeight),
        Math.min(space.clientHeight - frameHeight - 2, window.innerHeight * 0.42)
      );
      const probe = paragraph.cloneNode(false) as HTMLParagraphElement;
      Object.assign(probe.style, {
        position: 'absolute', visibility: 'hidden', width: style.width, minHeight: '0',
      });
      paragraph.after(probe);
      const length = measurePage(probe, fullText, available);
      // 预留当前整页的高度，逐字播放时文字和名牌不会逐行向上跳。
      const height = Math.max(probe.offsetHeight, Math.min(available, 3 * lineHeight));
      probe.remove();
      paragraph.style.minHeight = `${height}px`;
      onPageLength(length);
    };

    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(space);
    document.fonts.addEventListener('loadingdone', layout);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', layout);
    };
  }, [visible, fullText, isTypingComplete, onPageLength]);

  if (!visible) return null;

  const speakerName = dict.speakers[speaker] || speaker;
  const theme = CHARACTER_THEMES[speaker] ?? CHARACTER_THEMES.system;

  return (
    <div
      ref={boxRef}
      className="pointer-events-auto relative w-full min-w-0 shrink-0 cursor-pointer select-none"
      onClick={(e) => {
        e.stopPropagation();
        onAdvance();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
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

      {/* 主对话框容器（高度随文字自适应撑开，严禁出现滚动条或裁切底行） */}
      <div className="relative w-full rounded-b-sm rounded-tr-sm border-2 border-amber-400/80 bg-[#071329]/92 shadow-[0_10px_32px_rgba(0,0,0,0.88)]">
        {!boxFailed && (
          <img
            src={TEXTBOX_BG}
            alt=""
            onError={() => setBoxFailed(true)}
            className="pixelated pointer-events-none absolute inset-0 h-full w-full object-fill opacity-95"
            draggable={false}
          />
        )}

        <div className="relative z-10 w-full px-5 pt-4 pb-9 sm:px-7 sm:pt-5 sm:pb-10 [@media(max-height:450px)]:pt-2 [@media(max-height:450px)]:pb-8">
          <p
            ref={textRef}
            className="font-pixel min-w-0 text-base leading-[1.6] whitespace-break-spaces text-white [overflow-wrap:anywhere] sm:text-xl md:text-[22px] [@media(max-height:450px)]:text-base [@media(max-height:450px)]:leading-6"
          >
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
