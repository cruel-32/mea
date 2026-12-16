import * as THREE from 'three';
import { JointMeta, LoadedRig } from '../types/animation';

interface BoneSpec {
  id: string;
  name: string;
  parentId: string | null;
  offset: [number, number, number];
  mass: number;
  isRoot?: boolean;
  isFoot?: boolean;
  limbToParent?: {
    radiusTop: number;
    radiusBottom: number;
    color?: number;
  };
  customMesh?: 'pelvis' | 'chest' | 'head' | 'foot';
}

const HUMANOID_SPECS: BoneSpec[] = [
  { id: 'hips', name: 'Hips (Root)', parentId: null, offset: [0, 0.96, 0], mass: 12.0, isRoot: true, customMesh: 'pelvis' },
  { id: 'spine', name: 'Spine', parentId: 'hips', offset: [0, 0.16, 0], mass: 10.0, limbToParent: { radiusTop: 0.085, radiusBottom: 0.095 } },
  { id: 'chest', name: 'Chest', parentId: 'spine', offset: [0, 0.22, 0], mass: 14.0, customMesh: 'chest', limbToParent: { radiusTop: 0.11, radiusBottom: 0.09 } },
  { id: 'neck', name: 'Neck', parentId: 'chest', offset: [0, 0.2, 0], mass: 1.8, limbToParent: { radiusTop: 0.045, radiusBottom: 0.055 } },
  { id: 'head', name: 'Head', parentId: 'neck', offset: [0, 0.14, 0], mass: 4.5, customMesh: 'head' },

  // Left Arm
  { id: 'leftShoulder', name: 'L_Shoulder', parentId: 'chest', offset: [0.19, 0.14, 0], mass: 1.5, limbToParent: { radiusTop: 0.04, radiusBottom: 0.045 } },
  { id: 'leftUpperArm', name: 'L_UpperArm', parentId: 'leftShoulder', offset: [0.06, -0.02, 0], mass: 2.2 },
  { id: 'leftForearm', name: 'L_Forearm', parentId: 'leftUpperArm', offset: [0.28, 0, 0], mass: 1.5, limbToParent: { radiusTop: 0.042, radiusBottom: 0.048 } },
  { id: 'leftHand', name: 'L_Hand', parentId: 'leftForearm', offset: [0.25, 0, 0], mass: 0.6, limbToParent: { radiusTop: 0.032, radiusBottom: 0.04 } },

  // Right Arm
  { id: 'rightShoulder', name: 'R_Shoulder', parentId: 'chest', offset: [-0.19, 0.14, 0], mass: 1.5, limbToParent: { radiusTop: 0.04, radiusBottom: 0.045 } },
  { id: 'rightUpperArm', name: 'R_UpperArm', parentId: 'rightShoulder', offset: [-0.06, -0.02, 0], mass: 2.2 },
  { id: 'rightForearm', name: 'R_Forearm', parentId: 'rightUpperArm', offset: [-0.28, 0, 0], mass: 1.5, limbToParent: { radiusTop: 0.042, radiusBottom: 0.048 } },
  { id: 'rightHand', name: 'R_Hand', parentId: 'rightForearm', offset: [-0.25, 0, 0], mass: 0.6, limbToParent: { radiusTop: 0.032, radiusBottom: 0.04 } },

  // Left Leg
  { id: 'leftThigh', name: 'L_Thigh', parentId: 'hips', offset: [0.11, -0.06, 0], mass: 7.5 },
  { id: 'leftShin', name: 'L_Shin', parentId: 'leftThigh', offset: [0, -0.43, 0], mass: 4.2, limbToParent: { radiusTop: 0.055, radiusBottom: 0.072 } },
  { id: 'leftFoot', name: 'L_Foot', parentId: 'leftShin', offset: [0, -0.42, 0], mass: 1.3, isFoot: true, customMesh: 'foot', limbToParent: { radiusTop: 0.042, radiusBottom: 0.052 } },

  // Right Leg
  { id: 'rightThigh', name: 'R_Thigh', parentId: 'hips', offset: [-0.11, -0.06, 0], mass: 7.5 },
  { id: 'rightShin', name: 'R_Shin', parentId: 'rightThigh', offset: [0, -0.43, 0], mass: 4.2, limbToParent: { radiusTop: 0.055, radiusBottom: 0.072 } },
  { id: 'rightFoot', name: 'R_Foot', parentId: 'rightShin', offset: [0, -0.42, 0], mass: 1.3, isFoot: true, customMesh: 'foot', limbToParent: { radiusTop: 0.042, radiusBottom: 0.052 } },
];

