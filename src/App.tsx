import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpCircle,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  FileBox,
  Globe,
  HelpCircle,
  Languages,
  Minus,
  Move,
  Rotate3D,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  AnimationClipData,
  InterpolationMode,
  LoadedRig,
  PhysicsMetrics,
  PhysicsSettings,
  TransformMode,
  TransformSpace,
} from './types/animation';
import { createBuiltinHumanoidRig } from './engine/humanoidRig';
import { loadGlbRigFromFile, loadGlbRigFromUrl } from './engine/glbRigLoader';
import { exportAnimatedGlbBuffer, triggerGlbDownload } from './engine/glbExporter';
import {
  buildHeroMotionClips,
  fetchHeroMotions,
  isHeroVroidRig,
} from './engine/heroMotionLoader';
import {
  HERO_MOTIONS_URL,
  SAMPLE_MODELS,
  SampleModelEntry,
} from './engine/sampleCatalog';
import {
  applyBuiltinPresetPose,
  applyPoseAtFrame,
  captureCurrentPose,
  createDemoJumpClip,
  deleteClipFrameAt,
  deleteKeyframeAt,
  insertClipFrameAt,
  upsertKeyframe,
} from './engine/animationEngine';
import { mirrorAnimationClip } from './engine/ikAndMirror';
import { applyBallisticPhysicsToClip } from './engine/physicsEngine';
import { CameraPreset, Viewport3D, Viewport3DHandle } from './components/Viewport3D';
import { OutlinerPanel } from './components/OutlinerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineDock } from './components/TimelineDock';
import { HelpModeOverlay } from './components/HelpModeOverlay';
import { McpModal } from './components/McpModal';
import {
  DownloadProgressState,
  ReleaseUpdateInfo,
  UpdateModal,
} from './components/UpdateModal';
import { executeMcpTool, McpStudioContext } from './engine/mcpBridgeClient';
import { Language, TRANSLATIONS } from './i18n';
import pkg from '../package.json';

const APP_VERSION = pkg.version;
const GITHUB_RELEASES_API = 'https://api.github.com/repos/cruel-32/mea/releases/latest';
const GITHUB_RELEASES_PAGE = 'https://github.com/cruel-32/mea/releases/latest';

