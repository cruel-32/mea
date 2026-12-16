import * as THREE from 'three';
import { AnimationClipData, Keyframe, LoadedRig } from '../types/animation';
import { captureCurrentPose, resetRigToDefaultPose } from './animationEngine';

export interface RawHeroMotionClip {
  source: string;
  fps: number;
  frames: number;
  len: number;
  travel: [number, number];
  turn: number;
  bones: Record<string, number[]>;
  hips: number[];
}

const BONE_KEY_TO_VROID: Record<string, string> = {
  hips: 'J_Bip_C_Hips',
  spine: 'J_Bip_C_Spine',
  chest: 'J_Bip_C_Chest',
  upperChest: 'J_Bip_C_UpperChest',
  neck: 'J_Bip_C_Neck',
  head: 'J_Bip_C_Head',
  leftShoulder: 'J_Bip_L_Shoulder',
  leftUpperArm: 'J_Bip_L_UpperArm',
  leftLowerArm: 'J_Bip_L_LowerArm',
  leftHand: 'J_Bip_L_Hand',
  rightShoulder: 'J_Bip_R_Shoulder',
  rightUpperArm: 'J_Bip_R_UpperArm',
  rightLowerArm: 'J_Bip_R_LowerArm',
  rightHand: 'J_Bip_R_Hand',
  leftUpperLeg: 'J_Bip_L_UpperLeg',
  leftLowerLeg: 'J_Bip_L_LowerLeg',
  leftFoot: 'J_Bip_L_Foot',
  leftToes: 'J_Bip_L_ToeBase',
  rightUpperLeg: 'J_Bip_R_UpperLeg',
  rightLowerLeg: 'J_Bip_R_LowerLeg',
  rightFoot: 'J_Bip_R_Foot',
  rightToes: 'J_Bip_R_ToeBase',
};

const CLIP_LABELS: Record<string, string> = {
  kick_1: 'Kick 1 — Roundhouse Kick (56f)',
  kick_2: 'Kick 2 — High Kick (70f)',
  kick_3: 'Kick 3 — Lunge Spin Kick (49f)',
  kick_4: 'Kick 4 — 360 Power Spin Jump (103f)',
  guard: 'Guard — Block (209f)',
  skill_w: 'Skill W — Rising Flying Kick (76f)',
  skill_s: 'Skill S — Spartan Kick (73f)',
  skill_a: 'Skill A — Sweeping Kick (85f)',
  skill_d: 'Skill D — Flying Fist Kick (100f)',
  skill_c: 'Skill C — Sweep Kick (139f)',
  hurt: 'Hurt — Hit Reaction Fast (99f)',
  hurt_big: 'Hurt Big — Hit Reaction (99f)',
};

let cachedHeroMotions: Record<string, RawHeroMotionClip> | null = null;

export async function fetchHeroMotions(url: string): Promise<Record<string, RawHeroMotionClip>> {
  if (cachedHeroMotions) return cachedHeroMotions;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch hero motions: HTTP ${res.status}`);
  cachedHeroMotions = (await res.json()) as Record<string, RawHeroMotionClip>;
  return cachedHeroMotions;
}

/**
 * Checks whether a loaded GLB rig has VRoid J_Bip_* bones compatible with move_data.gd.
 */
export function isHeroVroidRig(rig: LoadedRig): boolean {
  for (const joint of rig.joints.values()) {
    if (joint.name === 'J_Bip_C_Hips' || joint.name === 'J_Bip_L_UpperLeg') {
      return true;
    }
  }
  return false;
}

/**
 * Builds editable AnimationClipData[] from move_data.gd JSON for a VRoid hero rig.
 * Samples every 2 frames (30fps equivalent from 60fps source) to keep scrubbing & physics fast.
 */
export function buildHeroMotionClips(
  rig: LoadedRig,
  rawClips: Record<string, RawHeroMotionClip>
): AnimationClipData[] {
  const savedPose = captureCurrentPose(rig);

  // Map move_data bone key -> JointMeta in this rig
  const boneMap = new Map<string, { id: string; obj: THREE.Object3D; defaultPos: [number, number, number] }>();
  rig.joints.forEach((joint) => {
    for (const [key, vroidName] of Object.entries(BONE_KEY_TO_VROID)) {
      if (joint.name === vroidName) {
        boneMap.set(key, {
          id: joint.id,
          obj: joint.object,
          defaultPos: joint.defaultPosition,
        });
      }
    }
  });

  const clips: AnimationClipData[] = [];

  for (const [clipKey, raw] of Object.entries(rawClips)) {
    resetRigToDefaultPose(rig);

    // Downsample 60fps -> 30fps (step=2) so timeline & CoM trajectory sampling stays super snappy
    const step = raw.fps >= 55 ? 2 : 1;
    const outFps = Math.round(raw.fps / step);
    const totalOutFrames = Math.max(1, Math.floor((raw.frames - 1) / step));
    const keyframes: Keyframe[] = [];

    const q = new THREE.Quaternion();
    const hipsEntry = boneMap.get('hips');

    for (let outF = 0; outF <= totalOutFrames; outF++) {
      const srcF = Math.min(raw.frames - 1, outF * step);

      for (const [boneKey, entry] of boneMap.entries()) {
        const arr = raw.bones[boneKey];
        if (!arr || srcF * 4 + 3 >= arr.length) continue;
        q.set(arr[srcF * 4], arr[srcF * 4 + 1], arr[srcF * 4 + 2], arr[srcF * 4 + 3]).normalize();
        entry.obj.quaternion.copy(q);
      }

      if (hipsEntry && raw.hips && srcF * 3 + 2 < raw.hips.length) {
        const hx = raw.hips[srcF * 3];
        const hy = raw.hips[srcF * 3 + 1];
        const hz = raw.hips[srcF * 3 + 2];
        hipsEntry.obj.position.set(
          hipsEntry.defaultPos[0] + hx,
          hipsEntry.defaultPos[1] + hy,
          hipsEntry.defaultPos[2] + hz
        );
      }

      rig.rootObject.updateMatrixWorld(true);
      keyframes.push({
        frame: outF,
        transforms: captureCurrentPose(rig),
      });
    }

    clips.push({
      name: CLIP_LABELS[clipKey] || `${clipKey} (${raw.frames}f)`,
      fps: outFps,
      totalFrames: totalOutFrames,
      interpolation: 'linear',
      keyframes,
    });
  }

  // Restore original pose
  rig.joints.forEach((joint, id) => {
    const t = savedPose[id];
    if (t) {
      joint.object.position.set(t.position[0], t.position[1], t.position[2]);
      joint.object.quaternion.set(
        t.quaternion[0],
        t.quaternion[1],
        t.quaternion[2],
        t.quaternion[3]
      );
    }
  });
  rig.rootObject.updateMatrixWorld(true);

  return clips;
}
