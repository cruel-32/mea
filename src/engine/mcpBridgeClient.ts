import * as THREE from 'three';
import {
  AnimationClipData,
  InterpolationMode,
  JointMeta,
  LoadedRig,
  PhysicsMetrics,
  PhysicsSettings,
  TransformMode,
  TransformSpace,
} from '../types/animation';
import { Language } from '../i18n';
import {
  applyBuiltinPresetPose,
  applyPoseAtFrame,
  captureCurrentPose,
  deleteKeyframeAt,
  resetRigToDefaultPose,
  upsertKeyframe,
} from './animationEngine';
import { applyBallisticPhysicsToClip, computePhysicsMetrics } from './physicsEngine';

export interface McpStudioContext {
  rig: LoadedRig | null;
  clip: AnimationClipData;
  availableClips: AnimationClipData[];
  activeClipIndex: number;
  currentFrame: number;
  selectedJointId: string | null;
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  isPlaying: boolean;
  loop: boolean;
  autoKey: boolean;
  physicsSettings: PhysicsSettings;
  physicsMetrics: PhysicsMetrics | null;
  lang: Language;

  setClip: React.Dispatch<React.SetStateAction<AnimationClipData>>;
  setCurrentFrame: (frame: number) => void;
  setSelectedJointId: (id: string | null) => void;
  setTransformMode: (mode: TransformMode) => void;
  setTransformSpace: (space: TransformSpace) => void;
  setIsPlaying: (playing: boolean) => void;
  setLoop: (loop: boolean) => void;
  setAutoKey: (autoKey: boolean) => void;
  setPhysicsSettings: React.Dispatch<React.SetStateAction<PhysicsSettings>>;
  setLang: (lang: Language) => void;
  bumpPoseVersion: () => void;
  loadSampleModel: (sampleId: 'office' | 'dolphin' | 'leggings' | 'goblin' | 'mannequin') => Promise<void>;
  selectClipByIndex: (index: number) => void;
  exportAnimatedGlb: (scope: 'all' | 'current', filename?: string) => Promise<{ filename: string; clipCount: number; clipNames: string[]; byteLength: number }>;
  flashStatus: (msg: string) => void;
}

function findJoint(rig: LoadedRig, query: string): JointMeta | null {
  if (rig.joints.has(query)) return rig.joints.get(query)!;
  const lower = query.toLowerCase().trim();
  // Exact name match first
  for (const joint of rig.joints.values()) {
    if (joint.name.toLowerCase() === lower) return joint;
  }
  // Substring match fallback
  for (const joint of rig.joints.values()) {
    if (joint.name.toLowerCase().includes(lower) || joint.id.toLowerCase().includes(lower)) {
      return joint;
    }
  }
  return null;
}

function applySingleJointUpdate(
  joint: JointMeta,
  args: {
    rotationDeg?: { x?: number; y?: number; z?: number };
    position?: { x?: number; y?: number; z?: number };
    relative?: boolean;
    mass?: number;
  }
): void {
  const rel = Boolean(args.relative);
  if (args.rotationDeg) {
    if (typeof args.rotationDeg.x === 'number') {
      const rad = THREE.MathUtils.degToRad(args.rotationDeg.x);
      joint.object.rotation.x = rel ? joint.object.rotation.x + rad : rad;
    }
    if (typeof args.rotationDeg.y === 'number') {
      const rad = THREE.MathUtils.degToRad(args.rotationDeg.y);
      joint.object.rotation.y = rel ? joint.object.rotation.y + rad : rad;
    }
    if (typeof args.rotationDeg.z === 'number') {
      const rad = THREE.MathUtils.degToRad(args.rotationDeg.z);
      joint.object.rotation.z = rel ? joint.object.rotation.z + rad : rad;
    }
  }
  if (args.position) {
    if (typeof args.position.x === 'number') {
      joint.object.position.x = rel ? joint.object.position.x + args.position.x : args.position.x;
    }
    if (typeof args.position.y === 'number') {
      joint.object.position.y = rel ? joint.object.position.y + args.position.y : args.position.y;
    }
    if (typeof args.position.z === 'number') {
      joint.object.position.z = rel ? joint.object.position.z + args.position.z : args.position.z;
    }
  }
  if (typeof args.mass === 'number' && args.mass > 0) {
    joint.mass = args.mass;
  }
}

