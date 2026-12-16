import * as THREE from 'three';
import {
  AnimationClipData,
  BalanceStatus,
  LoadedRig,
  PhysicsMetrics,
  PhysicsSettings,
} from '../types/animation';
import { applyPoseAtFrame, captureCurrentPose, upsertKeyframe } from './animationEngine';

const _tmpVec = new THREE.Vector3();

/**
 * Computes real-time Center of Mass (CoM), ground projection, and balance status
 * from the rig's current world transforms.
 */
export function computePhysicsMetrics(
  rig: LoadedRig,
  settings: PhysicsSettings
): PhysicsMetrics {
  rig.rootObject.updateMatrixWorld(true);

  let totalMass = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;

  const groundedFootPoints: [number, number][] = [];

  rig.joints.forEach((joint) => {
    joint.object.getWorldPosition(_tmpVec);
    const m = Math.max(0.01, joint.mass);
    totalMass += m;
    cx += _tmpVec.x * m;
    cy += _tmpVec.y * m;
    cz += _tmpVec.z * m;

    if (joint.isFoot && _tmpVec.y <= settings.groundContactThreshold) {
      // Approximate foot sole footprint around ankle/foot joint
      const footHalfW = 0.06;
      const footBack = -0.05;
      const footFront = 0.16;
      groundedFootPoints.push(
        [_tmpVec.x - footHalfW, _tmpVec.z + footBack],
        [_tmpVec.x + footHalfW, _tmpVec.z + footBack],
        [_tmpVec.x + footHalfW, _tmpVec.z + footFront],
        [_tmpVec.x - footHalfW, _tmpVec.z + footFront]
      );
    }
  });

  if (totalMass <= 0) totalMass = 1;
  const comX = cx / totalMass;
  const comY = cy / totalMass;
  const comZ = cz / totalMass;

  const hull = computeConvexHull2D(groundedFootPoints);
  const groundedFeetCount = Math.round(groundedFootPoints.length / 4);

  let balanceStatus: BalanceStatus = 'airborne';
  let distanceToSupportCenter = 0;

  if (hull.length >= 3) {
    let sx = 0;
    let sz = 0;
    for (const [x, z] of hull) {
      sx += x;
      sz += z;
    }
    sx /= hull.length;
    sz /= hull.length;
    distanceToSupportCenter = Math.hypot(comX - sx, comZ - sz);
    balanceStatus = isPointInConvexPolygon2D(comX, comZ, hull)
      ? 'balanced'
      : 'unbalanced';
  }

  return {
    com: [comX, comY, comZ],
    groundProjection: [comX, 0.004, comZ],
    totalMass,
    balanceStatus,
    supportPolygon: hull,
    groundedFeetCount,
    distanceToSupportCenter,
  };
}

/**
 * Samples CoM world positions across every frame in the clip without permanently
 * altering the rig's current pose.
 */
