import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Language } from '../i18n';

interface HelpModeOverlayProps {
  active: boolean;
  lang: Language;
  onExit: () => void;
}

export const HelpModeOverlay: React.FC<HelpModeOverlayProps> = ({
  active,
  lang,
  onExit,
}) => {
  const [tip, setTip] = useState<{
    text: string;
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);

  useEffect(() => {
    document.body.classList.toggle('help-mode-active', active);
    if (!active) {
      setTip(null);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const helpEl = target?.closest?.('[data-help]') as HTMLElement | null;
      if (!helpEl) {
        setTip(null);
        return;
      }
      const text = helpEl.getAttribute('data-help');
      if (!text) {
        setTip(null);
        return;
      }
      const rect = helpEl.getBoundingClientRect();
      const placeBelow = rect.top < 110;
      const left = Math.max(
        145,
        Math.min(window.innerWidth - 145, rect.left + rect.width / 2)
      );
      setTip({
        text,
        top: placeBelow ? rect.bottom + 8 : rect.top - 8,
        left,
        placeBelow,
      });
    };

    const onMouseLeave = () => setTip(null);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('mouseleave', onMouseLeave);

    return () => {
      document.body.classList.remove('help-mode-active');
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [active, onExit]);

  if (!active) return null;

  return createPortal(
    <>
      <div className="help-mode-banner">
        <span>
          {lang === 'ko'
            ? '도움말 모드 켜짐 — 궁금한 메뉴나 영역에 마우스를 올려보세요 (ESC 또는 ? 클릭으로 종료)'
            : 'Help Mode ON — Hover over any menu or panel to see what it does (Press ESC or ? to exit)'}
        </span>
      </div>
      {tip && (
        <div
          className={`help-tip-popover ${tip.placeBelow ? 'below' : 'above'}`}
          style={{ top: tip.top, left: tip.left }}
        >
          {tip.text}
        </div>
      )}
    </>,
    document.body
  );
};
