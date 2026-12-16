import * as THREE from 'three';
import {
  AnimationClipData,
  InterpolationMode,
  JointMeta,
  JointTransformData,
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
import {
  buildAsciiFbx,
  mirrorAnimationClip,
  solveLimbIK,
  triggerTextDownload,
} from './ikAndMirror';
import { CameraCommandOptions, Viewport3DHandle } from '../components/Viewport3D';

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
  viewportHandle: Viewport3DHandle | null;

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
  addAndActivateClip: (newClip: AnimationClipData) => void;
  exportAnimatedGlb: (
    scope: 'all' | 'current',
    filename?: string
  ) => Promise<{ filename: string; clipCount: number; clipNames: string[]; byteLength: number }>;
  pushUndo: (label?: string) => void;
  performUndo: () => { undone: boolean; label?: string; remaining: number };
  flashStatus: (msg: string) => void;
}

function findJoint(rig: LoadedRig, query: string): JointMeta | null {
  if (rig.joints.has(query)) return rig.joints.get(query)!;
  const lower = query.toLowerCase().trim();
  for (const joint of rig.joints.values()) {
    if (joint.name.toLowerCase() === lower) return joint;
  }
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

function serializeBoneTransform(joint: JointMeta) {
  const worldPos = new THREE.Vector3();
  joint.object.getWorldPosition(worldPos);
  return {
    id: joint.id,
    name: joint.name,
    parentId: joint.parentId,
    mass: joint.mass,
    isRoot: Boolean(joint.isRoot),
    isFoot: Boolean(joint.isFoot),
    localPosition: {
      x: Number(joint.object.position.x.toFixed(4)),
      y: Number(joint.object.position.y.toFixed(4)),
      z: Number(joint.object.position.z.toFixed(4)),
    },
    worldPosition: {
      x: Number(worldPos.x.toFixed(4)),
      y: Number(worldPos.y.toFixed(4)),
      z: Number(worldPos.z.toFixed(4)),
    },
    localRotationDeg: {
      x: Number(THREE.MathUtils.radToDeg(joint.object.rotation.x).toFixed(2)),
      y: Number(THREE.MathUtils.radToDeg(joint.object.rotation.y).toFixed(2)),
      z: Number(THREE.MathUtils.radToDeg(joint.object.rotation.z).toFixed(2)),
    },
    localQuaternion: [
      Number(joint.object.quaternion.x.toFixed(5)),
      Number(joint.object.quaternion.y.toFixed(5)),
      Number(joint.object.quaternion.z.toFixed(5)),
      Number(joint.object.quaternion.w.toFixed(5)),
    ],
  };
}

export async function executeMcpTool(
  tool: string,
  args: Record<string, unknown>,
  ctx: McpStudioContext
): Promise<unknown> {
  const { rig } = ctx;

  switch (tool) {
    case 'get_skeleton': {
      if (!rig) throw new Error('No rig loaded');
      rig.rootObject.updateMatrixWorld(true);

      const buildNode = (id: string): Record<string, unknown> | null => {
        const j = rig.joints.get(id);
        if (!j) return null;
        return {
          id: j.id,
          name: j.name,
          mass: j.mass,
          isRoot: Boolean(j.isRoot),
          isFoot: Boolean(j.isFoot),
          children: j.childrenIds.map(buildNode).filter(Boolean),
        };
      };

      const roots: Record<string, unknown>[] = [];
      rig.joints.forEach((j) => {
        if (!j.parentId || !rig.joints.has(j.parentId)) {
          const node = buildNode(j.id);
          if (node) roots.push(node);
        }
      });

      return {
        rigName: rig.name,
        source: rig.source,
        rootJointId: rig.rootJointId,
        boneCount: rig.joints.size,
        hierarchy: roots,
      };
    }

    case 'get_bone_transform': {
      if (!rig) throw new Error('No rig loaded');
      rig.rootObject.updateMatrixWorld(true);
      const query = String(args.bone ?? args.joint ?? '');
      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Bone not found: "${query}"`);
      return serializeBoneTransform(joint);
    }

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
        selectedJoint: selected ? serializeBoneTransform(selected) : null,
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
      const query = String(args.joint ?? args.bone ?? '');
      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Joint not found: "${query}"`);
      ctx.setSelectedJointId(joint.id);
      ctx.flashStatus(`MCP: Selected ${joint.name}`);
      return { selected: { id: joint.id, name: joint.name } };
    }

    case 'set_bone_transform':
    case 'set_joint_transform': {
      if (!rig) throw new Error('No rig loaded');
      const query = String(args.bone ?? args.joint ?? '');
      const joint = findJoint(rig, query);
      if (!joint) throw new Error(`Bone not found: "${query}"`);

      ctx.pushUndo(`Transform ${joint.name}`);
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
        bone: serializeBoneTransform(joint),
        keyframeSaved: shouldSave,
        physics: metrics,
      };
    }

    case 'set_pose_batch': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      ctx.pushUndo('Batch Pose');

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
        joint?: string;
        bone?: string;
        rotationDeg?: { x?: number; y?: number; z?: number };
        position?: { x?: number; y?: number; z?: number };
      }>) {
        const q = String(item.bone ?? item.joint ?? '');
        const joint = findJoint(rig, q);
        if (!joint) {
          notFound.push(q);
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
      ctx.flashStatus(`MCP: Applied pose (${updated.length} bones) @ frame ${targetFrame}`);
      return {
        frame: targetFrame,
        updatedCount: updated.length,
        updated,
        notFound,
        keyframeSaved: saveKf,
        physics: metrics,
      };
    }

    case 'set_keyframes_batch': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      ctx.pushUndo('Batch Keyframes');

      const entries = Array.isArray(args.keyframes) ? args.keyframes : [];
      if (entries.length === 0) throw new Error('keyframes array is empty');

      let nextClip = { ...ctx.clip, keyframes: [...ctx.clip.keyframes] };
      let maxFrame = nextClip.totalFrames;
      const savedFrames: number[] = [];

      for (const entry of entries as Array<{
        frame: number;
        bones: Array<{
          bone?: string;
          joint?: string;
          rotationDeg?: { x?: number; y?: number; z?: number };
          position?: { x?: number; y?: number; z?: number };
          relative?: boolean;
        }>;
      }>) {
        const f = Math.max(0, Math.round(entry.frame));
        if (f > maxFrame) maxFrame = f;

        applyPoseAtFrame(rig, nextClip, Math.min(f, nextClip.totalFrames));
        for (const b of entry.bones ?? []) {
          const joint = findJoint(rig, String(b.bone ?? b.joint ?? ''));
          if (joint) applySingleJointUpdate(joint, b);
        }
        rig.rootObject.updateMatrixWorld(true);
        nextClip = upsertKeyframe(nextClip, f, captureCurrentPose(rig));
        savedFrames.push(f);
      }

      nextClip.totalFrames = maxFrame;
      ctx.setClip(nextClip);
      const lastFrame = savedFrames[savedFrames.length - 1] ?? Math.round(ctx.currentFrame);
      ctx.setCurrentFrame(lastFrame);
      applyPoseAtFrame(rig, nextClip, lastFrame);
      ctx.bumpPoseVersion();
      ctx.flashStatus(`MCP: Created ${savedFrames.length} keyframes`);

      return {
        createdFrames: savedFrames,
        totalFrames: nextClip.totalFrames,
        totalKeyframes: nextClip.keyframes.length,
      };
    }

    case 'reset_joint': {
      if (!rig) throw new Error('No rig loaded');
      ctx.pushUndo('Reset Joint');
      const query = String(args.joint ?? args.bone ?? 'all');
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

    case 'set_current_frame':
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
      ctx.pushUndo('Set Keyframe');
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
      ctx.pushUndo('Delete Keyframe');
      const frame =
        typeof args.frame === 'number'
          ? Math.round(args.frame)
          : Math.round(ctx.currentFrame);
      ctx.setClip((prev) => deleteKeyframeAt(prev, frame));
      ctx.flashStatus(`MCP: Deleted keyframe @ ${frame}`);
      return { deletedFrame: frame };
    }

    case 'capture_viewport': {
      if (!ctx.viewportHandle) throw new Error('3D Viewport is not mounted');
      const maxWidth = typeof args.maxWidth === 'number' ? Math.max(128, Math.min(1920, args.maxWidth)) : 768;
      const dataUrl = ctx.viewportHandle.captureImage(maxWidth);
      if (!dataUrl) throw new Error('Failed to capture viewport image');
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      return {
        mimeType: 'image/png',
        frame: Math.round(ctx.currentFrame),
        imageBase64: base64,
      };
    }

    case 'render_animation_frames': {
      if (!rig) throw new Error('No rig loaded');
      if (!ctx.viewportHandle) throw new Error('3D Viewport is not mounted');
      ctx.setIsPlaying(false);

      const maxWidth = typeof args.maxWidth === 'number' ? Math.max(128, Math.min(1280, args.maxWidth)) : 512;
      let frameList: number[] = [];

      if (Array.isArray(args.frames) && args.frames.length > 0) {
        frameList = (args.frames as number[]).map((f) =>
          Math.max(0, Math.min(ctx.clip.totalFrames, Math.round(f)))
        );
      } else {
        const start = Math.max(0, Math.round(Number(args.startFrame ?? 0)));
        const end = Math.min(ctx.clip.totalFrames, Math.round(Number(args.endFrame ?? ctx.clip.totalFrames)));
        const step = Math.max(1, Math.round(Number(args.step ?? Math.max(1, Math.floor((end - start) / 5)))));
        for (let f = start; f <= end; f += step) {
          frameList.push(f);
        }
      }

      // Cap at 12 frames per call to keep payload responsive
      frameList = frameList.slice(0, 12);

      const originalFrame = ctx.currentFrame;
      const rendered: Array<{ frame: number; mimeType: string; imageBase64: string }> = [];

      for (const f of frameList) {
        applyPoseAtFrame(rig, ctx.clip, f);
        const dataUrl = ctx.viewportHandle.captureImage(maxWidth);
        const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
        rendered.push({ frame: f, mimeType: 'image/png', imageBase64: base64 });
      }

      // Restore original frame
      applyPoseAtFrame(rig, ctx.clip, originalFrame);
      ctx.bumpPoseVersion();

      return {
        clipName: ctx.clip.name,
        count: rendered.length,
        frames: rendered,
      };
    }

    case 'set_camera': {
      if (!ctx.viewportHandle) throw new Error('3D Viewport is not mounted');
      const res = ctx.viewportHandle.setCamera(args as CameraCommandOptions);
      ctx.flashStatus(`MCP: Camera -> ${String(args.preset ?? 'custom')}`);
      return res;
    }

    case 'set_ik_target': {
      if (!rig) throw new Error('No rig loaded');
      ctx.pushUndo('IK Target');
      const limb = String(args.limb ?? args.bone ?? args.effector ?? 'rightHand');
      const target = args.target as { x: number; y: number; z: number } | undefined;
      if (!target || typeof target.x !== 'number' || typeof target.y !== 'number' || typeof target.z !== 'number') {
        throw new Error('target { x, y, z } is required');
      }
      const iterations = typeof args.iterations === 'number' ? Math.max(1, Math.min(60, args.iterations)) : 18;
      const solved = solveLimbIK(rig, limb, target, iterations);
      ctx.bumpPoseVersion();

      const shouldSave = args.saveKeyframe === true || (args.saveKeyframe !== false && ctx.autoKey);
      if (shouldSave) {
        const pose = captureCurrentPose(rig);
        ctx.setClip((prev) => upsertKeyframe(prev, Math.round(ctx.currentFrame), pose));
      }

      const metrics = computePhysicsMetrics(rig, ctx.physicsSettings);
      ctx.flashStatus(`MCP: IK solved for ${solved.effector} (err ${solved.distanceError}m)`);
      return { ...solved, keyframeSaved: shouldSave, physics: metrics };
    }

    case 'get_center_of_mass': {
      if (!rig) throw new Error('No rig loaded');
      const metrics = computePhysicsMetrics(rig, ctx.physicsSettings);
      return {
        frame: Math.round(ctx.currentFrame),
        ...metrics,
      };
    }

    case 'mirror_animation': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      ctx.pushUndo('Mirror Animation');
      const frameOnly = typeof args.frame === 'number' ? Math.round(args.frame) : undefined;
      const { mirroredClip, swappedPairs } = mirrorAnimationClip(rig, ctx.clip, frameOnly);
      ctx.setClip(mirroredClip);
      applyPoseAtFrame(rig, mirroredClip, ctx.currentFrame);
      ctx.bumpPoseVersion();
      ctx.flashStatus(`MCP: Mirrored animation (${swappedPairs} L/R pairs swapped)`);
      return {
        clipName: mirroredClip.name,
        swappedPairs,
        frameOnly: frameOnly ?? 'all',
      };
    }

    case 'set_interpolation': {
      const mode = String(args.interpolation ?? args.mode ?? 'smooth');
      if (mode !== 'linear' && mode !== 'easeInOut' && mode !== 'smooth') {
        throw new Error('interpolation must be "linear", "easeInOut", or "smooth"');
      }
      ctx.pushUndo('Set Interpolation');
      ctx.setClip((prev) => ({ ...prev, interpolation: mode as InterpolationMode }));
      ctx.flashStatus(`MCP: Interpolation -> ${mode}`);
      return { interpolation: mode };
    }

    case 'import_animation': {
      if (!rig) throw new Error('No rig loaded');
      ctx.setIsPlaying(false);
      ctx.pushUndo('Import Animation');

      const name = String(args.name ?? 'Imported Animation');
      const fps = Math.max(1, Math.min(120, Math.round(Number(args.fps ?? 30))));
      const interp =
        args.interpolation === 'linear' || args.interpolation === 'easeInOut' || args.interpolation === 'smooth'
          ? (args.interpolation as InterpolationMode)
          : 'smooth';

      let newClip: AnimationClipData = {
        name,
        fps,
        totalFrames: Math.max(1, Math.round(Number(args.totalFrames ?? 48))),
        interpolation: interp,
        keyframes: [],
      };

      // Support either native MEA keyframes or simplified { frame, bones: [...] } format
      if (Array.isArray(args.keyframes) && args.keyframes.length > 0) {
        const first = args.keyframes[0] as Record<string, unknown>;
        if (first && typeof first.transforms === 'object') {
          newClip.keyframes = args.keyframes as AnimationClipData['keyframes'];
          const maxF = Math.max(...newClip.keyframes.map((k) => k.frame), newClip.totalFrames);
          newClip.totalFrames = maxF;
        } else {
          // Simplified bone pose array per frame
          const savedPose = captureCurrentPose(rig);
          for (const kfItem of args.keyframes as Array<{
            frame: number;
            bones?: Array<{ bone?: string; joint?: string; rotationDeg?: { x?: number; y?: number; z?: number }; position?: { x?: number; y?: number; z?: number } }>;
          }>) {
            resetRigToDefaultPose(rig);
            const f = Math.max(0, Math.round(kfItem.frame));
            if (f > newClip.totalFrames) newClip.totalFrames = f;
            for (const b of kfItem.bones ?? []) {
              const j = findJoint(rig, String(b.bone ?? b.joint ?? ''));
              if (j) applySingleJointUpdate(j, b);
            }
            rig.rootObject.updateMatrixWorld(true);
            newClip = upsertKeyframe(newClip, f, captureCurrentPose(rig));
          }
          // Restore before activating
          rig.joints.forEach((j, id) => {
            const t: JointTransformData | undefined = savedPose[id];
            if (t) {
              j.object.position.set(t.position[0], t.position[1], t.position[2]);
              j.object.quaternion.set(t.quaternion[0], t.quaternion[1], t.quaternion[2], t.quaternion[3]);
            }
          });
        }
      } else {
        newClip = upsertKeyframe(newClip, 0, captureCurrentPose(rig));
      }

      ctx.addAndActivateClip(newClip);
      ctx.flashStatus(`MCP: Imported "${newClip.name}" (${newClip.keyframes.length} keyframes)`);
      return {
        imported: newClip.name,
        fps: newClip.fps,
        totalFrames: newClip.totalFrames,
        keyframeCount: newClip.keyframes.length,
      };
    }

    case 'export_animation':
    case 'export_glb': {
      if (!rig) throw new Error('No rig loaded');
      const format = String(args.format ?? 'glb').toLowerCase();
      const base = rig.name.replace(/\s+/g, '_').toLowerCase();

      if (format === 'fbx') {
        const fbxText = buildAsciiFbx(rig, ctx.clip);
        const filename =
          typeof args.filename === 'string' && args.filename.trim()
            ? args.filename.endsWith('.fbx')
              ? args.filename.trim()
              : `${args.filename.trim()}.fbx`
            : `${base}_${ctx.clip.name.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.fbx`;
        triggerTextDownload(fbxText, filename, 'application/octet-stream');
        ctx.flashStatus(`MCP: Exported ${filename}`);
        return { format: 'fbx', filename, byteLength: fbxText.length };
      }

      if (format === 'json') {
        const payload = JSON.stringify(
          { rigName: rig.name, clip: ctx.clip, physics: { gravity: ctx.physicsSettings.gravity } },
          null,
          2
        );
        const filename =
          typeof args.filename === 'string' && args.filename.trim()
            ? args.filename.endsWith('.json')
              ? args.filename.trim()
              : `${args.filename.trim()}.json`
            : `${base}_animation.json`;
        triggerTextDownload(payload, filename, 'application/json');
        ctx.flashStatus(`MCP: Exported ${filename}`);
        return { format: 'json', filename, byteLength: payload.length };
      }

      const scope = args.scope === 'current' ? 'current' : 'all';
      const filename = typeof args.filename === 'string' && args.filename.trim() ? args.filename.trim() : undefined;
      const res = await ctx.exportAnimatedGlb(scope, filename);
      return { format: 'glb', ...res };
    }

    case 'undo': {
      const res = ctx.performUndo();
      if (res.undone) {
        ctx.flashStatus(`MCP: Undo (${res.label || 'action'})`);
      }
      return res;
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
      ctx.pushUndo('Snap Ballistic Arc');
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
        ctx.pushUndo(`Preset ${args.preset}`);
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

    default:
      throw new Error(`Unknown MCP tool: "${tool}"`);
  }
}
