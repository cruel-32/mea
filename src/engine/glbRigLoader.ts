import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AnimationClipData, JointMeta, Keyframe, LoadedRig } from '../types/animation';
import { captureCurrentPose, resetRigToDefaultPose } from './animationEngine';

function inferBoneInfo(name: string): {
  mass: number;
  isFoot: boolean;
  isRoot: boolean;
  isMinor: boolean;
} {
  const n = name.toLowerCase();
  if (
    n.includes('twist') ||
    n.includes('sharebone') ||
    n.includes('finger') ||
    n.includes('thumb') ||
    n.includes('index') ||
    n.includes('middle') ||
    n.includes('ring') ||
    n.includes('little') ||
    n.includes('pinky') ||
    n.includes('eye') ||
    n.includes('jaw') ||
    n.includes('hair')
  ) {
    return { mass: 0.06, isFoot: false, isRoot: false, isMinor: true };
  }
  if (n.includes('hips') || n.includes('pelvis') || n === 'root') {
    return { mass: 12.0, isFoot: false, isRoot: true, isMinor: false };
  }
  if (n.includes('upperchest') || n.includes('chest') || n.includes('spine2')) {
    return { mass: 14.0, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('spine')) {
    return { mass: 9.0, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('head')) {
    return { mass: 4.5, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('neck')) {
    return { mass: 1.8, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('thigh') || n.includes('upleg') || n.includes('upperleg')) {
    return { mass: 7.5, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('shin') || n.includes('calf') || n.includes('lowerleg')) {
    return { mass: 4.2, isFoot: false, isRoot: false, isMinor: false };
  }
  if ((n.includes('foot') || n.includes('ankle')) && !n.includes('toe')) {
    return { mass: 1.3, isFoot: true, isRoot: false, isMinor: false };
  }
  if (n.includes('toe')) {
    return { mass: 0.25, isFoot: false, isRoot: false, isMinor: true };
  }
  if (n.includes('upperarm') || (n.includes('arm') && !n.includes('fore') && !n.includes('lower'))) {
    return { mass: 2.2, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('forearm') || n.includes('lowerarm')) {
    return { mass: 1.5, isFoot: false, isRoot: false, isMinor: false };
  }
  if (n.includes('hand') || n.includes('wrist')) {
    return { mass: 0.6, isFoot: false, isRoot: false, isMinor: false };
  }
  return { mass: 0.8, isFoot: false, isRoot: false, isMinor: false };
}

async function parseGlbArrayBuffer(
  arrayBuffer: ArrayBuffer,
  displayName: string
): Promise<LoadedRig> {
  const loader = new GLTFLoader();

  const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
    (resolve, reject) => {
      loader.parse(arrayBuffer, '', resolve, reject);
    }
  );

  const wrapper = new THREE.Group();
  wrapper.name = displayName.replace(/\.(glb|gltf)$/i, '');
  const modelScene = gltf.scene;
  wrapper.add(modelScene);

  // Normalize height to ~1.75m and place on y=0 ground plane
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelScene);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 0.0001 && (maxDim > 3.0 || maxDim < 0.5)) {
    const scale = 1.75 / maxDim;
    modelScene.scale.multiplyScalar(scale);
  }
  wrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(modelScene);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  modelScene.position.x -= center.x;
  modelScene.position.z -= center.z;
  modelScene.position.y -= scaledBox.min.y;

  // Enable shadows on meshes
  modelScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Collect bones (prefer THREE.Bone hierarchy; fallback to top transform nodes)
  const boneObjects: THREE.Object3D[] = [];
  modelScene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneObjects.push(obj);
    }
  });

  const targetNodes =
    boneObjects.length > 0
      ? boneObjects
      : modelScene.children.length > 0
        ? [modelScene, ...modelScene.children]
        : [modelScene];

  const joints = new Map<string, JointMeta>();
  const jointOrder: string[] = [];
  const objToId = new Map<THREE.Object3D, string>();
  const pickableMeshes: THREE.Object3D[] = [];

  const handleMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    transparent: true,
    opacity: 0.72,
  });

  const minorHandleMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    transparent: true,
    opacity: 0.3,
  });

  const invScale = modelScene.scale.x > 0.0001 ? 1 / modelScene.scale.x : 1;

  targetNodes.forEach((obj, idx) => {
    const baseName = obj.name || `Joint_${idx}`;
    const id = `glb_${idx}_${baseName.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    objToId.set(obj, id);
  });

  let detectedRootId: string | null = null;
  let namedPelvisId: string | null = null;

  targetNodes.forEach((obj) => {
    const id = objToId.get(obj)!;
    const parentId = obj.parent && objToId.has(obj.parent) ? objToId.get(obj.parent)! : null;
    const { mass, isFoot, isRoot, isMinor } = inferBoneInfo(obj.name || id);

    if (!parentId && !detectedRootId) {
      detectedRootId = id;
    }
    if (isRoot && !namedPelvisId) {
      namedPelvisId = id;
    }

    // Add X-ray pickable joint gizmo sphere (smaller for twist/finger bones to avoid visual clutter)
    const radius = (isMinor ? 0.009 : isRoot ? 0.032 : 0.02) * invScale;
    const sphereGeo = new THREE.SphereGeometry(radius, 10, 10);
    const handle = new THREE.Mesh(
      sphereGeo,
      (isMinor ? minorHandleMat : handleMat).clone()
    );
    handle.renderOrder = 999;
    handle.userData.jointId = id;
    handle.userData.isJointHandle = true;
    obj.add(handle);
    pickableMeshes.push(handle);

    const meta: JointMeta = {
      id,
      name: obj.name || id,
      parentId,
      childrenIds: [],
      mass,
      isRoot: !parentId || isRoot,
      isFoot,
      object: obj,
      defaultPosition: [obj.position.x, obj.position.y, obj.position.z],
      defaultQuaternion: [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w],
    };

    joints.set(id, meta);
    jointOrder.push(id);
  });

  joints.forEach((meta) => {
    if (meta.parentId && joints.has(meta.parentId)) {
      joints.get(meta.parentId)!.childrenIds.push(meta.id);
    }
  });

  const rootJointId = namedPelvisId || detectedRootId || jointOrder[0];
  wrapper.updateMatrixWorld(true);

  const rig: LoadedRig = {
    id: `glb-${Date.now()}`,
    name: wrapper.name,
    source: 'glb',
    rootObject: wrapper,
    joints,
    jointOrder,
    rootJointId,
    pickableMeshes,
    embeddedClips: [],
  };

  // Extract embedded GLB animations (e.g. goblin.glb's 8 clips) into editable Keyframe clips
  if (gltf.animations && gltf.animations.length > 0) {
    const mixer = new THREE.AnimationMixer(modelScene);
    const sampleFps = 30;
    const extracted: AnimationClipData[] = [];

    for (const animClip of gltf.animations) {
      resetRigToDefaultPose(rig);
      const duration = Math.max(0.05, animClip.duration);
      const totalFrames = Math.max(1, Math.min(240, Math.round(duration * sampleFps)));
      const action = mixer.clipAction(animClip);
      action.reset();
      action.play();

      const keyframes: Keyframe[] = [];
      for (let f = 0; f <= totalFrames; f++) {
        const time = (f / totalFrames) * duration;
        mixer.setTime(time);
        wrapper.updateMatrixWorld(true);
        keyframes.push({
          frame: f,
          transforms: captureCurrentPose(rig),
        });
      }

      action.stop();
      mixer.uncacheAction(animClip);

      extracted.push({
        name: animClip.name || `Clip ${extracted.length + 1}`,
        fps: sampleFps,
        totalFrames,
        interpolation: 'linear',
        keyframes,
      });
    }

    resetRigToDefaultPose(rig);
    rig.embeddedClips = extracted;
  }

  return rig;
}

export async function loadGlbRigFromFile(file: File): Promise<LoadedRig> {
  const arrayBuffer = await file.arrayBuffer();
  return parseGlbArrayBuffer(arrayBuffer, file.name);
}

export async function loadGlbRigFromUrl(url: string, displayName: string): Promise<LoadedRig> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading ${displayName}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return parseGlbArrayBuffer(arrayBuffer, displayName);
}
