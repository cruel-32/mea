import * as THREE from 'three';
import {
  AnimationClipData,
  InterpolationMode,
  JointTransformData,
  Keyframe,
  LoadedRig,
} from '../types/animation';

const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vOut = new THREE.Vector3();

export function captureCurrentPose(rig: LoadedRig): Record<string, JointTransformData> {
  const transforms: Record<string, JointTransformData> = {};
  rig.joints.forEach((joint, id) => {
    transforms[id] = {
      position: [
        joint.object.position.x,
        joint.object.position.y,
        joint.object.position.z,
      ],
      quaternion: [
        joint.object.quaternion.x,
        joint.object.quaternion.y,
        joint.object.quaternion.z,
        joint.object.quaternion.w,
      ],
    };
  });
  return transforms;
}

export function resetRigToDefaultPose(rig: LoadedRig): void {
  rig.joints.forEach((joint) => {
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
  });
  rig.rootObject.updateMatrixWorld(true);
}

export function upsertKeyframe(
  clip: AnimationClipData,
  frame: number,
  transforms: Record<string, JointTransformData>
): AnimationClipData {
  const rounded = Math.round(frame);
  const existingIdx = clip.keyframes.findIndex((k) => k.frame === rounded);
  const nextKeyframes = [...clip.keyframes];
  const newKf: Keyframe = { frame: rounded, transforms };
  if (existingIdx >= 0) {
    nextKeyframes[existingIdx] = newKf;
  } else {
    nextKeyframes.push(newKf);
    nextKeyframes.sort((a, b) => a.frame - b.frame);
  }
  return { ...clip, keyframes: nextKeyframes };
}

export function deleteKeyframeAt(
  clip: AnimationClipData,
  frame: number
): AnimationClipData {
  const rounded = Math.round(frame);
  return {
    ...clip,
    keyframes: clip.keyframes.filter((k) => k.frame !== rounded),
  };
}

/**
 * Deletes a timeline frame from the clip (Cascadeur-style Shift+Del / Shift+Backspace):
 * removes any keyframe on that frame, shifts all subsequent keyframes left by 1,
 * and decrements totalFrames by 1 (minimum 1).
 */
export function deleteClipFrameAt(
  clip: AnimationClipData,
  frame: number
): AnimationClipData {
  if (clip.totalFrames <= 1) return clip;
  const target = Math.max(0, Math.min(clip.totalFrames, Math.round(frame)));
  const nextKeyframes: Keyframe[] = [];
  for (const kf of clip.keyframes) {
    if (kf.frame === target) continue;
    if (kf.frame > target) {
      nextKeyframes.push({ ...kf, frame: kf.frame - 1 });
    } else {
      nextKeyframes.push(kf);
    }
  }
  return {
    ...clip,
    totalFrames: Math.max(1, clip.totalFrames - 1),
    keyframes: nextKeyframes,
  };
}

/**
 * Inserts 1 blank frame at `frame` (Cascadeur-style Shift+Insert):
 * shifts all keyframes at or after `frame` right by 1 and increments totalFrames.
 */
export function insertClipFrameAt(
  clip: AnimationClipData,
  frame: number
): AnimationClipData {
  const target = Math.max(0, Math.min(clip.totalFrames, Math.round(frame)));
  const nextKeyframes = clip.keyframes.map((kf) =>
    kf.frame >= target ? { ...kf, frame: kf.frame + 1 } : kf
  );
  return {
    ...clip,
    totalFrames: clip.totalFrames + 1,
    keyframes: nextKeyframes,
  };
}

function easeValue(t: number, mode: InterpolationMode): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (mode === 'linear') return clamped;
  if (mode === 'easeInOut') {
    return clamped < 0.5
      ? 2 * clamped * clamped
      : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
  }
  // smoothstep (cubic Hermite)
  return clamped * clamped * (3 - 2 * clamped);
}

export function applyPoseAtFrame(
  rig: LoadedRig,
  clip: AnimationClipData,
  frame: number
): void {
  if (clip.keyframes.length === 0) return;

  const sorted = clip.keyframes;
  let prevKf = sorted[0];
  let nextKf = sorted[sorted.length - 1];

  if (frame <= prevKf.frame) {
    applyTransformMap(rig, prevKf.transforms);
    return;
  }
  if (frame >= nextKf.frame) {
    applyTransformMap(rig, nextKf.transforms);
    return;
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) {
      prevKf = sorted[i];
      nextKf = sorted[i + 1];
      break;
    }
  }

  const span = nextKf.frame - prevKf.frame;
  const rawT = span > 0 ? (frame - prevKf.frame) / span : 0;
  const alpha = easeValue(rawT, clip.interpolation);

  rig.joints.forEach((joint, id) => {
    const a = prevKf.transforms[id];
    const b = nextKf.transforms[id];
    if (!a || !b) return;

    _vA.set(a.position[0], a.position[1], a.position[2]);
    _vB.set(b.position[0], b.position[1], b.position[2]);
    _vOut.lerpVectors(_vA, _vB, alpha);
    joint.object.position.copy(_vOut);

    _qA.set(a.quaternion[0], a.quaternion[1], a.quaternion[2], a.quaternion[3]);
    _qB.set(b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3]);
    _qOut.slerpQuaternions(_qA, _qB, alpha);
    joint.object.quaternion.copy(_qOut);
  });

  rig.rootObject.updateMatrixWorld(true);
}

