import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Diamond,
  FlipHorizontal2,
  MinusSquare,
  Pause,
  Play,
  PlusSquare,
  Repeat,
  Trash2,
} from 'lucide-react';
import { AnimationClipData, InterpolationMode } from '../types/animation';
import { Translations } from '../i18n';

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
  onDeleteClipFrame: () => void;
  onInsertClipFrame: () => void;
  onCopyPose: () => void;
  onPastePose: () => void;
  hasCopiedPose: boolean;
  onMirrorClip: () => void;
  onChangeInterpolation: (mode: InterpolationMode) => void;
  onChangeFps: (fps: number) => void;
  lang: 'ko' | 'en';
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
  onDeleteClipFrame,
  onInsertClipFrame,
  onCopyPose,
  onPastePose,
  hasCopiedPose,
  onMirrorClip,
  onChangeInterpolation,
  onChangeFps,
  lang,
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
          <button
            type="button"
            className={`btn-key ${hasKeyAtCurrent ? 'has-key' : ''}`}
            data-help={t.help.setKey}
            onClick={onSetKeyframe}
          >
            <Diamond size={13} />
            <span>{hasKeyAtCurrent ? t.updateKey : t.setKey}</span>
          </button>
          <button
            type="button"
            className="btn-icon"
            disabled={!hasKeyAtCurrent}
            data-help={
              lang === 'ko'
                ? '현재 프레임의 키프레임만 삭제합니다. (단축키: Delete)'
                : 'Delete only the keyframe at the current frame. (Shortcut: Delete)'
            }
            onClick={onDeleteKeyframe}
            title={`${t.deleteKey} (Delete)`}
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            className="btn-icon"
            disabled={clip.totalFrames <= 1}
            data-help={
              lang === 'ko'
                ? '현재 프레임을 클립에서 제거하고 뒤의 키프레임을 1프레임씩 앞당깁니다. (단축키: Shift+Delete / Shift+Backspace)'
                : 'Remove current frame from clip and shift later keyframes left by 1. (Shortcut: Shift+Delete)'
            }
            onClick={onDeleteClipFrame}
            title={
              lang === 'ko'
                ? '클립 프레임 삭제 (Shift+Delete)'
                : 'Delete Clip Frame (Shift+Delete)'
            }
          >
            <MinusSquare size={14} />
          </button>
          <button
            type="button"
            className="btn-icon"
            data-help={
              lang === 'ko'
                ? '현재 위치에 빈 프레임을 1개 삽입하고 뒤의 키프레임을 뒤로 밀어 선딜/역경직을 늘립니다. (단축키: Shift+Insert)'
                : 'Insert 1 frame at playhead and shift later keyframes right. (Shortcut: Shift+Insert)'
            }
            onClick={onInsertClipFrame}
            title={
              lang === 'ko'
                ? '클립 프레임 삽입 (Shift+Insert)'
                : 'Insert Clip Frame (Shift+Insert)'
            }
          >
            <PlusSquare size={14} />
          </button>
          <button
            type="button"
            className="btn-icon"
            data-help={
              lang === 'ko'
                ? '현재 프레임의 전신 포즈를 복사합니다. 역경직(홀드) 프레임 만들 때 유용합니다. (Ctrl+C)'
                : 'Copy current full-body pose. Great for creating Hit-Stop hold frames. (Ctrl+C)'
            }
            onClick={onCopyPose}
            title={lang === 'ko' ? '포즈 복사 (Ctrl+C)' : 'Copy Pose (Ctrl+C)'}
          >
            <ClipboardCopy size={13} />
          </button>
          <button
            type="button"
            className="btn-icon"
            disabled={!hasCopiedPose}
            data-help={
              lang === 'ko'
                ? '복사한 포즈를 현재 프레임에 붙여넣고 키프레임으로 저장합니다. (Ctrl+V)'
                : 'Paste copied pose onto the current frame. (Ctrl+V)'
            }
            onClick={onPastePose}
            title={lang === 'ko' ? '포즈 붙여넣기 (Ctrl+V)' : 'Paste Pose (Ctrl+V)'}
          >
            <ClipboardPaste size={13} />
          </button>
          <button
            type="button"
            className="btn-icon"
            data-help={
              lang === 'ko'
                ? '현재 클립의 좌우 본 동작을 반전시켜 반대발 발차기 바리에이션을 만듭니다. (Shift+M)'
                : 'Mirror the current animation clip left-to-right. (Shift+M)'
            }
            onClick={onMirrorClip}
            title={lang === 'ko' ? '좌우 반전 (Shift+M)' : 'Mirror Left/Right (Shift+M)'}
          >
            <FlipHorizontal2 size={14} />
          </button>
          <label className="toggle-chip" data-help={t.help.autoKey}>
            <input type="checkbox" checked={autoKey} onChange={onToggleAutoKey} />
            <span>{t.autoKey}</span>
          </label>
        </div>

        <div className="ctrl-group">
          {availableClips.length > 0 && (
            <select
              className="mini-select clip-select"
              data-help={t.help.clipSelect}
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
          )}
          <select
            className="mini-select"
            data-help={t.help.interpolation}
            value={clip.interpolation}
            onChange={(e) => onChangeInterpolation(e.target.value as InterpolationMode)}
          >
            <option value="smooth">{t.interpSmooth}</option>
            <option value="easeInOut">{t.interpEase}</option>
            <option value="linear">{t.interpLinear}</option>
          </select>
          <select
            className="mini-select"
            data-help={t.help.fps}
            value={clip.fps}
            onChange={(e) => onChangeFps(Number(e.target.value))}
          >
            <option value={24}>{t.fpsLabel(24)}</option>
            <option value={30}>{t.fpsLabel(30)}</option>
            <option value={60}>{t.fpsLabel(60)}</option>
          </select>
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