export function createBuiltinHumanoidRig(): LoadedRig {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'MEA_Humanoid_Mannequin';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b4252,
    roughness: 0.45,
    metalness: 0.25,
  });

  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0x4c566a,
    roughness: 0.4,
    metalness: 0.3,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.5,
    roughness: 0.25,
    metalness: 0.6,
  });

  const joints = new Map<string, JointMeta>();
  const jointOrder: string[] = [];
  const pickableMeshes: THREE.Object3D[] = [];

  for (const spec of HUMANOID_SPECS) {
    const jointObj = new THREE.Group();
    jointObj.name = spec.name;
    jointObj.position.set(spec.offset[0], spec.offset[1], spec.offset[2]);
    jointObj.userData.jointId = spec.id;

    // Joint sphere handle
    const sphereRadius = spec.isRoot ? 0.055 : spec.id === 'head' ? 0.035 : 0.038;
    const sphereGeo = new THREE.SphereGeometry(sphereRadius, 16, 16);
    const sphereMesh = new THREE.Mesh(sphereGeo, jointMat.clone());
    sphereMesh.castShadow = true;
    sphereMesh.userData.jointId = spec.id;
    sphereMesh.userData.isJointHandle = true;
    jointObj.add(sphereMesh);
    pickableMeshes.push(sphereMesh);

    // Custom body part shapes
    if (spec.customMesh === 'pelvis') {
      const geo = new THREE.BoxGeometry(0.26, 0.14, 0.16);
      const mesh = new THREE.Mesh(geo, torsoMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.jointId = spec.id;
      jointObj.add(mesh);
      pickableMeshes.push(mesh);
    } else if (spec.customMesh === 'chest') {
      const geo = new THREE.BoxGeometry(0.32, 0.24, 0.18);
      const mesh = new THREE.Mesh(geo, torsoMat);
      mesh.position.set(0, 0.06, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.jointId = spec.id;
      jointObj.add(mesh);
      pickableMeshes.push(mesh);
    } else if (spec.customMesh === 'head') {
      const geo = new THREE.SphereGeometry(0.11, 20, 20);
      const mesh = new THREE.Mesh(geo, torsoMat);
      mesh.scale.set(0.88, 1.05, 0.95);
      mesh.position.set(0, 0.04, 0.01);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.jointId = spec.id;
      jointObj.add(mesh);
      pickableMeshes.push(mesh);

      // Visor to clearly indicate forward (+Z) direction
      const visorGeo = new THREE.BoxGeometry(0.13, 0.035, 0.04);
      const visorMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      });
      const visor = new THREE.Mesh(visorGeo, visorMat);
      visor.position.set(0, 0.05, 0.095);
      visor.userData.jointId = spec.id;
      jointObj.add(visor);
      pickableMeshes.push(visor);
    } else if (spec.customMesh === 'foot') {
      const geo = new THREE.BoxGeometry(0.095, 0.055, 0.21);
      const mesh = new THREE.Mesh(geo, bodyMat);
      mesh.position.set(0, -0.025, 0.055);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.jointId = spec.id;
      jointObj.add(mesh);
      pickableMeshes.push(mesh);
    }

    if (spec.parentId) {
      const parentMeta = joints.get(spec.parentId);
      if (parentMeta) {
        parentMeta.object.add(jointObj);
        parentMeta.childrenIds.push(spec.id);

        // Create connecting limb cylinder on the parent pointing toward this child
        if (spec.limbToParent) {
          const dir = new THREE.Vector3(spec.offset[0], spec.offset[1], spec.offset[2]);
          const len = dir.length();
          if (len > 0.01) {
            const cylGeo = new THREE.CylinderGeometry(
              spec.limbToParent.radiusTop,
              spec.limbToParent.radiusBottom,
              len,
              12
            );
            const limbMesh = new THREE.Mesh(cylGeo, bodyMat);
            limbMesh.position.copy(dir).multiplyScalar(0.5);
            limbMesh.quaternion.setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              dir.clone().normalize()
            );
            limbMesh.castShadow = true;
            limbMesh.receiveShadow = true;
            limbMesh.userData.jointId = spec.parentId;
            parentMeta.object.add(limbMesh);
            pickableMeshes.push(limbMesh);
          }
        }
      }
    } else {
      rootGroup.add(jointObj);
    }

    const meta: JointMeta = {
      id: spec.id,
      name: spec.name,
      parentId: spec.parentId,
      childrenIds: [],
      mass: spec.mass,
      isRoot: spec.isRoot,
      isFoot: spec.isFoot,
      object: jointObj,
      defaultPosition: [spec.offset[0], spec.offset[1], spec.offset[2]],
      defaultQuaternion: [0, 0, 0, 1],
    };

    joints.set(spec.id, meta);
    jointOrder.push(spec.id);
  }

  rootGroup.updateMatrixWorld(true);

  return {
    id: 'builtin-humanoid',
    name: 'MEA Articulated Humanoid',
    source: 'builtin',
    rootObject: rootGroup,
    joints,
    jointOrder,
    rootJointId: 'hips',
    pickableMeshes,
  };
}