function applyTransformMap(
  rig: LoadedRig,
  transforms: Record<string, JointTransformData>
): void {
  rig.joints.forEach((joint, id) => {
    const t = transforms[id];
    if (!t) return;
    joint.object.position.set(t.position[0], t.position[1], t.position[2]);
    joint.object.quaternion.set(
      t.quaternion[0],
      t.quaternion[1],
      t.quaternion[2],
      t.quaternion[3]
    );
  });
  rig.rootObject.updateMatrixWorld(true);
}

/**
 * Helper to apply named pose presets to the built-in humanoid rig.
 */
export function applyBuiltinPresetPose(
  rig: LoadedRig,
  preset: 'tpose' | 'idle' | 'crouch' | 'airborne' | 'landing'
): void {
  resetRigToDefaultPose(rig);
  if (rig.source !== 'builtin' || preset === 'tpose') return;

  const setRot = (id: string, xDeg: number, yDeg: number, zDeg: number) => {
    const j = rig.joints.get(id);
    if (!j) return;
    j.object.rotation.set(
      THREE.MathUtils.degToRad(xDeg),
      THREE.MathUtils.degToRad(yDeg),
      THREE.MathUtils.degToRad(zDeg)
    );
  };
  const setPos = (id: string, x: number, y: number, z: number) => {
    const j = rig.joints.get(id);
    if (!j) return;
    j.object.position.set(x, y, z);
  };

  if (preset === 'idle') {
    setPos('hips', 0, 0.94, 0);
    setRot('leftUpperArm', 5, 0, -72);
    setRot('rightUpperArm', 5, 0, 72);
    setRot('leftForearm', 0, -18, -12);
    setRot('rightForearm', 0, 18, 12);
    setRot('leftThigh', -6, 0, 3);
    setRot('rightThigh', -6, 0, -3);
    setRot('leftShin', 10, 0, 0);
    setRot('rightShin', 10, 0, 0);
    setRot('leftFoot', -4, 0, 0);
    setRot('rightFoot', -4, 0, 0);
  } else if (preset === 'crouch') {
    setPos('hips', 0, 0.66, -0.06);
    setRot('hips', 14, 0, 0);
    setRot('spine', 16, 0, 0);
    setRot('chest', 12, 0, 0);
    setRot('head', -22, 0, 0);
    setRot('leftUpperArm', -32, 0, -68);
    setRot('rightUpperArm', -32, 0, 68);
    setRot('leftForearm', 0, -40, 0);
    setRot('rightForearm', 0, 40, 0);
    setRot('leftThigh', -62, 0, 4);
    setRot('rightThigh', -62, 0, -4);
    setRot('leftShin', 102, 0, 0);
    setRot('rightShin', 102, 0, 0);
    setRot('leftFoot', -48, 0, 0);
    setRot('rightFoot', -48, 0, 0);
  } else if (preset === 'airborne') {
    setPos('hips', 0, 1.56, 0.65);
    setRot('hips', -8, 0, 0);
    setRot('spine', -6, 0, 0);
    setRot('chest', 8, 0, 0);
    setRot('leftUpperArm', 15, 0, -28);
    setRot('rightUpperArm', 15, 0, 28);
    setRot('leftForearm', 0, -35, 30);
    setRot('rightForearm', 0, 35, -30);
    setRot('leftThigh', -45, 0, 5);
    setRot('rightThigh', -22, 0, -5);
    setRot('leftShin', 82, 0, 0);
    setRot('rightShin', 48, 0, 0);
    setRot('leftFoot', 22, 0, 0);
    setRot('rightFoot', 25, 0, 0);
  } else if (preset === 'landing') {
    setPos('hips', 0, 0.72, 1.25);
    setRot('hips', 12, 0, 0);
    setRot('spine', 14, 0, 0);
    setRot('chest', 10, 0, 0);
    setRot('head', -18, 0, 0);
    setRot('leftUpperArm', 28, 0, -58);
    setRot('rightUpperArm', 28, 0, 58);
    setRot('leftForearm', 0, -22, 10);
    setRot('rightForearm', 0, 22, -10);
    setRot('leftThigh', -52, 0, 4);
    setRot('rightThigh', -52, 0, -4);
    setRot('leftShin', 88, 0, 0);
    setRot('rightShin', 88, 0, 0);
    setRot('leftFoot', -40, 0, 0);
    setRot('rightFoot', -40, 0, 0);
  }

  rig.rootObject.updateMatrixWorld(true);
}

/**
 * Generates a ready-to-play Cascadeur-style Physics Jump demo clip.
 */
export function createDemoJumpClip(rig: LoadedRig): AnimationClipData {
  let clip: AnimationClipData = {
    name: 'Physics Jump Demo',
    fps: 30,
    totalFrames: 48,
    interpolation: 'smooth',
    keyframes: [],
  };

  if (rig.source !== 'builtin') {
    const basePose = captureCurrentPose(rig);
    return upsertKeyframe(clip, 0, basePose);
  }

  applyBuiltinPresetPose(rig, 'idle');
  clip = upsertKeyframe(clip, 0, captureCurrentPose(rig));

  applyBuiltinPresetPose(rig, 'crouch');
  clip = upsertKeyframe(clip, 10, captureCurrentPose(rig));

  applyBuiltinPresetPose(rig, 'airborne');
  clip = upsertKeyframe(clip, 24, captureCurrentPose(rig));

  applyBuiltinPresetPose(rig, 'landing');
  clip = upsertKeyframe(clip, 38, captureCurrentPose(rig));

  applyBuiltinPresetPose(rig, 'idle');
  const endHips = rig.joints.get('hips');
  if (endHips) {
    endHips.object.position.z = 1.25;
  }
  clip = upsertKeyframe(clip, 48, captureCurrentPose(rig));

  applyPoseAtFrame(rig, clip, 0);
  return clip;
}
