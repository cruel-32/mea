import * as THREE from 'three';

export type TransformMode = 'rotate' | 'translate';
export type TransformSpace = 'local' | 'world';
export type InterpolationMode = 'linear' | 'easeInOut' | 'smooth';
export type BalanceStatus = 'balanced' | 'unbalanced' | 'airborne';

export interface JointMeta {
  id: string;
  name: string;
  parentId: string | null;
  childrenIds: string[];
  mass: number;
  isRoot?: boolean;
  isFoot?: boolean;
  object: THREE.Object3D;
  defaultPosition: [number, number, number];
  defaultQuaternion: [number, number, number, number];
}

export interface JointTransformData {
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

export interface Keyframe {
  frame: number;
  transforms: Record<string, JointTransformData>;
}

export interface AnimationClipData {
  name: string;
  fps: number;
  totalFrames: number;
  interpolation: InterpolationMode;
  keyframes: Keyframe[];
}

export interface PhysicsSettings {
  showCoM: boolean;
  showGroundProjection: boolean;
  showSupportPolygon: boolean;
  showTrajectory: boolean;
  showBallisticGuide: boolean;
  showGhost: boolean;
  showVelocityVector: boolean;
  gravity: number; // m/s^2, default 9.81
  groundContactThreshold: number; // meters
}

export interface PhysicsMetrics {
  com: [number, number, number];
  groundProjection: [number, number, number];
  totalMass: number;
  balanceStatus: BalanceStatus;
  supportPolygon: [number, number][]; // XZ points
  groundedFeetCount: number;
  distanceToSupportCenter: number;
}

export interface LoadedRig {
  id: string;
  name: string;
  source: 'builtin' | 'glb';
  sampleId?: string;
  rootObject: THREE.Object3D;
  joints: Map<string, JointMeta>;
  jointOrder: string[];
  rootJointId: string;
  pickableMeshes: THREE.Object3D[];
  embeddedClips?: AnimationClipData[];
}
