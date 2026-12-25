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

const MAX_DIALOGUE_LINES = 2;
const MAX_DIALOGUE_SENTENCES = 2;
const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function measurePage(probe: HTMLElement, text: string, available: number) {
  // 一次最多说两句。下一句放不下时，先在上一句的句末停顿。
  let end = 0;
  let count = 0;
  for (const { index, segment } of sentences.segment(text)) {
    if (segment.trim() && count === MAX_DIALOGUE_SENTENCES) break;
    probe.textContent = text.slice(0, index + segment.length);
    if (probe.offsetHeight > available) break;
    end = index + segment.length;
    if (segment.trim()) count += 1;
  }
  if (count || end === text.length) return end;

  // 单句超长时按实测宽高二分，避免在组合字符或表情内部断开。
  const segments = graphemes.segment(text);
  let low = segments.containing(0)!.segment.length;
  let high = text.length;
  while (low < high) {
    const mid = segments.containing(Math.floor((low + high) / 2))!;
    const end = mid.index + mid.segment.length;
    probe.textContent = text.slice(0, end);
    if (probe.offsetHeight <= available) low = end;
    else high = mid.index;
  }
  // 尽量在逗号、分号或单词之间换页，连续的长标识符才按字素切分。
  const page = text.slice(0, low);
  const breaks = /[，、；;]+[ \t]*|[,：:][ \t]+|\s+/gu;
  let boundary = 0;
  for (const match of page.matchAll(breaks)) {
    boundary = match.index + match[0].length;
  }
  return boundary >= low / 2 && page.slice(0, boundary).trim() ? boundary : low;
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
      const lines = Math.max(1, Math.min(
        MAX_DIALOGUE_LINES,
        Math.floor((space.clientHeight - frameHeight - 2) / lineHeight)
      ));
      const available = Math.ceil(lines * lineHeight);
      const probe = paragraph.cloneNode(false) as HTMLParagraphElement;
      Object.assign(probe.style, {
        position: 'absolute', visibility: 'hidden', width: style.width, minHeight: '0',
      });
      paragraph.after(probe);
      const length = measurePage(probe, fullText, available);
      probe.remove();
      // 不随台词长短撑高，换页和逐字播放期间名牌也保持原位。
      paragraph.style.minHeight = `${available}px`;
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

      {/* 每页最多两行，继续提示单独留白。 */}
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
