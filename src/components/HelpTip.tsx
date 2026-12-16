import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';

interface HelpTipProps {
  text: string;
}

export const HelpTip: React.FC<HelpTipProps> = ({ text }) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeBelow: boolean }>({
    top: 0,
    left: 0,
    placeBelow: true,
  });
  const triggerRef = useRef<HTMLSpanElement | null>(null);

  const show = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const placeBelow = rect.top < 110;
    const clampedLeft = Math.max(130, Math.min(window.innerWidth - 130, rect.left + rect.width / 2));
    setCoords({
      top: placeBelow ? rect.bottom + 8 : rect.top - 8,
      left: clampedLeft,
      placeBelow,
    });
    setOpen(true);
  };

  const hide = () => setOpen(false);

  return (
    <span
      ref={triggerRef}
      className="help-tip-icon"
      role="button"
      tabIndex={0}
      aria-label={text}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onClick={(e) => {
        e.stopPropagation();
        if (open) hide();
        else show();
      }}
    >
      ?
      {open &&
        createPortal(
          <div
            className={`help-tip-popover ${coords.placeBelow ? 'below' : 'above'}`}
            style={{ top: coords.top, left: coords.left }}
          >
            {text}
          </div>,
          document.body
        )}
    </span>
  );
};
