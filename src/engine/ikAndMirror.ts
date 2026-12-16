import * as THREE from 'three';
import {
  AnimationClipData,
  JointMeta,
  JointTransformData,
  Keyframe,
  LoadedRig,
} from '../types/animation';

export type LimbPreset = 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';

function findJointByMatchers(rig: LoadedRig, matchers: string[]): JointMeta | null {
  for (const m of matchers) {
    const lower = m.toLowerCase();
    for (const j of rig.joints.values()) {
      if (j.name.toLowerCase() === lower || j.id.toLowerCase() === lower) return j;
    }
  }
  for (const m of matchers) {
    const lower = m.toLowerCase();
    for (const j of rig.joints.values()) {
      if (j.name.toLowerCase().includes(lower)) return j;
    }
  }
  return null;
}

function resolveEffectorChain(
  rig: LoadedRig,
  targetSpec: string
): { effector: JointMeta; chain: JointMeta[] } | null {
  const key = targetSpec.toLowerCase().replace(/[^a-z0-9]/g, '');
  let effector: JointMeta | null = null;

  if (key === 'leftarm' || key === 'lefthand') {
    effector = findJointByMatchers(rig, ['J_Bip_L_Hand', 'LeftHand', 'L_Hand', 'leftHand']);
  } else if (key === 'rightarm' || key === 'righthand') {
    effector = findJointByMatchers(rig, ['J_Bip_R_Hand', 'RightHand', 'R_Hand', 'rightHand']);
  } else if (key === 'leftleg' || key === 'leftfoot') {
    effector = findJointByMatchers(rig, ['J_Bip_L_Foot', 'LeftFoot', 'L_Foot', 'leftFoot']);
  } else if (key === 'rightleg' || key === 'rightfoot') {
    effector = findJointByMatchers(rig, ['J_Bip_R_Foot', 'RightFoot', 'R_Foot', 'rightFoot']);
  } else {
    effector = findJointByMatchers(rig, [targetSpec]);
  }

  if (!effector) return null;

  // Walk up 2 non-twist/non-share structural parents for a clean 2-bone IK chain
  const chain: JointMeta[] = [];
  let cursor: JointMeta | null = effector;
  while (cursor && cursor.parentId && chain.length < 2) {
    const parent: JointMeta | null = rig.joints.get(cursor.parentId) ?? null;
    if (!parent) break;
    const pname = parent.name.toLowerCase();
    if (!pname.includes('twist') && !pname.includes('sharebone')) {
      chain.push(parent);
    }
    cursor = parent;
  }

  if (chain.length === 0) return null;
  return { effector, chain };
}

/**
 * Iterative world-space CCD 2-Bone IK solver.
 * Moves the hand/foot end-effector to reach targetWorld {x, y, z}.
 */
