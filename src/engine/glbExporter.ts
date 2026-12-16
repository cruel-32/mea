import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { AnimationClipData, LoadedRig } from '../types/animation';
import { applyPoseAtFrame, captureCurrentPose, resetRigToDefaultPose } from './animationEngine';

/**
 * Converts a MEA Studio AnimationClipData into a Three.js AnimationClip
 * targeting each joint's actual Object3D name (.position & .quaternion tracks).
 */
export function buildThreeAnimationClip(
  rig: LoadedRig,
  clip: AnimationClipData
): THREE.AnimationClip {
  const sortedKeyframes = [...clip.keyframes].sort((a, b) => a.frame - b.frame);
  const fps = Math.max(1, clip.fps);
  const times = sortedKeyframes.map((k) => k.frame / fps);

  // Ensure at least 2 timestamps if only 1 keyframe exists
  const effectiveKfs =
    sortedKeyframes.length === 1
      ? [sortedKeyframes[0], { ...sortedKeyframes[0], frame: sortedKeyframes[0].frame + 1 }]
      : sortedKeyframes;
  const effectiveTimes =
    sortedKeyframes.length === 1 ? [0, 1 / fps] : times;

  const tracks: THREE.KeyframeTrack[] = [];

  rig.joints.forEach((joint, jointId) => {
    const nodeName = joint.object.name || joint.name;
    if (!nodeName) return;

    const posValues: number[] = [];
    const quatValues: number[] = [];
    let hasPositionChange = false;
    let hasRotationChange = false;

    const defPos = joint.defaultPosition;
    const defQuat = joint.defaultQuaternion;

    for (const kf of effectiveKfs) {
      const tr = kf.transforms[jointId];
      const p = tr ? tr.position : defPos;
      const q = tr ? tr.quaternion : defQuat;

      posValues.push(p[0], p[1], p[2]);
      quatValues.push(q[0], q[1], q[2], q[3]);

      if (
        Math.abs(p[0] - defPos[0]) > 1e-4 ||
        Math.abs(p[1] - defPos[1]) > 1e-4 ||
        Math.abs(p[2] - defPos[2]) > 1e-4
      ) {
        hasPositionChange = true;
      }
      if (
        Math.abs(q[0] - defQuat[0]) > 1e-4 ||
        Math.abs(q[1] - defQuat[1]) > 1e-4 ||
        Math.abs(q[2] - defQuat[2]) > 1e-4 ||
        Math.abs(q[3] - defQuat[3]) > 1e-4
      ) {
        hasRotationChange = true;
      }
    }

    if (hasPositionChange || joint.isRoot) {
      tracks.push(
        new THREE.VectorKeyframeTrack(`${nodeName}.position`, effectiveTimes, posValues)
      );
    }
    if (hasRotationChange || joint.isRoot) {
      tracks.push(
        new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, effectiveTimes, quatValues)
      );
    }
  });

  const cleanName = clip.name.replace(/\s*\(\d+f\)\s*$/, '').trim() || 'Animation';
  const duration = effectiveTimes.length > 0 ? effectiveTimes[effectiveTimes.length - 1] : 0;

  return new THREE.AnimationClip(cleanName, duration, tracks);
}

/**
 * Exports the loaded rig + specified AnimationClipData[] into a binary `.glb` ArrayBuffer,
 * cleanly stripping temporary editor joint-handle spheres during export.
 */
export async function exportAnimatedGlbBuffer(
  rig: LoadedRig,
  clipsToExport: AnimationClipData[],
  currentClip: AnimationClipData,
  currentFrame: number
): Promise<{ buffer: ArrayBuffer; clipNames: string[] }> {
  const savedPose = captureCurrentPose(rig);

  // Temporarily detach editor-only joint handle spheres so the exported GLB is clean
  const detachedHandles: Array<{ parent: THREE.Object3D; child: THREE.Object3D }> = [];
  rig.rootObject.traverse((obj) => {
    if (obj.userData.isJointHandle && obj.parent) {
      detachedHandles.push({ parent: obj.parent, child: obj });
    }
  });

  for (const { parent, child } of detachedHandles) {
    parent.remove(child);
  }

  try {
    // Reset rig to clean bind pose before exporting mesh/skeleton
    resetRigToDefaultPose(rig);
    rig.rootObject.updateMatrixWorld(true);

    const threeClips = clipsToExport
      .filter((c) => c.keyframes.length > 0)
      .map((c) => buildThreeAnimationClip(rig, c));

    const exporter = new GLTFExporter();
    const result = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        rig.rootObject,
        (output) => {
          if (output instanceof ArrayBuffer) {
            resolve(output);
          } else {
            const encoded = new TextEncoder().encode(JSON.stringify(output));
            resolve(encoded.buffer);
          }
        },
        (err) => reject(err),
        {
          binary: true,
          animations: threeClips,
          onlyVisible: true,
        }
      );
    });

    return {
      buffer: result,
      clipNames: threeClips.map((c) => c.name),
    };
  } finally {
    // Re-attach editor joint handle spheres
    for (const { parent, child } of detachedHandles) {
      parent.add(child);
    }

    // Restore pose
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
    if (currentClip.keyframes.length > 0) {
      applyPoseAtFrame(rig, currentClip, currentFrame);
    }
    rig.rootObject.updateMatrixWorld(true);
  }
}

export function triggerGlbDownload(buffer: ArrayBuffer, filename: string): void {
  const safeName = filename.endsWith('.glb') ? filename : `${filename}.glb`;
  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.click();
  URL.revokeObjectURL(url);
}
