import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Diamond,
  Pause,
  Play,
  Repeat,
  Trash2,
} from 'lucide-react';
import { AnimationClipData, InterpolationMode } from '../types/animation';
import { Translations } from '../i18n';
import { HelpTip } from './HelpTip';

interface TimelineDockProps {
  clip: AnimationClipData;
  availableClips: AnimationClipData[];
  activeClipIndex: number;
  currentFrame: number;
  isPlaying: boolean;
  loop: boolean;
  autoKey: boolean;
  onSelectClip: (index: number) => void;
  onSeek: (frame: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onToggleAutoKey: () => void;
  onSetKeyframe: () => void;
  onDeleteKeyframe: () => void;
  onChangeInterpolation: (mode: InterpolationMode) => void;
  onChangeFps: (fps: number) => void;
  t: Translations;
}

export const TimelineDock: React.FC<TimelineDockProps> = ({
  clip,
  availableClips,
  activeClipIndex,
  currentFrame,
  isPlaying,
  loop,
  autoKey,
  onSelectClip,
  onSeek,
  onTogglePlay,
  onToggleLoop,
  onToggleAutoKey,
  onSetKeyframe,
  onDeleteKeyframe,
  onChangeInterpolation,
  onChangeFps,
  t,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const roundedFrame = Math.round(currentFrame);
  const hasKeyAtCurrent = clip.keyframes.some((k) => k.frame === roundedFrame);

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Math.round(ratio * clip.totalFrames));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    scrubFromClientX(e.clientX);
  };

  const tickStep = clip.totalFrames > 150 ? 20 : clip.totalFrames > 80 ? 10 : 4;
  const ticks: number[] = [];
  for (let f = 0; f <= clip.totalFrames; f += tickStep) {
    ticks.push(f);
  }

  const playheadPct = (currentFrame / Math.max(1, clip.totalFrames)) * 100;

  return (
    <footer className="timeline-dock">
      <div className="timeline-controls">
        <div className="ctrl-group">
          <button
            type="button"
            className="btn-icon"
            onClick={() => onSeek(Math.max(0, roundedFrame - 1))}
            title={t.prevFrame}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={`btn-play ${isPlaying ? 'active' : ''}`}
            onClick={onTogglePlay}
            title={t.playPause}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => onSeek(Math.min(clip.totalFrames, roundedFrame + 1))}
            title={t.nextFrame}
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className={`btn-icon ${loop ? 'active' : ''}`}
            onClick={onToggleLoop}
            title={t.toggleLoop}
          >
            <Repeat size={14} />
          </button>
          <span className="frame-readout">
            {t.frameLabel} <strong>{roundedFrame}</strong> / {clip.totalFrames}
          </span>
        </div>

        <div className="ctrl-group">
          <span className="tool-with-help">
            <button
              type="button"
              className={`btn-key ${hasKeyAtCurrent ? 'has-key' : ''}`}
              onClick={onSetKeyframe}
            >
              <Diamond size={13} />
              <span>{hasKeyAtCurrent ? t.updateKey : t.setKey}</span>
            </button>
            <HelpTip text={t.help.setKey} />
          </span>
          <button
            type="button"
            className="btn-icon"
            disabled={!hasKeyAtCurrent}
            onClick={onDeleteKeyframe}
            title={t.deleteKey}
          >
            <Trash2 size={14} />
          </button>
          <span className="tool-with-help">
            <label className="toggle-chip">
              <input type="checkbox" checked={autoKey} onChange={onToggleAutoKey} />
              <span>{t.autoKey}</span>
            </label>
            <HelpTip text={t.help.autoKey} />
          </span>
        </div>

        <div className="ctrl-group">
          {availableClips.length > 0 && (
            <span className="tool-with-help">
              <select
                className="mini-select clip-select"
                value={activeClipIndex}
                onChange={(e) => onSelectClip(Number(e.target.value))}
                aria-label={t.clipSelector}
              >
                {availableClips.map((c, idx) => (
                  <option key={`${c.name}-${idx}`} value={idx}>
                    {c.name}
                  </option>
                ))}
              </select>
              <HelpTip text={t.help.clipSelect} />
            </span>
          )}
          <span className="tool-with-help">
            <select
              className="mini-select"
              value={clip.interpolation}
              onChange={(e) => onChangeInterpolation(e.target.value as InterpolationMode)}
            >
              <option value="smooth">{t.interpSmooth}</option>
              <option value="easeInOut">{t.interpEase}</option>
              <option value="linear">{t.interpLinear}</option>
            </select>
            <HelpTip text={t.help.interpolation} />
          </span>
          <span className="tool-with-help">
            <select
              className="mini-select"
              value={clip.fps}
              onChange={(e) => onChangeFps(Number(e.target.value))}
            >
              <option value={24}>{t.fpsLabel(24)}</option>
              <option value={30}>{t.fpsLabel(30)}</option>
              <option value={60}>{t.fpsLabel(60)}</option>
            </select>
            <HelpTip text={t.help.fps} />
          </span>
        </div>
      </div>

      <div
        ref={trackRef}
        className="timeline-track"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      >
        <div className="timeline-ruler">
          {ticks.map((f) => (
            <div
              key={f}
              className="ruler-tick"
              style={{ left: `${(f / Math.max(1, clip.totalFrames)) * 100}%` }}
            >
              <span>{f}</span>
            </div>
          ))}
        </div>

        <div className="keyframe-lane">
          {clip.keyframes.map((kf) => (
            <div
              key={kf.frame}
              className={`key-diamond ${kf.frame === roundedFrame ? 'active' : ''}`}
              style={{ left: `${(kf.frame / Math.max(1, clip.totalFrames)) * 100}%` }}
              title={`${t.frameLabel} ${kf.frame}`}
              onClick={(e) => {
                e.stopPropagation();
                onSeek(kf.frame);
              }}
            />
          ))}
        </div>

        <div className="playhead" style={{ left: `${playheadPct}%` }}>
          <div className="playhead-cap" />
        </div>
      </div>
    </footer>
  );
};