export function solveLimbIK(
  rig: LoadedRig,
  limbOrBone: string,
  target: { x: number; y: number; z: number },
  iterations = 18
): {
  effector: string;
  solvedBones: string[];
  finalPosition: [number, number, number];
  distanceError: number;
} {
  const resolved = resolveEffectorChain(rig, limbOrBone);
  if (!resolved) {
    throw new Error(`Could not resolve IK chain for "${limbOrBone}"`);
  }

  const { effector, chain } = resolved;
  const targetVec = new THREE.Vector3(target.x, target.y, target.z);
  const jointPos = new THREE.Vector3();
  const effPos = new THREE.Vector3();
  const toEff = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  const deltaWorldQ = new THREE.Quaternion();
  const parentWorldQ = new THREE.Quaternion();
  const curWorldQ = new THREE.Quaternion();

  rig.rootObject.updateMatrixWorld(true);

  for (let iter = 0; iter < iterations; iter++) {
    effector.object.getWorldPosition(effPos);
    if (effPos.distanceTo(targetVec) < 0.005) break;

    for (const bone of chain) {
      bone.object.getWorldPosition(jointPos);
      effector.object.getWorldPosition(effPos);

      toEff.subVectors(effPos, jointPos);
      toTarget.subVectors(targetVec, jointPos);
      if (toEff.lengthSq() < 1e-6 || toTarget.lengthSq() < 1e-6) continue;

      toEff.normalize();
      toTarget.normalize();

      deltaWorldQ.setFromUnitVectors(toEff, toTarget);

      // Convert world delta rotation into bone's local quaternion space
      bone.object.getWorldQuaternion(curWorldQ);
      curWorldQ.premultiply(deltaWorldQ);

      if (bone.object.parent) {
        bone.object.parent.getWorldQuaternion(parentWorldQ);
        bone.object.quaternion.copy(parentWorldQ.invert().multiply(curWorldQ)).normalize();
      } else {
        bone.object.quaternion.copy(curWorldQ).normalize();
      }

      rig.rootObject.updateMatrixWorld(true);
    }
  }

  effector.object.getWorldPosition(effPos);
  const distErr = effPos.distanceTo(targetVec);

  return {
    effector: effector.name,
    solvedBones: chain.map((b) => b.name),
    finalPosition: [
      Number(effPos.x.toFixed(3)),
      Number(effPos.y.toFixed(3)),
      Number(effPos.z.toFixed(3)),
    ],
    distanceError: Number(distErr.toFixed(4)),
  };
}

function findMirroredName(name: string): string | null {
  const swaps: Array<[RegExp, string]> = [
    [/_L_/, '_R_'],
    [/_R_/, '_L_'],
    [/^L_/, 'R_'],
    [/^R_/, 'L_'],
    [/Left/, 'Right'],
    [/Right/, 'Left'],
    [/left/, 'right'],
    [/right/, 'left'],
  ];
  for (const [regex, repl] of swaps) {
    if (regex.test(name)) {
      return name.replace(regex, repl);
    }
  }
  return null;
}

function mirrorSingleTransform(t: JointTransformData, isRoot: boolean): JointTransformData {
  return {
    position: isRoot ? [-t.position[0], t.position[1], t.position[2]] : [...t.position],
    // Mirror across YZ plane (flip X): quaternion (x, -y, -z, w)
    quaternion: [t.quaternion[0], -t.quaternion[1], -t.quaternion[2], t.quaternion[3]],
  };
}

/**
 * Mirrors an entire animation clip (or a single frame) left-to-right.
 */
export function mirrorAnimationClip(
  rig: LoadedRig,
  clip: AnimationClipData,
  frameOnly?: number
): { mirroredClip: AnimationClipData; swappedPairs: number } {
  const nameToId = new Map<string, string>();
  rig.joints.forEach((j) => nameToId.set(j.name, j.id));

  const mirrorIdMap = new Map<string, string>();
  let swappedPairs = 0;
  rig.joints.forEach((j) => {
    const mName = findMirroredName(j.name);
    if (mName && nameToId.has(mName)) {
      mirrorIdMap.set(j.id, nameToId.get(mName)!);
      swappedPairs++;
    } else {
      mirrorIdMap.set(j.id, j.id);
    }
  });

  const transformKf = (kf: Keyframe): Keyframe => {
    const nextTransforms: Record<string, JointTransformData> = {};
    rig.joints.forEach((joint, id) => {
      const sourceId = mirrorIdMap.get(id) ?? id;
      const src = kf.transforms[sourceId];
      if (!src) return;
      nextTransforms[id] = mirrorSingleTransform(src, Boolean(joint.isRoot));
    });
    return { frame: kf.frame, transforms: nextTransforms };
  };

  const nextKeyframes = clip.keyframes.map((kf) => {
    if (typeof frameOnly === 'number' && kf.frame !== Math.round(frameOnly)) {
      return kf;
    }
    return transformKf(kf);
  });

  return {
    mirroredClip: {
      ...clip,
      name: clip.name.includes('(Mirrored)') ? clip.name : `${clip.name} (Mirrored)`,
      keyframes: nextKeyframes,
    },
    swappedPairs: Math.floor(swappedPairs / 2),
  };
}