export function sampleComTrajectory(
  rig: LoadedRig,
  clip: AnimationClipData,
  settings: PhysicsSettings
): { points: THREE.Vector3[]; airborneFrames: number[] } {
  const savedPose = captureCurrentPose(rig);
  const points: THREE.Vector3[] = [];
  const airborneFrames: number[] = [];

  for (let f = 0; f <= clip.totalFrames; f++) {
    applyPoseAtFrame(rig, clip, f);
    const metrics = computePhysicsMetrics(rig, settings);
    points.push(new THREE.Vector3(metrics.com[0], metrics.com[1], metrics.com[2]));
    if (metrics.balanceStatus === 'airborne') {
      airborneFrames.push(f);
    }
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

  return { points, airborneFrames };
}

/**
 * Computes an ideal ballistic gravity parabola between startFrame and endFrame
 * using y(t) = y0 + vy0*t - 0.5*g*t^2 and linear horizontal velocity.
 */
export function computeBallisticArc(
  startPos: THREE.Vector3,
  endPos: THREE.Vector3,
  startFrame: number,
  endFrame: number,
  fps: number,
  gravity: number
): THREE.Vector3[] {
  const frameSpan = Math.max(1, endFrame - startFrame);
  const totalTime = frameSpan / fps;
  const vy0 = (endPos.y - startPos.y + 0.5 * gravity * totalTime * totalTime) / totalTime;
  const vx = (endPos.x - startPos.x) / totalTime;
  const vz = (endPos.z - startPos.z) / totalTime;

  const arc: THREE.Vector3[] = [];
  for (let i = 0; i <= frameSpan; i++) {
    const t = i / fps;
    const x = startPos.x + vx * t;
    const y = startPos.y + vy0 * t - 0.5 * gravity * t * t;
    const z = startPos.z + vz * t;
    arc.push(new THREE.Vector3(x, y, z));
  }
  return arc;
}

/**
 * Cascadeur-style "Snap CoM to Ballistic Arc":
 * Finds the longest airborne segment (or first-to-last keyframe span) and generates
 * physically accurate root Y/X/Z keyframes along the gravity parabola.
 */
export function applyBallisticPhysicsToClip(
  rig: LoadedRig,
  clip: AnimationClipData,
  settings: PhysicsSettings
): { updatedClip: AnimationClipData; appliedSpan: [number, number] | null } {
  const { points, airborneFrames } = sampleComTrajectory(rig, clip, settings);

  let startFrame = 0;
  let endFrame = clip.totalFrames;

  if (airborneFrames.length >= 2) {
    startFrame = Math.max(0, airborneFrames[0] - 1);
    endFrame = Math.min(clip.totalFrames, airborneFrames[airborneFrames.length - 1] + 1);
  } else if (clip.keyframes.length >= 2) {
    const sorted = [...clip.keyframes].sort((a, b) => a.frame - b.frame);
    startFrame = sorted[0].frame;
    endFrame = sorted[sorted.length - 1].frame;
  } else {
    return { updatedClip: clip, appliedSpan: null };
  }

  if (endFrame - startFrame < 2) {
    return { updatedClip: clip, appliedSpan: null };
  }

  const arc = computeBallisticArc(
    points[startFrame],
    points[endFrame],
    startFrame,
    endFrame,
    clip.fps,
    settings.gravity
  );

  const savedPose = captureCurrentPose(rig);
  let nextClip = { ...clip, keyframes: [...clip.keyframes] };
  const step = Math.max(1, Math.floor((endFrame - startFrame) / 6));

  for (let f = startFrame + step; f < endFrame; f += step) {
    applyPoseAtFrame(rig, nextClip, f);
    const currentCom = computePhysicsMetrics(rig, settings).com;
    const targetCom = arc[f - startFrame];
    if (!targetCom) continue;

    const dx = targetCom.x - currentCom[0];
    const dy = targetCom.y - currentCom[1];
    const dz = targetCom.z - currentCom[2];

    const rootJoint = rig.joints.get(rig.rootJointId);
    if (rootJoint) {
      rootJoint.object.position.x += dx;
      rootJoint.object.position.y += dy;
      rootJoint.object.position.z += dz;
      rootJoint.object.updateMatrixWorld(true);
    }

    const pose = captureCurrentPose(rig);
    nextClip = upsertKeyframe(nextClip, f, pose);
  }

  // Restore rig pose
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

  return { updatedClip: nextClip, appliedSpan: [startFrame, endFrame] };
}

// Monotone chain 2D convex hull
function computeConvexHull2D(pts: [number, number][]): [number, number][] {
  if (pts.length <= 2) return pts;
  const sorted = [...pts].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));

  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower: [number, number][] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function isPointInConvexPolygon2D(
  px: number,
  pz: number,
  poly: [number, number][]
): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    const cross = (x2 - x1) * (pz - z1) - (z2 - z1) * (px - x1);
    if (Math.abs(cross) < 1e-6) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}