function isNewerSemver(latestTag: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(latestTag);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

const DEFAULT_PHYSICS_SETTINGS: PhysicsSettings = {
  showCoM: true,
  showGroundProjection: true,
  showSupportPolygon: true,
  showTrajectory: true,
  showBallisticGuide: true,
  showGhost: false,
  showVelocityVector: true,
  gravity: 9.81,
  groundContactThreshold: 0.16,
};

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>('ko');
  const t = TRANSLATIONS[lang];

  const [rig, setRig] = useState<LoadedRig | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<string>('office');
  const [availableClips, setAvailableClips] = useState<AnimationClipData[]>([]);
  const [activeClipIndex, setActiveClipIndex] = useState<number>(0);
  const [clip, setClip] = useState<AnimationClipData>({
    name: 'Animation Clip',
    fps: 30,
    totalFrames: 48,
    interpolation: 'smooth',
    keyframes: [],
  });
  const [currentFrame, setCurrentFrame] = useState<number>(0);
  const [selectedJointId, setSelectedJointId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<TransformMode>('rotate');
  const [transformSpace, setTransformSpace] = useState<TransformSpace>('local');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(true);
  const [autoKey, setAutoKey] = useState<boolean>(true);
  const [physicsSettings, setPhysicsSettings] = useState<PhysicsSettings>(
    DEFAULT_PHYSICS_SETTINGS
  );
  const [physicsMetrics, setPhysicsMetrics] = useState<PhysicsMetrics | null>(null);
  const [poseVersion, setPoseVersion] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [mcpConnected, setMcpConnected] = useState<boolean>(false);
  const [mcpModalOpen, setMcpModalOpen] = useState<boolean>(false);
  const [updateModalOpen, setUpdateModalOpen] = useState<boolean>(false);
  const [helpMode, setHelpMode] = useState<boolean>(false);
  const [openMenu, setOpenMenu] = useState<'file' | 'view' | 'tools' | null>(null);
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(235);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(275);
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null);
  const [copiedPose, setCopiedPose] = useState<ReturnType<typeof captureCurrentPose> | null>(null);
  const isElectronWin = Boolean(window.meaWindow?.isElectron && window.meaWindow.platform !== 'darwin');
  const isElectronMac = Boolean(window.meaWindow?.isElectron && window.meaWindow.platform === 'darwin');
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo>({
    currentVersion: APP_VERSION,
    latestVersion: null,
    hasUpdate: false,
    publishedAt: null,
    releaseUrl: GITHUB_RELEASES_PAGE,
    downloadUrl: GITHUB_RELEASES_PAGE,
    downloadFilename: 'MEA.Studio.Setup.exe',
    downloadLabel: 'Download Update',
    hasDirectBinary: false,
    notes: '',
    checked: false,
    checking: false,
    error: null,
  });
  const [updateProgress, setUpdateProgress] = useState<DownloadProgressState>({
    status: 'idle',
    percent: 0,
    receivedBytes: 0,
    totalBytes: 0,
  });
  const [isExportingGlb, setIsExportingGlb] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const undoStackRef = useRef<
    Array<{
      label: string;
      clip: AnimationClipData;
      frame: number;
      pose: ReturnType<typeof captureCurrentPose>;
    }>
  >([]);
  const redoStackRef = useRef<
    Array<{
      label: string;
      clip: AnimationClipData;
      frame: number;
      pose: ReturnType<typeof captureCurrentPose>;
    }>
  >([]);
  const statusTimerRef = useRef<number | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 3500);
  }, []);

  const activateRigAndClips = useCallback(
    (loaded: LoadedRig, clips: AnimationClipData[], sampleKey: string) => {
      const initialClip = clips[0] || createDemoJumpClip(loaded);
      const list = clips.length > 0 ? clips : [initialClip];
      applyPoseAtFrame(loaded, initialClip, 0);
      setRig(loaded);
      setSelectedSampleId(sampleKey);
      setAvailableClips(list);
      setActiveClipIndex(0);
      setClip(initialClip);
      setSelectedJointId(loaded.rootJointId);
      setCurrentFrame(0);
      setPoseVersion((v) => v + 1);
    },
    []
  );

  const loadSampleModel = useCallback(
    async (sampleId: SampleModelEntry['id']) => {
      setIsPlaying(false);
      const entry = SAMPLE_MODELS.find((m) => m.id === sampleId);
      if (!entry) return;

      if (entry.type === 'builtin') {
        const builtin = createBuiltinHumanoidRig();
        builtin.sampleId = 'mannequin';
        const demoClip = createDemoJumpClip(builtin);
        activateRigAndClips(builtin, [demoClip], 'mannequin');
        flashStatus(tRef.current.msgRestoredMannequin);
        return;
      }

      try {
        flashStatus(tRef.current.msgLoadingGlb(entry.fileName || entry.id));
        const loaded = await loadGlbRigFromUrl(entry.url!, entry.fileName || entry.id);
        loaded.sampleId = entry.id;

        let clips: AnimationClipData[] = loaded.embeddedClips ? [...loaded.embeddedClips] : [];

        // Attach converted move_data.gd Taekwondo & skill motions for VRoid Hero models
        if (entry.hasHeroMotions || (clips.length === 0 && isHeroVroidRig(loaded))) {
          try {
            const rawMotions = await fetchHeroMotions(HERO_MOTIONS_URL);
            const heroClips = buildHeroMotionClips(loaded, rawMotions);
            clips = [...clips, ...heroClips];
          } catch (motionErr) {
            console.warn('Could not attach hero motions:', motionErr);
          }
        }

        activateRigAndClips(loaded, clips, entry.id);
        flashStatus(tRef.current.msgLoadedGlb(loaded.name, loaded.joints.size));
      } catch (err) {
        console.error(`Failed to load sample "${sampleId}":`, err);
        flashStatus(tRef.current.msgFailedGlb((err as Error).message));
      }
    },
    [activateRigAndClips, flashStatus]
  );

  // Load sample/office.glb (+ 12 hero motions) as the default model on startup
  useEffect(() => {
    void loadSampleModel('office');
  }, [loadSampleModel]);

  const checkForUpdates = useCallback(async () => {
    setUpdateInfo((prev) => ({ ...prev, checking: true, error: null }));
    try {
      const res = await fetch(GITHUB_RELEASES_API);
      if (res.status === 404) {
        setUpdateInfo((prev) => ({
          ...prev,
          latestVersion: `v${APP_VERSION}`,
          hasUpdate: false,
          checked: true,
          checking: false,
          error: null,
        }));
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rel = (await res.json()) as {
        tag_name?: string;
        published_at?: string;
        html_url?: string;
        body?: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      };

      const latestTag = rel.tag_name || `v${APP_VERSION}`;
      const hasUpdate = isNewerSemver(latestTag, APP_VERSION);
      const isMac = navigator.userAgent.toLowerCase().includes('mac');
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const preferred = isMac
        ? assets.find((a) => /\.dmg$/i.test(a.name))
        : assets.find((a) => /setup.*\.exe$/i.test(a.name)) ||
          assets.find((a) => /\.exe$/i.test(a.name));

      setUpdateInfo({
        currentVersion: APP_VERSION,
        latestVersion: latestTag,
        hasUpdate,
        publishedAt: rel.published_at || null,
        releaseUrl: rel.html_url || GITHUB_RELEASES_PAGE,
        downloadUrl: preferred?.browser_download_url || rel.html_url || GITHUB_RELEASES_PAGE,
        downloadFilename: preferred?.name || `MEA.Studio.${latestTag}.exe`,
        downloadLabel: preferred
          ? `${preferred.name}`
          : `${latestTag} Download`,
        hasDirectBinary: Boolean(preferred?.browser_download_url),
        notes: rel.body || '',
        checked: true,
        checking: false,
        error: null,
      });
    } catch {
      setUpdateInfo((prev) => ({
        ...prev,
        checked: true,
        checking: false,
        error: null,
      }));
    }
  }, []);

  useEffect(() => {
    void checkForUpdates();
  }, [checkForUpdates]);

  useEffect(() => {
    const bridge = window.meaWindow;
    if (!bridge?.isElectron) return;
    void bridge.isMaximized().then(setIsMaximized);
    const offMax = bridge.onMaximizedChange(setIsMaximized);
    const offProg = bridge.onUpdateProgress((data) => {
      setUpdateProgress(data);
    });
    return () => {
      offMax();
      offProg();
    };
  }, []);

  const handleStartInAppUpdate = useCallback(async () => {
    const bridge = window.meaWindow;
    if (!bridge?.isElectron || !updateInfo.hasDirectBinary) return;
    setUpdateProgress({ status: 'downloading', percent: 0, receivedBytes: 0, totalBytes: 0 });
    await bridge.downloadAndInstallUpdate(updateInfo.downloadUrl, updateInfo.downloadFilename);
  }, [updateInfo]);

  const handleCancelInAppUpdate = useCallback(() => {
    void window.meaWindow?.cancelUpdateDownload();
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.('.menu-dropdown-wrap')) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const startResize = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const initialWidth = side === 'left' ? leftPanelWidth : rightPanelWidth;
      setResizingSide(side);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        if (side === 'left') {
          setLeftPanelWidth(Math.max(150, Math.min(460, initialWidth + dx)));
        } else {
          setRightPanelWidth(Math.max(200, Math.min(480, initialWidth - dx)));
        }
      };

      const onUp = () => {
        setResizingSide(null);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [leftPanelWidth, rightPanelWidth]
  );

  const selectClipByIndex = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= availableClips.length) return;
      setIsPlaying(false);
      const nextClip = availableClips[idx];
      setActiveClipIndex(idx);
      setClip(nextClip);
      setCurrentFrame(0);
      if (rig) {
        applyPoseAtFrame(rig, nextClip, 0);
        setPoseVersion((v) => v + 1);
      }
      flashStatus(`${nextClip.name}`);
    },
    [availableClips, rig, flashStatus]
  );

  // Sync edits made to `clip` back into `availableClips[activeClipIndex]`
  const updateActiveClip = useCallback(
    (updater: React.SetStateAction<AnimationClipData>) => {
      setClip((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        setAvailableClips((list) => {
          if (activeClipIndex < 0 || activeClipIndex >= list.length) return list;
          const copy = [...list];
          copy[activeClipIndex] = next;
          return copy;
        });
        return next;
      });
    },
    [activeClipIndex]
  );

  const pushUndo = useCallback(
    (label = 'Edit') => {
      if (!rig) return;
      const snapshot = {
        label,
        clip: JSON.parse(JSON.stringify(clip)) as AnimationClipData,
        frame: currentFrame,
        pose: captureCurrentPose(rig),
      };
      undoStackRef.current.push(snapshot);
      redoStackRef.current = [];
      if (undoStackRef.current.length > 40) {
        undoStackRef.current.shift();
      }
    },
    [rig, clip, currentFrame]
  );

  const performUndo = useCallback(() => {
    const entry = undoStackRef.current.pop();
    if (!entry) {
      return { undone: false, remaining: 0 };
    }
    if (rig) {
      redoStackRef.current.push({
        label: entry.label,
        clip: JSON.parse(JSON.stringify(clip)) as AnimationClipData,
        frame: currentFrame,
        pose: captureCurrentPose(rig),
      });
    }
    setIsPlaying(false);
    updateActiveClip(entry.clip);
    setCurrentFrame(entry.frame);
    if (rig) {
      rig.joints.forEach((joint, id) => {
        const tr = entry.pose[id];
        if (tr) {
          joint.object.position.set(tr.position[0], tr.position[1], tr.position[2]);
          joint.object.quaternion.set(
            tr.quaternion[0],
            tr.quaternion[1],
            tr.quaternion[2],
            tr.quaternion[3]
          );
        }
      });
      rig.rootObject.updateMatrixWorld(true);
      setPoseVersion((v) => v + 1);
    }
    return {
      undone: true,
      label: entry.label,
      remaining: undoStackRef.current.length,
    };
  }, [rig, clip, currentFrame, updateActiveClip]);

  const performRedo = useCallback(() => {
    const entry = redoStackRef.current.pop();
    if (!entry) return false;
    if (rig) {
      undoStackRef.current.push({
        label: entry.label,
        clip: JSON.parse(JSON.stringify(clip)) as AnimationClipData,
        frame: currentFrame,
        pose: captureCurrentPose(rig),
      });
    }
    setIsPlaying(false);
    updateActiveClip(entry.clip);
    setCurrentFrame(entry.frame);
    if (rig) {
      rig.joints.forEach((joint, id) => {
        const tr = entry.pose[id];
        if (tr) {
          joint.object.position.set(tr.position[0], tr.position[1], tr.position[2]);
          joint.object.quaternion.set(
            tr.quaternion[0],
            tr.quaternion[1],
            tr.quaternion[2],
            tr.quaternion[3]
          );
        }
      });
      rig.rootObject.updateMatrixWorld(true);
      setPoseVersion((v) => v + 1);
    }
    return true;
  }, [rig, clip, currentFrame, updateActiveClip]);

  const addAndActivateClip = useCallback(
    (newClip: AnimationClipData) => {
      setIsPlaying(false);
      setAvailableClips((prev) => {
        const nextList = [...prev, newClip];
        setActiveClipIndex(nextList.length - 1);
        return nextList;
      });
      setClip(newClip);
      setCurrentFrame(0);
      if (rig) {
        applyPoseAtFrame(rig, newClip, 0);
        setPoseVersion((v) => v + 1);
      }
    },
    [rig]
  );

  const seekToFrame = useCallback(
    (frame: number) => {
      const clamped = Math.max(0, Math.min(clip.totalFrames, frame));
      setCurrentFrame(clamped);
      if (rig) {
        applyPoseAtFrame(rig, clip, clamped);
        setPoseVersion((v) => v + 1);
      }
    },
    [rig, clip]
  );

  useEffect(() => {
    if (!isPlaying || !rig) return;
    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      setCurrentFrame((prev) => {
        let next = prev + dt * clip.fps;
        if (next > clip.totalFrames) {
          if (loop) {
            next = next % Math.max(1, clip.totalFrames);
          } else {
            next = clip.totalFrames;
            setIsPlaying(false);
          }
        }
        applyPoseAtFrame(rig, clip, next);
        setPoseVersion((v) => v + 1);
        return next;
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, rig, clip, loop]);

  const handleSetKeyframe = useCallback(() => {
    if (!rig) return;
    const pose = captureCurrentPose(rig);
    const frame = Math.round(currentFrame);
    updateActiveClip((prev) => upsertKeyframe(prev, frame, pose));
    flashStatus(tRef.current.msgKeySaved(frame));
  }, [rig, currentFrame, updateActiveClip, flashStatus]);

  const handleDeleteKeyframe = useCallback(() => {
    pushUndo('Delete Keyframe');
    const frame = Math.round(currentFrame);
    updateActiveClip((prev) => deleteKeyframeAt(prev, frame));
    flashStatus(tRef.current.msgKeyDeleted(frame));
  }, [currentFrame, pushUndo, updateActiveClip, flashStatus]);

  const handleDeleteClipFrame = useCallback(() => {
    if (clip.totalFrames <= 1) return;
    setIsPlaying(false);
    pushUndo('Delete Clip Frame');
    const frame = Math.round(currentFrame);
    const nextClip = deleteClipFrameAt(clip, frame);
    const nextFrame = Math.min(frame, nextClip.totalFrames);
    updateActiveClip(nextClip);
    setCurrentFrame(nextFrame);
    if (rig) {
      applyPoseAtFrame(rig, nextClip, nextFrame);
      setPoseVersion((v) => v + 1);
    }
    flashStatus(
      lang === 'ko'
        ? `${frame}번 클립 프레임 삭제 (총 ${nextClip.totalFrames}f)`
        : `Deleted clip frame ${frame} (total ${nextClip.totalFrames}f)`
    );
  }, [clip, currentFrame, rig, lang, pushUndo, updateActiveClip, flashStatus]);

  const handleInsertClipFrame = useCallback(() => {
    setIsPlaying(false);
    pushUndo('Insert Clip Frame');
    const frame = Math.round(currentFrame);
    const nextClip = insertClipFrameAt(clip, frame);
    updateActiveClip(nextClip);
    if (rig) {
      applyPoseAtFrame(rig, nextClip, frame);
      setPoseVersion((v) => v + 1);
    }
    flashStatus(
      lang === 'ko'
        ? `${frame}번 위치에 클립 프레임 삽입 (총 ${nextClip.totalFrames}f)`
        : `Inserted clip frame at ${frame} (total ${nextClip.totalFrames}f)`
    );
  }, [clip, currentFrame, rig, lang, pushUndo, updateActiveClip, flashStatus]);

  const handleCopyPose = useCallback(() => {
    if (!rig) return;
    setCopiedPose(captureCurrentPose(rig));
    flashStatus(
      lang === 'ko'
        ? `${Math.round(currentFrame)}번 프레임 포즈 복사됨`
        : `Copied pose at frame ${Math.round(currentFrame)}`
    );
  }, [rig, currentFrame, lang, flashStatus]);

  const handlePastePose = useCallback(() => {
    if (!rig || !copiedPose) return;
    setIsPlaying(false);
    pushUndo('Paste Pose');
    rig.joints.forEach((joint, id) => {
      const tr = copiedPose[id];
      if (tr) {
        joint.object.position.set(tr.position[0], tr.position[1], tr.position[2]);
        joint.object.quaternion.set(
          tr.quaternion[0],
          tr.quaternion[1],
          tr.quaternion[2],
          tr.quaternion[3]
        );
      }
    });
    rig.rootObject.updateMatrixWorld(true);
    setPoseVersion((v) => v + 1);
    const frame = Math.round(currentFrame);
    updateActiveClip((prev) => upsertKeyframe(prev, frame, captureCurrentPose(rig)));
    flashStatus(
      lang === 'ko'
        ? `${frame}번 프레임에 포즈 붙여넣기 완료`
        : `Pasted pose at frame ${frame}`
    );
  }, [rig, copiedPose, currentFrame, lang, pushUndo, updateActiveClip, flashStatus]);

  const handleMirrorClip = useCallback(() => {
    if (!rig) return;
    setIsPlaying(false);
    pushUndo('Mirror Animation');
    const { mirroredClip, swappedPairs } = mirrorAnimationClip(rig, clip);
    updateActiveClip(mirroredClip);
    applyPoseAtFrame(rig, mirroredClip, currentFrame);
    setPoseVersion((v) => v + 1);
    flashStatus(
      lang === 'ko'
        ? `좌우 반전 완료 (${swappedPairs}쌍 본 스왑)`
        : `Mirrored animation (${swappedPairs} L/R pairs swapped)`
    );
  }, [rig, clip, currentFrame, lang, pushUndo, updateActiveClip, flashStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (performRedo()) flashStatus(lang === 'ko' ? '다시 실행 (Redo)' : 'Redo');
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        if (performRedo()) flashStatus(lang === 'ko' ? '다시 실행 (Redo)' : 'Redo');
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        const res = performUndo();
        if (res.undone) {
          flashStatus(lang === 'ko' ? `실행 취소 (${res.label})` : `Undo (${res.label})`);
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        handleCopyPose();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        handlePastePose();
      } else if (e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        handleDeleteClipFrame();
      } else if (e.shiftKey && e.key === 'Insert') {
        e.preventDefault();
        handleInsertClipFrame();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        handleDeleteKeyframe();
      } else if (e.shiftKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        handleMirrorClip();
      } else if (e.key === 'g' || e.key === 'G') {
        setPhysicsSettings((p) => ({ ...p, showGhost: !p.showGhost }));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        seekToFrame(Math.max(0, Math.round(currentFrame) - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        seekToFrame(Math.min(clip.totalFrames, Math.round(currentFrame) + 1));
      } else if (e.key === '1') {
        viewportRef.current?.setCamera({ preset: 'front' });
      } else if (e.key === '2') {
        viewportRef.current?.setCamera({ preset: 'right' });
      } else if (e.key === '3') {
        viewportRef.current?.setCamera({ preset: 'back' });
      } else if (e.key === '4') {
        viewportRef.current?.setCamera({ preset: 'top' });
      } else if (e.key === '0') {
        viewportRef.current?.setCamera({ preset: 'perspective' });
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'w' || e.key === 'W') {
        setTransformMode('translate');
      } else if (e.key === 'e' || e.key === 'E') {
        setTransformMode('rotate');
      } else if (e.key === 'k' || e.key === 'K') {
        handleSetKeyframe();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleSetKeyframe,
    handleDeleteKeyframe,
    handleDeleteClipFrame,
    handleInsertClipFrame,
    handleCopyPose,
    handlePastePose,
    handleMirrorClip,
    performUndo,
    performRedo,
    seekToFrame,
    currentFrame,
    clip.totalFrames,
    flashStatus,
    lang,
  ]);

  const handleTransformChange = useCallback(() => {
    setPoseVersion((v) => v + 1);
  }, []);

  const handleTransformEnd = useCallback(() => {
    if (!rig) return;
    setPoseVersion((v) => v + 1);
    if (autoKey) {
      const pose = captureCurrentPose(rig);
      const frame = Math.round(currentFrame);
      updateActiveClip((prev) => upsertKeyframe(prev, frame, pose));
    }
  }, [rig, autoKey, currentFrame, updateActiveClip]);

  const handleResetJoint = useCallback(
    (jointId: string) => {
      if (!rig) return;
      const joint = rig.joints.get(jointId);
      if (!joint) return;
      joint.object.position.set(
        joint.defaultPosition[0],
        joint.defaultPosition[1],
        joint.defaultPosition[2]
      );
      joint.object.quaternion.set(
        joint.defaultQuaternion[0],
        joint.defaultQuaternion[1],
        joint.defaultQuaternion[2],
        joint.defaultQuaternion[3]
      );
      rig.rootObject.updateMatrixWorld(true);
      setPoseVersion((v) => v + 1);
      if (autoKey) {
        const pose = captureCurrentPose(rig);
        updateActiveClip((prev) => upsertKeyframe(prev, Math.round(currentFrame), pose));
      }
    },
    [rig, autoKey, currentFrame, updateActiveClip]
  );

  const handleUpdateJointMass = useCallback(
    (jointId: string, mass: number) => {
      if (!rig) return;
      const joint = rig.joints.get(jointId);
      if (!joint) return;
      joint.mass = mass;
      setPoseVersion((v) => v + 1);
    },
    [rig]
  );

  const handleApplyPreset = (preset: 'tpose' | 'idle' | 'crouch' | 'airborne' | 'landing') => {
    if (!rig) return;
    setIsPlaying(false);
    applyBuiltinPresetPose(rig, preset);
    setPoseVersion((v) => v + 1);
    if (autoKey) {
      const pose = captureCurrentPose(rig);
      updateActiveClip((prev) => upsertKeyframe(prev, Math.round(currentFrame), pose));
    }
    flashStatus(t.msgPresetApplied(preset));
  };

  const handleApplyBallisticPhysics = () => {
    if (!rig) return;
    setIsPlaying(false);
    const { updatedClip, appliedSpan } = applyBallisticPhysicsToClip(
      rig,
      clip,
      physicsSettings
    );
    updateActiveClip(updatedClip);
    applyPoseAtFrame(rig, updatedClip, currentFrame);
    setPoseVersion((v) => v + 1);
    if (appliedSpan) {
      flashStatus(t.msgBallisticApplied(appliedSpan[0], appliedSpan[1]));
    } else {
      flashStatus(t.msgBallisticNeedKeys);
    }
  };

  const handleLoadGlbFile = async (file: File) => {
    try {
      setIsPlaying(false);
      flashStatus(t.msgLoadingGlb(file.name));
      const loaded = await loadGlbRigFromFile(file);
      let clips: AnimationClipData[] = loaded.embeddedClips ? [...loaded.embeddedClips] : [];
      if (clips.length === 0 && isHeroVroidRig(loaded)) {
        try {
          const rawMotions = await fetchHeroMotions(HERO_MOTIONS_URL);
          clips = buildHeroMotionClips(loaded, rawMotions);
        } catch {
          // optional
        }
      }
      activateRigAndClips(loaded, clips, 'custom');
      flashStatus(t.msgLoadedGlb(loaded.name, loaded.joints.size));
    } catch (err) {
      console.error(err);
      flashStatus(t.msgFailedGlb((err as Error).message));
    }
  };

  const handleExportAnimatedGlb = useCallback(
    async (scope: 'all' | 'current' = 'all', customFilename?: string) => {
      if (!rig) throw new Error('No rig loaded');
      setIsPlaying(false);
      setIsExportingGlb(true);
      flashStatus(tRef.current.msgExportingGlb);

      try {
        const clipsToExport =
          scope === 'current' || availableClips.length === 0 ? [clip] : availableClips;
        const { buffer, clipNames } = await exportAnimatedGlbBuffer(
          rig,
          clipsToExport,
          clip,
          currentFrame
        );
        const base = rig.name.replace(/\s+/g, '_').toLowerCase();
        const filename = customFilename
          ? customFilename.endsWith('.glb')
            ? customFilename
            : `${customFilename}.glb`
          : `${base}_animated.glb`;

        triggerGlbDownload(buffer, filename);
        const sizeMb = (buffer.byteLength / (1024 * 1024)).toFixed(2);
        flashStatus(tRef.current.msgExportedGlb(filename, clipNames.length, sizeMb));
        return {
          filename,
          clipCount: clipNames.length,
          clipNames,
          byteLength: buffer.byteLength,
        };
      } catch (err) {
        console.error('GLB export failed:', err);
        flashStatus(tRef.current.msgExportGlbFailed((err as Error).message));
        throw err;
      } finally {
        setIsExportingGlb(false);
      }
    },
    [rig, availableClips, clip, currentFrame, flashStatus]
  );

  // Keep latest studio context in a ref for the live MCP SSE bridge
  const mcpContextRef = useRef<McpStudioContext | null>(null);
  mcpContextRef.current = {
    rig,
    clip,
    availableClips,
    activeClipIndex,
    currentFrame,
    selectedJointId,
    transformMode,
    transformSpace,
    isPlaying,
    loop,
    autoKey,
    physicsSettings,
    physicsMetrics,
    lang,
    viewportHandle: viewportRef.current,
    setClip: updateActiveClip,
    setCurrentFrame,
    setSelectedJointId,
    setTransformMode,
    setTransformSpace,
    setIsPlaying,
    setLoop,
    setAutoKey,
    setPhysicsSettings,
    setLang,
    bumpPoseVersion: () => setPoseVersion((v) => v + 1),
    loadSampleModel,
    selectClipByIndex,
    addAndActivateClip,
    exportAnimatedGlb: handleExportAnimatedGlb,
    pushUndo,
    performUndo,
    flashStatus,
  };

  // Connect to Vite local MCP bridge over SSE
  useEffect(() => {
    const es = new EventSource('/api/mcp/events');

    es.addEventListener('connected', () => setMcpConnected(true));
    es.onopen = () => setMcpConnected(true);
    es.onerror = () => setMcpConnected(false);

    es.addEventListener('command', async (ev: MessageEvent) => {
      let id = '';
      try {
        const msg = JSON.parse(ev.data) as {
          id: string;
          tool: string;
          args?: Record<string, unknown>;
        };
        id = msg.id;
        const ctx = mcpContextRef.current;
        if (!ctx) throw new Error('Studio context not ready');
        const result = await executeMcpTool(msg.tool, msg.args ?? {}, ctx);
        await fetch('/api/mcp/result', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, ok: true, result }),
        });
      } catch (err) {
        if (id) {
          await fetch('/api/mcp/result', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, ok: false, error: (err as Error).message }),
          });
        }
      }
    });

    return () => {
      es.close();
      setMcpConnected(false);
    };
  }, []);

  const handleExportJson = () => {
    const payload = {
      rigName: rig?.name ?? 'Unknown',
      clip,
      physics: { gravity: physicsSettings.gravity },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(rig?.name ?? 'mea_animation').replace(/\s+/g, '_').toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus(t.msgExportedJson);
  };

  return (
    <div className="studio-shell">
      {/* Top Single-Row Menu & Toolbar */}
      <header className={`top-toolbar ${isElectronMac ? 'electron-mac' : ''}`}>
        <div className="toolbar-brand">
          <Activity size={17} className="brand-icon" />
          <span className="brand-name">MEA Studio</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleLoadGlbFile(file);
            e.target.value = '';
          }}
        />

        {/* Classic Desktop Dropdown Menus: File / View / Tools */}
        <nav className="menubar-group" aria-label="Main Menu">
          {/* File Menu */}
          <div className="menu-dropdown-wrap">
            <button
              type="button"
              className={`menu-trigger ${openMenu === 'file' ? 'open' : ''}`}
              data-help={lang === 'ko' ? 'GLB 파일 불러오기, 애니메이션 내장 GLB 베이킹 내보내기, JSON 저장 메뉴입니다.' : 'Import GLB, bake & export animated GLB, or save JSON.'}
              onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
            >
              <span>{lang === 'ko' ? '파일' : 'File'}</span>
              <ChevronDown size={12} />
            </button>
            {openMenu === 'file' && (
              <div className="menu-popover">
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.importGlb}
                  onClick={() => {
                    setOpenMenu(null);
                    fileInputRef.current?.click();
                  }}
                >
                  <Upload size={13} />
                  <span>{t.importGlb}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  disabled={!rig || isExportingGlb}
                  data-help={t.help.exportGlb}
                  onClick={() => {
                    setOpenMenu(null);
                    void handleExportAnimatedGlb('all');
                  }}
                >
                  <FileBox size={13} />
                  <span>{isExportingGlb ? t.exportingGlb : t.exportGlb}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.exportJson}
                  onClick={() => {
                    setOpenMenu(null);
                    handleExportJson();
                  }}
                >
                  <Download size={13} />
                  <span>{t.exportJson}</span>
                </button>
              </div>
            )}
          </div>

          {/* View / Physics Overlay Menu */}
          <div className="menu-dropdown-wrap">
            <button
              type="button"
              className={`menu-trigger ${openMenu === 'view' ? 'open' : ''}`}
              data-help={lang === 'ko' ? '무게중심(CoM), 균형 다각형, 중력 포물선 가이드 표시를 켜거나 끕니다.' : 'Toggle CoM, balance polygon, and ballistic arc overlays.'}
              onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
            >
              <span>{lang === 'ko' ? '보기' : 'View'}</span>
              <ChevronDown size={12} />
            </button>
            {openMenu === 'view' && (
              <div className="menu-popover">
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.com}
                  onClick={() =>
                    setPhysicsSettings((p) => ({ ...p, showCoM: !p.showCoM }))
                  }
                >
                  <span className="menu-check">{physicsSettings.showCoM && <Check size={12} />}</span>
                  <span>{t.com}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.balance}
                  onClick={() =>
                    setPhysicsSettings((p) => ({
                      ...p,
                      showSupportPolygon: !p.showSupportPolygon,
                      showGroundProjection: !p.showGroundProjection,
                    }))
                  }
                >
                  <span className="menu-check">
                    {physicsSettings.showSupportPolygon && <Check size={12} />}
                  </span>
                  <span>{t.balance}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.arcGuide}
                  onClick={() =>
                    setPhysicsSettings((p) => ({
                      ...p,
                      showTrajectory: !p.showTrajectory,
                      showBallisticGuide: !p.showBallisticGuide,
                    }))
                  }
                >
                  <span className="menu-check">
                    {physicsSettings.showTrajectory && <Check size={12} />}
                  </span>
                  <span>{t.arcGuide}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={
                    lang === 'ko'
                      ? '이전 키프레임(빨강)과 다음 키프레임(파랑)의 잔상 스켈레톤을 겹쳐 보여줍니다. (단축키: G)'
                      : 'Show previous (red) and next (cyan) keyframe ghost skeletons. (Shortcut: G)'
                  }
                  onClick={() =>
                    setPhysicsSettings((p) => ({ ...p, showGhost: !p.showGhost }))
                  }
                >
                  <span className="menu-check">
                    {physicsSettings.showGhost && <Check size={12} />}
                  </span>
                  <span>{lang === 'ko' ? '고스트 (어니언 스킨) [G]' : 'Ghost / Onion Skin [G]'}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={
                    lang === 'ko'
                      ? '무게중심(CoM)에서 현재 이동 속도 및 운동량 방향 화살표를 표시합니다.'
                      : 'Show real-time Center of Mass velocity/momentum vector arrow.'
                  }
                  onClick={() =>
                    setPhysicsSettings((p) => ({
                      ...p,
                      showVelocityVector: !p.showVelocityVector,
                    }))
                  }
                >
                  <span className="menu-check">
                    {physicsSettings.showVelocityVector && <Check size={12} />}
                  </span>
                  <span>{lang === 'ko' ? 'CoM 속도 벡터 화살표' : 'CoM Velocity Vector'}</span>
                </button>
                {rig?.source === 'builtin' && (
                  <>
                    <div className="menu-sep" />
                    {(
                      [
                        ['tpose', t.presetTPose],
                        ['idle', t.presetIdle],
                        ['crouch', t.presetCrouch],
                        ['airborne', t.presetAirborne],
                      ] as const
                    ).map(([preset, label]) => (
                      <button
                        key={preset}
                        type="button"
                        className="menu-item"
                        onClick={() => {
                          setOpenMenu(null);
                          handleApplyPreset(preset);
                        }}
                      >
                        <span className="menu-check" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Tools Menu (MCP, Update, Language) */}
          <div className="menu-dropdown-wrap">
            <button
              type="button"
              className={`menu-trigger ${openMenu === 'tools' ? 'open' : ''}`}
              data-help={lang === 'ko' ? '로컬 MCP AI 연동, 업데이트 확인, 언어(한국어/EN) 설정 메뉴입니다.' : 'Local MCP AI bridge, software updates, and language settings.'}
              onClick={() => setOpenMenu((m) => (m === 'tools' ? null : 'tools'))}
            >
              <span>{lang === 'ko' ? '도구' : 'Tools'}</span>
              <span className={`mcp-mini-dot ${mcpConnected ? 'online' : 'offline'}`} />
              <ChevronDown size={12} />
            </button>
            {openMenu === 'tools' && (
              <div className="menu-popover">
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.mcp}
                  onClick={() => {
                    setOpenMenu(null);
                    setMcpModalOpen(true);
                  }}
                >
                  <Cpu size={13} />
                  <span>{lang === 'ko' ? '로컬 MCP 설정' : 'Local MCP Setup'}</span>
                  <span className={`mcp-mini-dot ${mcpConnected ? 'online' : 'offline'}`} style={{ marginLeft: 'auto' }} />
                </button>
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.update}
                  onClick={() => {
                    setOpenMenu(null);
                    setUpdateModalOpen(true);
                  }}
                >
                  <ArrowUpCircle size={13} />
                  <span>
                    {updateInfo.hasUpdate
                      ? `${t.updateBtn} (${updateInfo.latestVersion})`
                      : t.updateBtn}
                  </span>
                </button>
                <div className="menu-sep" />
                <button
                  type="button"
                  className="menu-item"
                  data-help={t.help.language}
                  onClick={() => {
                    setLang((prev) => (prev === 'ko' ? 'en' : 'ko'));
                    setOpenMenu(null);
                  }}
                >
                  <Languages size={13} />
                  <span>{lang === 'ko' ? '언어 전환: English' : 'Switch Language: 한국어'}</span>
                </button>
              </div>
            )}
          </div>
        </nav>

        <div className="toolbar-divider" />

        {/* Quick Transform Tools (Collapse to icon-only on narrow screens) */}
        <div className="toolbar-group toolbar-compact-group">
          <button
            type="button"
            className={`tool-btn ${transformMode === 'rotate' ? 'active' : ''}`}
            data-help={t.help.rotate}
            title={t.rotate}
            onClick={() => setTransformMode('rotate')}
          >
            <Rotate3D size={14} />
            <span className="tool-label">{t.rotate}</span>
          </button>
          <button
            type="button"
            className={`tool-btn ${transformMode === 'translate' ? 'active' : ''}`}
            data-help={t.help.move}
            title={t.move}
            onClick={() => setTransformMode('translate')}
          >
            <Move size={14} />
            <span className="tool-label">{t.move}</span>
          </button>
          <button
            type="button"
            className="tool-btn"
            data-help={t.help.space}
            title={transformSpace === 'local' ? t.local : t.world}
            onClick={() =>
              setTransformSpace((s) => (s === 'local' ? 'world' : 'local'))
            }
          >
            <Globe size={14} />
            <span className="tool-label">{transformSpace === 'local' ? t.local : t.world}</span>
          </button>
        </div>

        {/* Sample Model Selector */}
        <select
          className="mini-select sample-select"
          data-help={t.help.modelSwitch}
          value={selectedSampleId}
          aria-label={t.sampleModel}
          onChange={(e) => {
            const val = e.target.value as SampleModelEntry['id'];
            if (SAMPLE_MODELS.some((m) => m.id === val)) {
              void loadSampleModel(val);
            }
          }}
        >
          {SAMPLE_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {lang === 'ko' ? m.labelKo : m.labelEn}
            </option>
          ))}
          {selectedSampleId === 'custom' && (
            <option value="custom">{rig?.name ?? 'Custom GLB'}</option>
          )}
        </select>

        <div className="toolbar-spacer" />

        {/* Right Utility Controls: Update Alert (if available), Single Global ? Help Button, Window Controls */}
        <div className="toolbar-group toolbar-right-group">
          {updateInfo.hasUpdate && (
            <button
              type="button"
              className="tool-btn active-green"
              data-help={t.help.update}
              onClick={() => setUpdateModalOpen(true)}
            >
              <ArrowUpCircle size={14} />
              <span className="tool-label">{updateInfo.latestVersion}</span>
            </button>
          )}

          <button
            type="button"
            className={`tool-btn help-mode-btn ${helpMode ? 'active' : ''}`}
            title={
              lang === 'ko'
                ? '도움말 모드 켜기/끄기 (켠 뒤 궁금한 곳에 마우스를 올리세요)'
                : 'Toggle Help Mode (hover over any control for explanations)'
            }
            onClick={() => setHelpMode((h) => !h)}
          >
            <HelpCircle size={15} />
          </button>

          {isElectronWin && (
            <div className="window-controls" role="group" aria-label="Window Controls">
              <button
                type="button"
                className="win-btn"
                onClick={() => void window.meaWindow?.minimize()}
                title={lang === 'ko' ? '최소화' : 'Minimize'}
              >
                <Minus size={13} />
              </button>
              <button
                type="button"
                className="win-btn"
                onClick={() => void window.meaWindow?.toggleMaximize()}
                title={
                  isMaximized
                    ? lang === 'ko'
                      ? '이전 크기로 복원'
                      : 'Restore'
                    : lang === 'ko'
                      ? '최대화'
                      : 'Maximize'
                }
              >
                {isMaximized ? <Copy size={11} /> : <Square size={11} />}
              </button>
              <button
                type="button"
                className="win-btn win-close"
                onClick={() => void window.meaWindow?.close()}
                title={lang === 'ko' ? '닫기' : 'Close'}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className="workspace-main">
        <OutlinerPanel
          rig={rig}
          selectedJointId={selectedJointId}
          onSelectJoint={setSelectedJointId}
          width={leftPanelWidth}
          t={t}
        />

        <div
          className={`panel-resizer ${resizingSide === 'left' ? 'active' : ''}`}
          role="separator"
          aria-orientation="vertical"
          title={lang === 'ko' ? '드래그하여 너비 조절 (더블클릭: 기본 크기)' : 'Drag to resize (double-click to reset)'}
          onPointerDown={(e) => startResize('left', e)}
          onDoubleClick={() => setLeftPanelWidth(235)}
        />

        <main className="viewport-stage">
          <Viewport3D
            ref={viewportRef}
            rig={rig}
            clip={clip}
            currentFrame={currentFrame}
            selectedJointId={selectedJointId}
            transformMode={transformMode}
            transformSpace={transformSpace}
            physicsSettings={physicsSettings}
            poseVersion={poseVersion}
            onSelectJoint={setSelectedJointId}
            onTransformChange={handleTransformChange}
            onTransformEnd={handleTransformEnd}
            onPhysicsUpdate={setPhysicsMetrics}
            onDropGlbFile={handleLoadGlbFile}
          />
          <div className="viewport-camera-pills" role="group" aria-label="Camera Presets">
            {(
              [
                ['front', lang === 'ko' ? '정면' : 'Front', '1'],
                ['right', lang === 'ko' ? '측면' : 'Side', '2'],
                ['back', lang === 'ko' ? '후면' : 'Back', '3'],
                ['top', lang === 'ko' ? '상단' : 'Top', '4'],
                ['perspective', '3D', '0'],
              ] as Array<[CameraPreset, string, string]>
            ).map(([preset, label, keyHint]) => (
              <button
                key={preset}
                type="button"
                className="cam-pill"
                data-help={
                  lang === 'ko'
                    ? `카메라를 ${label} 시점으로 즉시 전환합니다. (단축키: ${keyHint})`
                    : `Switch camera to ${label} view. (Shortcut: ${keyHint})`
                }
                onClick={() => viewportRef.current?.setCamera({ preset })}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="viewport-hud-hint">
            <span>{t.hudSelectOrbit}</span>
            <span>•</span>
            <span>{t.hudRotate} / {t.hudMove}</span>
            <span>•</span>
            <span>Del: {lang === 'ko' ? '키 삭제' : 'Del Key'}</span>
            <span>•</span>
            <span>Shift+Del: {lang === 'ko' ? '프레임 삭제' : 'Del Frame'}</span>
            <span>•</span>
            <span>G: {lang === 'ko' ? '고스트' : 'Ghost'}</span>
          </div>
        </main>

        <div
          className={`panel-resizer ${resizingSide === 'right' ? 'active' : ''}`}
          role="separator"
          aria-orientation="vertical"
          title={lang === 'ko' ? '드래그하여 너비 조절 (더블클릭: 기본 크기)' : 'Drag to resize (double-click to reset)'}
          onPointerDown={(e) => startResize('right', e)}
          onDoubleClick={() => setRightPanelWidth(275)}
        />

        <InspectorPanel
          rig={rig}
          selectedJointId={selectedJointId}
          poseVersion={poseVersion}
          physicsMetrics={physicsMetrics}
          physicsSettings={physicsSettings}
          onUpdateJointTransform={() => {
            setPoseVersion((v) => v + 1);
            if (autoKey && rig) {
              const pose = captureCurrentPose(rig);
              updateActiveClip((prev) => upsertKeyframe(prev, Math.round(currentFrame), pose));
            }
          }}
          onUpdateJointMass={handleUpdateJointMass}
          onResetJoint={handleResetJoint}
          onUpdatePhysicsSettings={(patch) =>
            setPhysicsSettings((prev) => ({ ...prev, ...patch }))
          }
          onApplyBallisticPhysics={handleApplyBallisticPhysics}
          statusMessage={statusMessage}
          width={rightPanelWidth}
          t={t}
        />
      </div>

      {/* Bottom Timeline Dock */}
      <TimelineDock
        clip={clip}
        availableClips={availableClips}
        activeClipIndex={activeClipIndex}
        currentFrame={currentFrame}
        isPlaying={isPlaying}
        loop={loop}
        autoKey={autoKey}
        onSelectClip={selectClipByIndex}
        onSeek={(f) => {
          setIsPlaying(false);
          seekToFrame(f);
        }}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onToggleLoop={() => setLoop((l) => !l)}
        onToggleAutoKey={() => setAutoKey((a) => !a)}
        onSetKeyframe={handleSetKeyframe}
        onDeleteKeyframe={handleDeleteKeyframe}
        onDeleteClipFrame={handleDeleteClipFrame}
        onInsertClipFrame={handleInsertClipFrame}
        onCopyPose={handleCopyPose}
        onPastePose={handlePastePose}
        hasCopiedPose={Boolean(copiedPose)}
        onMirrorClip={handleMirrorClip}
        onChangeInterpolation={(mode: InterpolationMode) =>
          updateActiveClip((prev) => ({ ...prev, interpolation: mode }))
        }
        onChangeFps={(fps: number) => updateActiveClip((prev) => ({ ...prev, fps }))}
        lang={lang}
        t={t}
      />

      <McpModal
        open={mcpModalOpen}
        connected={mcpConnected}
        version={APP_VERSION}
        lang={lang}
        onClose={() => setMcpModalOpen(false)}
      />

      <UpdateModal
        open={updateModalOpen}
        info={updateInfo}
        progress={updateProgress}
        canInAppInstall={Boolean(window.meaWindow?.isElectron)}
        lang={lang}
        onCheckNow={() => void checkForUpdates()}
        onStartInAppUpdate={() => void handleStartInAppUpdate()}
        onCancelDownload={handleCancelInAppUpdate}
        onClose={() => {
          setUpdateModalOpen(false);
          if (updateProgress.status !== 'downloading') {
            setUpdateProgress({ status: 'idle', percent: 0, receivedBytes: 0, totalBytes: 0 });
          }
        }}
      />

      <HelpModeOverlay
        active={helpMode}
        lang={lang}
        onExit={() => setHelpMode(false)}
      />
    </div>
  );
};

export default App;