/**
 * Exports the rig skeleton and active animation clip as a portable FBX 7.4 ASCII file.
 */
export function buildAsciiFbx(rig: LoadedRig, clip: AnimationClipData): string {
  const FBX_SECOND = 46186158000n;
  const fps = Math.max(1, clip.fps);
  const kfs = [...clip.keyframes].sort((a, b) => a.frame - b.frame);
  const stopFrame = kfs.length > 0 ? kfs[kfs.length - 1].frame : clip.totalFrames;
  const stopTime = (BigInt(stopFrame) * FBX_SECOND) / BigInt(fps);

  const lines: string[] = [];
  lines.push('; FBX 7.4.0 project file');
  lines.push('; Exported by MEA Studio');
  lines.push('FBXHeaderExtension:  {');
  lines.push('  FBXHeaderVersion: 1003');
  lines.push('  FBXVersion: 7400');
  lines.push('  Creator: "MEA Studio"');
  lines.push('}');
  lines.push('GlobalSettings:  {');
  lines.push('  Version: 1000');
  lines.push('  Properties70:  {');
  lines.push('    P: "UpAxis", "int", "Integer", "",1');
  lines.push('    P: "FrontAxis", "int", "Integer", "",2');
  lines.push('    P: "CoordAxis", "int", "Integer", "",0');
  lines.push('    P: "UnitScaleFactor", "double", "Number", "",100');
  lines.push('  }');
  lines.push('}');

  let nextId = 100000;
  const jointFbxIds = new Map<string, number>();
  const connections: string[] = [];

  lines.push('Objects:  {');

  // AnimationStack & AnimationLayer
  const stackId = nextId++;
  const layerId = nextId++;
  lines.push(`  AnimationStack: ${stackId}, "AnimStack::${clip.name}", "" {`);
  lines.push('    Properties70:  {');
  lines.push(`      P: "LocalStop", "KTime", "Time", "",${stopTime.toString()}`);
  lines.push(`      P: "ReferenceStop", "KTime", "Time", "",${stopTime.toString()}`);
  lines.push('    }');
  lines.push('  }');
  lines.push(`  AnimationLayer: ${layerId}, "AnimLayer::BaseLayer", "" {`);
  lines.push('  }');
  connections.push(`  C: "OO",${layerId},${stackId}`);

  // Skeleton LimbNode models
  rig.joints.forEach((joint, id) => {
    const modelId = nextId++;
    const attrId = nextId++;
    jointFbxIds.set(id, modelId);

    const p = joint.defaultPosition;
    lines.push(`  NodeAttribute: ${attrId}, "NodeAttribute::${joint.name}", "LimbNode" {`);
    lines.push('    TypeFlags: "Skeleton"');
    lines.push('  }');
    lines.push(`  Model: ${modelId}, "Model::${joint.name}", "LimbNode" {`);
    lines.push('    Version: 232');
    lines.push('    Properties70:  {');
    lines.push(`      P: "Lcl Translation", "Lcl Translation", "", "A",${(p[0] * 100).toFixed(4)},${(p[1] * 100).toFixed(4)},${(p[2] * 100).toFixed(4)}`);
    lines.push('      P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0');
    lines.push('    }');
    lines.push('  }');
    connections.push(`  C: "OO",${attrId},${modelId}`);
  });

  // Parent-child hierarchy connections
  rig.joints.forEach((joint, id) => {
    const childFbx = jointFbxIds.get(id)!;
    const parentFbx = joint.parentId && jointFbxIds.has(joint.parentId) ? jointFbxIds.get(joint.parentId)! : 0;
    connections.push(`  C: "OO",${childFbx},${parentFbx}`);
  });

  // Animation curves per bone
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler(0, 0, 0, 'XYZ');
  const timesStr = kfs.map((kf) => ((BigInt(kf.frame) * FBX_SECOND) / BigInt(fps)).toString()).join(',');

  if (kfs.length > 0) {
    rig.joints.forEach((joint, id) => {
      const modelId = jointFbxIds.get(id)!;
      const rotNodeId = nextId++;
      const rxCurveId = nextId++;
      const ryCurveId = nextId++;
      const rzCurveId = nextId++;

      const rxVals: string[] = [];
      const ryVals: string[] = [];
      const rzVals: string[] = [];

      for (const kf of kfs) {
        const tr = kf.transforms[id];
        const q = tr ? tr.quaternion : joint.defaultQuaternion;
        qTmp.set(q[0], q[1], q[2], q[3]);
        eTmp.setFromQuaternion(qTmp, 'XYZ');
        rxVals.push(THREE.MathUtils.radToDeg(eTmp.x).toFixed(4));
        ryVals.push(THREE.MathUtils.radToDeg(eTmp.y).toFixed(4));
        rzVals.push(THREE.MathUtils.radToDeg(eTmp.z).toFixed(4));
      }

      lines.push(`  AnimationCurveNode: ${rotNodeId}, "AnimCurveNode::R", "" {`);
      lines.push('    Properties70:  { P: "d|X", "Number", "", "A",0  P: "d|Y", "Number", "", "A",0  P: "d|Z", "Number", "", "A",0 }');
      lines.push('  }');
      for (const [cid, vals, axis] of [
        [rxCurveId, rxVals, 'd|X'],
        [ryCurveId, ryVals, 'd|Y'],
        [rzCurveId, rzVals, 'd|Z'],
      ] as const) {
        lines.push(`  AnimationCurve: ${cid}, "AnimCurve::", "" {`);
        lines.push(`    KeyTime: *${kfs.length} { a: ${timesStr} }`);
        lines.push(`    KeyValueFloat: *${kfs.length} { a: ${vals.join(',')} }`);
        lines.push('  }');
        connections.push(`  C: "OP",${cid},${rotNodeId},"${axis}"`);
      }
      connections.push(`  C: "OO",${rotNodeId},${layerId}`);
      connections.push(`  C: "OP",${rotNodeId},${modelId},"Lcl Rotation"`);

      // Also export root translation curves
      if (joint.isRoot) {
        const posNodeId = nextId++;
        const pxCurveId = nextId++;
        const pyCurveId = nextId++;
        const pzCurveId = nextId++;
        const pxVals: string[] = [];
        const pyVals: string[] = [];
        const pzVals: string[] = [];

        for (const kf of kfs) {
          const tr = kf.transforms[id];
          const p = tr ? tr.position : joint.defaultPosition;
          pxVals.push((p[0] * 100).toFixed(4));
          pyVals.push((p[1] * 100).toFixed(4));
          pzVals.push((p[2] * 100).toFixed(4));
        }

        lines.push(`  AnimationCurveNode: ${posNodeId}, "AnimCurveNode::T", "" {`);
        lines.push('    Properties70:  { P: "d|X", "Number", "", "A",0  P: "d|Y", "Number", "", "A",0  P: "d|Z", "Number", "", "A",0 }');
        lines.push('  }');
        for (const [cid, vals, axis] of [
          [pxCurveId, pxVals, 'd|X'],
          [pyCurveId, pyVals, 'd|Y'],
          [pzCurveId, pzVals, 'd|Z'],
        ] as const) {
          lines.push(`  AnimationCurve: ${cid}, "AnimCurve::", "" {`);
          lines.push(`    KeyTime: *${kfs.length} { a: ${timesStr} }`);
          lines.push(`    KeyValueFloat: *${kfs.length} { a: ${vals.join(',')} }`);
          lines.push('  }');
          connections.push(`  C: "OP",${cid},${posNodeId},"${axis}"`);
        }
        connections.push(`  C: "OO",${posNodeId},${layerId}`);
        connections.push(`  C: "OP",${posNodeId},${modelId},"Lcl Translation"`);
      }
    });
  }

  lines.push('}');
  lines.push('Connections:  {');
  lines.push(...connections);
  lines.push('}');

  return lines.join('\n');
}

export function triggerTextDownload(content: string, filename: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