export async function executeMcpTool(
  tool: string,
  args: Record<string, unknown>,
  ctx: McpStudioContext
): Promise<unknown> {
  const { rig } = ctx;

  switch (tool) {
    case 'get_studio_state': {
      const metrics = rig ? computePhysicsMetrics(rig, ctx.physicsSettings) : null;
      const selected = rig && ctx.selectedJointId ? rig.joints.get(ctx.selectedJointId) : null;
      return {
        rig: rig
          ? {
              name: rig.name,
              source: rig.source,
              jointCount: rig.joints.size,
              rootJointId: rig.rootJointId,
            }
          : null,
        selectedJoint: selected
          ? {
              id: selected.id,
              name: selected.name,
              mass: selected.mass,
              rotationDeg: {
                x: Number(THREE.MathUtils.radToDeg(selected.object.rotation.x).toFixed(2)),
                y: Number(THREE.MathUtils.radToDeg(selected.object.rotation.y).toFixed(2)),
                z: Number(THREE.MathUtils.radToDeg(selected.object.rotation.z).toFixed(2)),
              },
              position: {
                x: Number(selected.object.position.x.toFixed(3)),
                y: Number(selected.object.position.y.toFixed(3)),
                z: Number(selected.object.position.z.toFixed(3)),
              },
            }
          : null,
        timeline: {
          activeClipName: ctx.clip.name,
          activeClipIndex: ctx.activeClipIndex,
          availableClips: ctx.availableClips.map((c, idx) => ({
            index: idx,
            name: c.name,
            frames: c.totalFrames,
            fps: c.fps,
          })),
          currentFrame: Math.round(ctx.currentFrame),
          totalFrames: ctx.clip.totalFrames,
          fps: ctx.clip.fps,
          interpolation: ctx.clip.interpolation,
          keyframeFrames: ctx.clip.keyframes.map((k) => k.frame),
          isPlaying: ctx.isPlaying,
          loop: ctx.loop,
          autoKey: ctx.autoKey,
        },
        physics: metrics,
        physicsSettings: ctx.physicsSettings,
        ui: {
          transformMode: ctx.transformMode,
          transformSpace: ctx.transformSpace,
          language: ctx.lang,
        },
      };
    }

    case 'list_joints': {
      if (!rig) throw new Error('No rig loaded');
      const search = typeof args.search === 'string' ? args.search.toLowerCase().trim() : '';
      const list = Array.from(rig.joints.values())
        .filter((j) => !search || j.name.toLowerCase().includes(search) || j.id.toLowerCase().includes(search))
        .map((j) => ({
          id: j.id,
          name: j.name,
          parentId: j.parentId,
          mass: j.mass,
          isRoot: Boolean(j.isRoot),
          isFoot: Boolean(j.isFoot),
        }));
      return { count: list.length, joints: list };
    }

    case 'select_joint': {
      if (!rig) throw new Error('No rig loaded');
      const query = String(args.joint ?? '');
      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Joint not found: "${query}"`);
      ctx.setSelectedJointId(joint.id);
      ctx.flashStatus(`MCP: Selected ${joint.name}`);
      return { selected: { id: joint.id, name: joint.name } };
    }

    case 'set_joint_transform': {
      if (!rig) throw new Error('No rig loaded');
      const query = String(args.joint ?? '');
      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Joint not found: "${query}"`);

      applySingleJointUpdate(joint, {
        rotationDeg: args.rotationDeg as { x?: number; y?: number; z?: number } | undefined,
        position: args.position as { x?: number; y?: number; z?: number } | undefined,
        relative: Boolean(args.relative),
        mass: typeof args.mass === 'number' ? args.mass : undefined,
      });

      rig.rootObject.updateMatrixWorld(true);
      ctx.setSelectedJointId(joint.id);
      ctx.bumpPoseVersion();

      const shouldSave = args.saveKeyframe === true || (args.saveKeyframe !== false && ctx.autoKey);
      if (shouldSave) {
        const pose = captureCurrentPose(rig);
        const frame = Math.round(ctx.currentFrame);
        ctx.setClip((prev) => upsertKeyframe(prev, frame, pose));
      }

      const metrics = computePhysicsMetrics(rig, ctx.physicsSettings);
      ctx.flashStatus(`MCP: Updated ${joint.name}`);
      return {
        joint: {
          id: joint.id,
          name: joint.name,
          rotationDeg: {
            x: Number(THREE.MathUtils.radToDeg(joint.object.rotation.x).toFixed(2)),
            y: Number(THREE.MathUtils.radToDeg(joint.object.rotation.y).toFixed(2)),
            z: Number(THREE.MathUtils.radToDeg(joint.object.rotation.z).toFixed(2)),
          },
          position: {
            x: Number(joint.object.position.x.toFixed(3)),
            y: Number(joint.object.position.y.toFixed(3)),
            z: Number(joint.object.position.z.toFixed(3)),
          },
          mass: joint.mass,
        },
        keyframeSaved: shouldSave,
        physics: metrics,
      };
    }

    case 'set_pose_batch': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);

      let targetFrame = Math.round(ctx.currentFrame);
      if (typeof args.frame === 'number') {
        targetFrame = Math.max(0, Math.min(ctx.clip.totalFrames, Math.round(args.frame)));
        ctx.setCurrentFrame(targetFrame);
        applyPoseAtFrame(rig, ctx.clip, targetFrame);
      }

      const updates = Array.isArray(args.joints) ? args.joints : [];
      const updated: string[] = [];
      const notFound: string[] = [];

      for (const item of updates as Array<{
        joint: string;
        rotationDeg?: { x?: number; y?: number; z?: number };
        position?: { x?: number; y?: number; z?: number };
      }>) {
        const joint = findJoint(rig, String(item.joint ?? ''));
        if (!joint) {
          notFound.push(String(item.joint ?? ''));
          continue;
        }
        applySingleJointUpdate(joint, item);
        updated.push(joint.name);
      }

      rig.rootObject.updateMatrixWorld(true);
      ctx.bumpPoseVersion();

      const saveKf = args.saveKeyframe !== false;
      if (saveKf) {
        const pose = captureCurrentPose(rig);
        ctx.setClip((prev) => upsertKeyframe(prev, targetFrame, pose));
      }

      const metrics = computePhysicsMetrics(rig, ctx.physicsSettings);
      ctx.flashStatus(`MCP: Applied pose (${updated.length} joints) @ frame ${targetFrame}`);
      return {
        frame: targetFrame,
        updatedCount: updated.length,
        updated,
        notFound,
        keyframeSaved: saveKf,
        physics: metrics,
      };
    }

    case 'reset_joint': {
      if (!rig) throw new Error('No rig loaded');
      const query = String(args.joint ?? 'all');
      if (query.toLowerCase() === 'all') {
        resetRigToDefaultPose(rig);
        ctx.bumpPoseVersion();
        if (ctx.autoKey) {
          const pose = captureCurrentPose(rig);
          ctx.setClip((prev) => upsertKeyframe(prev, Math.round(ctx.currentFrame), pose));
        }
        ctx.flashStatus('MCP: Reset all joints');
        return { reset: 'all' };
      }

      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Joint not found: "${query}"`);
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
      ctx.bumpPoseVersion();
      if (ctx.autoKey) {
        const pose = captureCurrentPose(rig);
        ctx.setClip((prev) => upsertKeyframe(prev, Math.round(ctx.currentFrame), pose));
      }
      ctx.flashStatus(`MCP: Reset ${joint.name}`);
      return { reset: joint.name };
    }

    case 'set_frame': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      const target = Math.max(0, Math.min(ctx.clip.totalFrames, Number(args.frame ?? 0)));
      ctx.setCurrentFrame(target);
      applyPoseAtFrame(rig, ctx.clip, target);
      ctx.bumpPoseVersion();
      const metrics = computePhysicsMetrics(rig, ctx.physicsSettings);
      return { frame: target, physics: metrics };
    }

    case 'set_keyframe': {
      if (!rig) throw new Error('No rig loaded');
      const frame =
        typeof args.frame === 'number'
          ? Math.max(0, Math.min(ctx.clip.totalFrames, Math.round(args.frame)))
          : Math.round(ctx.currentFrame);
      const pose = captureCurrentPose(rig);
      ctx.setClip((prev) => upsertKeyframe(prev, frame, pose));
      ctx.flashStatus(`MCP: Saved keyframe @ ${frame}`);
      return { savedFrame: frame };
    }

    case 'delete_keyframe': {
      const frame =
        typeof args.frame === 'number'
          ? Math.round(args.frame)
          : Math.round(ctx.currentFrame);
      ctx.setClip((prev) => deleteKeyframeAt(prev, frame));
      ctx.flashStatus(`MCP: Deleted keyframe @ ${frame}`);
      return { deletedFrame: frame };
    }

    case 'control_playback': {
      if (typeof args.playing === 'boolean') ctx.setIsPlaying(args.playing);
      if (typeof args.loop === 'boolean') ctx.setLoop(args.loop);
      if (typeof args.autoKey === 'boolean') ctx.setAutoKey(args.autoKey);
      if (typeof args.fps === 'number') {
        const fps = Math.max(1, Math.min(120, Math.round(args.fps)));
        ctx.setClip((prev) => ({ ...prev, fps }));
      }
      if (
        args.interpolation === 'linear' ||
        args.interpolation === 'easeInOut' ||
        args.interpolation === 'smooth'
      ) {
        const interpolation = args.interpolation as InterpolationMode;
        ctx.setClip((prev) => ({ ...prev, interpolation }));
      }
      return { ok: true, applied: args };
    }

    case 'configure_physics': {
      const patch: Partial<PhysicsSettings> = {};
      if (typeof args.showCoM === 'boolean') patch.showCoM = args.showCoM;
      if (typeof args.showGroundProjection === 'boolean')
        patch.showGroundProjection = args.showGroundProjection;
      if (typeof args.showSupportPolygon === 'boolean')
        patch.showSupportPolygon = args.showSupportPolygon;
      if (typeof args.showTrajectory === 'boolean') patch.showTrajectory = args.showTrajectory;
      if (typeof args.showBallisticGuide === 'boolean')
        patch.showBallisticGuide = args.showBallisticGuide;
      if (typeof args.gravity === 'number')
        patch.gravity = Math.max(0.5, Math.min(30, args.gravity));

      ctx.setPhysicsSettings((prev) => ({ ...prev, ...patch }));
      return { updated: patch };
    }

    case 'snap_ballistic_arc': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      const { updatedClip, appliedSpan } = applyBallisticPhysicsToClip(
        rig,
        ctx.clip,
        ctx.physicsSettings
      );
      ctx.setClip(updatedClip);
      applyPoseAtFrame(rig, updatedClip, ctx.currentFrame);
      ctx.bumpPoseVersion();
      if (appliedSpan) {
        ctx.flashStatus(`MCP: Ballistic arc applied (${appliedSpan[0]}–${appliedSpan[1]})`);
      }
      return {
        appliedSpan,
        keyframeFrames: updatedClip.keyframes.map((k) => k.frame),
      };
    }

    case 'switch_model': {
      const modelArg = String(args.model ?? '');
      if (
        modelArg === 'office' ||
        modelArg === 'dolphin' ||
        modelArg === 'leggings' ||
        modelArg === 'goblin' ||
        modelArg === 'mannequin'
      ) {
        await ctx.loadSampleModel(modelArg);
        return { model: modelArg };
      }
      if (modelArg === 'sample') {
        await ctx.loadSampleModel('office');
        return { model: 'office' };
      }
      if (typeof args.clipIndex === 'number') {
        ctx.selectClipByIndex(args.clipIndex);
        return { selectedClipIndex: args.clipIndex };
      }
      if (typeof args.clipName === 'string' && args.clipName.trim()) {
        const q = args.clipName.toLowerCase().trim();
        const foundIdx = ctx.availableClips.findIndex((c) => c.name.toLowerCase().includes(q));
        if (foundIdx >= 0) {
          ctx.selectClipByIndex(foundIdx);
          return { selectedClipIndex: foundIdx, clipName: ctx.availableClips[foundIdx].name };
        }
        throw new Error(`Animation clip not found: "${args.clipName}"`);
      }
      if (
        rig &&
        (args.preset === 'tpose' ||
          args.preset === 'idle' ||
          args.preset === 'crouch' ||
          args.preset === 'airborne' ||
          args.preset === 'landing')
      ) {
        ctx.setIsPlaying(false);
        applyBuiltinPresetPose(rig, args.preset);
        ctx.bumpPoseVersion();
        if (ctx.autoKey) {
          const pose = captureCurrentPose(rig);
          ctx.setClip((prev) => upsertKeyframe(prev, Math.round(ctx.currentFrame), pose));
        }
        return { presetApplied: args.preset };
      }
      return { ok: true };
    }

    case 'set_viewport_options': {
      if (args.transformMode === 'rotate' || args.transformMode === 'translate') {
        ctx.setTransformMode(args.transformMode);
      }
      if (args.transformSpace === 'local' || args.transformSpace === 'world') {
        ctx.setTransformSpace(args.transformSpace);
      }
      if (args.language === 'ko' || args.language === 'en') {
        ctx.setLang(args.language);
      }
      return { applied: args };
    }

    case 'export_glb': {
      const scope = args.scope === 'current' ? 'current' : 'all';
      const filename = typeof args.filename === 'string' && args.filename.trim() ? args.filename.trim() : undefined;
      return await ctx.exportAnimatedGlb(scope, filename);
    }

    default:
      throw new Error(`Unknown MCP tool: "${tool}"`);
  }
}
