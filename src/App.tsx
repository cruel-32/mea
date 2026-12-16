import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpCircle,
  Copy,
  Cpu,
  Download,
  FileBox,
  Globe,
  Languages,
  Minus,
  Move,
  Orbit,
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
  deleteKeyframeAt,
  upsertKeyframe,
} from './engine/animationEngine';
import { applyBallisticPhysicsToClip } from './engine/physicsEngine';
import { Viewport3D } from './components/Viewport3D';
import { OutlinerPanel } from './components/OutlinerPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineDock } from './components/TimelineDock';
import { HelpTip } from './components/HelpTip';
import { McpModal } from './components/McpModal';
import { ReleaseUpdateInfo, UpdateModal } from './components/UpdateModal';
import { executeMcpTool, McpStudioContext } from './engine/mcpBridgeClient';
import { Language, TRANSLATIONS } from './i18n';

const APP_VERSION = '0.1.1';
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
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(235);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(275);
  const [resizingSide, setResizingSide] = useState<'left' | 'right' | null>(null);
  const isElectronWin = Boolean(window.meaWindow?.isElectron && window.meaWindow.platform !== 'darwin');
  const isElectronMac = Boolean(window.meaWindow?.isElectron && window.meaWindow.platform === 'darwin');
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo>({
    currentVersion: APP_VERSION,
    latestVersion: null,
    hasUpdate: false,
    publishedAt: null,
    releaseUrl: GITHUB_RELEASES_PAGE,
    downloadUrl: GITHUB_RELEASES_PAGE,
    downloadLabel: 'Download Update',
    notes: '',
    checked: false,
    checking: false,
    error: null,
  });
  const [isExportingGlb, setIsExportingGlb] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
        downloadLabel: preferred
          ? `${preferred.name}`
          : `${latestTag} Download`,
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
    return bridge.onMaximizedChange(setIsMaximized);
  }, []);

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
    const frame = Math.round(currentFrame);
    updateActiveClip((prev) => deleteKeyframeAt(prev, frame));
    flashStatus(tRef.current.msgKeyDeleted(frame));
  }, [currentFrame, updateActiveClip, flashStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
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
  }, [handleSetKeyframe]);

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
    exportAnimatedGlb: handleExportAnimatedGlb,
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
      {/* Top Toolbar */}
      <header className={`top-toolbar ${isElectronMac ? 'electron-mac' : ''}`}>
        <div className="toolbar-brand">
          <Activity size={17} className="brand-icon" />
          <span className="brand-name">MEA Studio</span>
          <span className="brand-tag">{t.brandTag}</span>
        </div>

        <div className="toolbar-divider" />

        {/* Transform Mode & Space */}
        <div className="toolbar-group">
          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${transformMode === 'rotate' ? 'active' : ''}`}
              onClick={() => setTransformMode('rotate')}
            >
              <Rotate3D size={14} />
              <span>{t.rotate}</span>
            </button>
            <HelpTip text={t.help.rotate} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${transformMode === 'translate' ? 'active' : ''}`}
              onClick={() => setTransformMode('translate')}
            >
              <Move size={14} />
              <span>{t.move}</span>
            </button>
            <HelpTip text={t.help.move} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                setTransformSpace((s) => (s === 'local' ? 'world' : 'local'))
              }
            >
              <Globe size={14} />
              <span>{transformSpace === 'local' ? t.local : t.world}</span>
            </button>
            <HelpTip text={t.help.space} />
          </span>
        </div>

        <div className="toolbar-divider" />

        {/* Physics Overlays */}
        <div className="toolbar-group">
          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${physicsSettings.showCoM ? 'active-amber' : ''}`}
              onClick={() =>
                setPhysicsSettings((p) => ({ ...p, showCoM: !p.showCoM }))
              }
            >
              <Orbit size={14} />
              <span>{t.com}</span>
            </button>
            <HelpTip text={t.help.com} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${physicsSettings.showSupportPolygon ? 'active-green' : ''}`}
              onClick={() =>
                setPhysicsSettings((p) => ({
                  ...p,
                  showSupportPolygon: !p.showSupportPolygon,
                  showGroundProjection: !p.showGroundProjection,
                }))
              }
            >
              <span>{t.balance}</span>
            </button>
            <HelpTip text={t.help.balance} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${physicsSettings.showTrajectory ? 'active' : ''}`}
              onClick={() =>
                setPhysicsSettings((p) => ({
                  ...p,
                  showTrajectory: !p.showTrajectory,
                  showBallisticGuide: !p.showBallisticGuide,
                }))
              }
            >
              <span>{t.arcGuide}</span>
            </button>
            <HelpTip text={t.help.arcGuide} />
          </span>
        </div>

        {/* Pose Presets (for built-in humanoid) */}
        {rig?.source === 'builtin' && (
          <>
            <div className="toolbar-divider" />
            <div className="toolbar-group">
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
                  className="tool-btn subtle"
                  onClick={() => handleApplyPreset(preset)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="toolbar-spacer" />

        {/* Sample Model Selector / Import / Export / MCP / Language */}
        <div className="toolbar-group">
          <span className="tool-with-help">
            <select
              className="mini-select sample-select"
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
            <HelpTip text={t.help.modelSwitch} />
          </span>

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

          <span className="tool-with-help">
            <button
              type="button"
              className="tool-btn primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              <span>{t.importGlb}</span>
            </button>
            <HelpTip text={t.help.importGlb} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className="tool-btn active-amber"
              disabled={!rig || isExportingGlb}
              onClick={() => void handleExportAnimatedGlb('all')}
            >
              <FileBox size={14} />
              <span>{isExportingGlb ? t.exportingGlb : t.exportGlb}</span>
            </button>
            <HelpTip text={t.help.exportGlb} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className="tool-btn"
              onClick={handleExportJson}
            >
              <Download size={14} />
              <span>{t.exportJson}</span>
            </button>
            <HelpTip text={t.help.exportJson} />
          </span>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group toolbar-group-system">
          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${mcpConnected ? 'active-green' : ''}`}
              onClick={() => setMcpModalOpen(true)}
            >
              <Cpu size={14} />
              <span>{t.mcpBtn}</span>
              <span className={`mcp-mini-dot ${mcpConnected ? 'online' : 'offline'}`} />
            </button>
            <HelpTip text={t.help.mcp} />
          </span>

          <span className="tool-with-help">
            <button
              type="button"
              className={`tool-btn ${updateInfo.hasUpdate ? 'active-green' : 'subtle'}`}
              onClick={() => setUpdateModalOpen(true)}
            >
              <ArrowUpCircle size={14} />
              <span>
                {updateInfo.hasUpdate
                  ? `${t.updateBtn} ${updateInfo.latestVersion}`
                  : t.updateBtn}
              </span>
            </button>
            <HelpTip text={t.help.update} />
          </span>

          <div className="toolbar-divider" />

          <span className="tool-with-help">
            <div className="lang-switcher" role="group" aria-label="Language">
              <Languages size={13} className="lang-icon" />
              <button
                type="button"
                className={`lang-btn ${lang === 'ko' ? 'active' : ''}`}
                onClick={() => setLang('ko')}
              >
                한국어
              </button>
              <button
                type="button"
                className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
                onClick={() => setLang('en')}
              >
                EN
              </button>
            </div>
            <HelpTip text={t.help.language} />
          </span>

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
          <div className="viewport-hud-hint">
            <span>{t.hudSelectOrbit}</span>
            <span>•</span>
            <span>{t.hudPan}</span>
            <span>•</span>
            <span>{t.hudRotate}</span>
            <span>•</span>
            <span>{t.hudMove}</span>
            <span>•</span>
            <span>{t.hudKey}</span>
            <span>•</span>
            <span>{t.hudDropGlb}</span>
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
        onChangeInterpolation={(mode: InterpolationMode) =>
          updateActiveClip((prev) => ({ ...prev, interpolation: mode }))
        }
        onChangeFps={(fps: number) => updateActiveClip((prev) => ({ ...prev, fps }))}
        t={t}
      />

      <McpModal
        open={mcpModalOpen}
        connected={mcpConnected}
        lang={lang}
        onClose={() => setMcpModalOpen(false)}
      />

      <UpdateModal
        open={updateModalOpen}
        info={updateInfo}
        lang={lang}
        onCheckNow={() => void checkForUpdates()}
        onClose={() => setUpdateModalOpen(false)}
      />
    </div>
  );
};

export default App;
