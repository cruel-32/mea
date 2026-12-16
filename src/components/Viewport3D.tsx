import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  AnimationClipData,
  LoadedRig,
  PhysicsMetrics,
  PhysicsSettings,
  TransformMode,
  TransformSpace,
} from '../types/animation';
import {
  computeBallisticArc,
  computePhysicsMetrics,
  sampleComTrajectory,
} from '../engine/physicsEngine';
import { applyPoseAtFrame, captureCurrentPose } from '../engine/animationEngine';

export type CameraPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'perspective';

export interface CameraCommandOptions {
  preset?: CameraPreset;
  position?: { x: number; y: number; z: number };
  target?: { x: number; y: number; z: number };
  distance?: number;
}

export interface Viewport3DHandle {
  setCamera: (opts: CameraCommandOptions) => {
    position: [number, number, number];
    target: [number, number, number];
  };
  captureImage: (maxWidth?: number) => string;
}

interface Viewport3DProps {
  rig: LoadedRig | null;
  clip: AnimationClipData;
  currentFrame: number;
  selectedJointId: string | null;
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  physicsSettings: PhysicsSettings;
  poseVersion: number;
  onSelectJoint: (jointId: string | null) => void;
  onTransformChange: () => void;
  onTransformEnd: () => void;
  onPhysicsUpdate: (metrics: PhysicsMetrics) => void;
  onDropGlbFile: (file: File) => void;
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(({
  rig,
  clip,
  currentFrame,
  selectedJointId,
  transformMode,
  transformSpace,
  physicsSettings,
  poseVersion,
  onSelectJoint,
  onTransformChange,
  onTransformEnd,
  onPhysicsUpdate,
  onDropGlbFile,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const rigContainerRef = useRef<THREE.Group | null>(null);
  const overlayGroupRef = useRef<THREE.Group | null>(null);

  // Overlay object refs
  const comMarkerRef = useRef<THREE.Mesh | null>(null);
  const plumbLineRef = useRef<THREE.Line | null>(null);
  const groundRingRef = useRef<THREE.Mesh | null>(null);
  const supportPolyMeshRef = useRef<THREE.Mesh | null>(null);
  const supportPolyOutlineRef = useRef<THREE.LineLoop | null>(null);
  const trajectoryLineRef = useRef<THREE.Line | null>(null);
  const ballisticLineRef = useRef<THREE.Line | null>(null);
  const prevGhostLinesRef = useRef<THREE.LineSegments | null>(null);
  const nextGhostLinesRef = useRef<THREE.LineSegments | null>(null);
  const velocityArrowRef = useRef<THREE.ArrowHelper | null>(null);

  // Latest callbacks & props in refs for event listeners
  const rigRef = useRef<LoadedRig | null>(rig);
  rigRef.current = rig;
  const onSelectJointRef = useRef(onSelectJoint);
  onSelectJointRef.current = onSelectJoint;
  const onTransformChangeRef = useRef(onTransformChange);
  onTransformChangeRef.current = onTransformChange;
  const onTransformEndRef = useRef(onTransformEnd);
  onTransformEndRef.current = onTransformEnd;
  const onPhysicsUpdateRef = useRef(onPhysicsUpdate);
  onPhysicsUpdateRef.current = onPhysicsUpdate;
  const physicsSettingsRef = useRef(physicsSettings);
  physicsSettingsRef.current = physicsSettings;

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x13161c);
    scene.fog = new THREE.Fog(0x13161c, 12, 30);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.05,
      100
    );
    camera.position.set(2.8, 1.9, 3.6);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 3-point studio lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);

    // Ground plane & studio grid
    const groundGeo = new THREE.PlaneGeometry(40, 40);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.9,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(16, 32, 0x334155, 0x222733);
    grid.position.y = 0.001;
    scene.add(grid);

    const axes = new THREE.AxesHelper(0.6);
    axes.position.set(-2.5, 0.01, -2.5);
    scene.add(axes);

    // Rig container
    const rigContainer = new THREE.Group();
    scene.add(rigContainer);
    rigContainerRef.current = rigContainer;

    // Physics Overlay Group
    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);
    overlayGroupRef.current = overlayGroup;

    // CoM 3D Marker (Gold/Amber X-Ray Sphere)
    const comGeo = new THREE.SphereGeometry(0.068, 20, 20);
    const comMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    });
    const comMarker = new THREE.Mesh(comGeo, comMat);
    comMarker.renderOrder = 1000;
    overlayGroup.add(comMarker);
    comMarkerRef.current = comMarker;

    // CoM Plumb Line to Ground
    const plumbGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 0),
    ]);
    const plumbMat = new THREE.LineDashedMaterial({
      color: 0xf59e0b,
      dashSize: 0.06,
      gapSize: 0.04,
      transparent: true,
      opacity: 0.85,
    });
    const plumbLine = new THREE.Line(plumbGeo, plumbMat);
    plumbLine.computeLineDistances();
    overlayGroup.add(plumbLine);
    plumbLineRef.current = plumbLine;

    // Ground Projection Target Ring
    const ringGeo = new THREE.RingGeometry(0.055, 0.095, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const groundRing = new THREE.Mesh(ringGeo, ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.006;
    overlayGroup.add(groundRing);
    groundRingRef.current = groundRing;

    // Support Polygon Mesh + Outline
    const supportMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
    });
    const supportPolyMesh = new THREE.Mesh(new THREE.BufferGeometry(), supportMat);
    supportPolyMesh.position.y = 0.004;
    overlayGroup.add(supportPolyMesh);
    supportPolyMeshRef.current = supportPolyMesh;

    const supportOutlineMat = new THREE.LineBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.8,
    });
    const supportOutline = new THREE.LineLoop(new THREE.BufferGeometry(), supportOutlineMat);
    supportOutline.position.y = 0.005;
    overlayGroup.add(supportOutline);
    supportPolyOutlineRef.current = supportOutline;

    // CoM Trajectory Line (Cyan)
    const trajMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
    const trajLine = new THREE.Line(new THREE.BufferGeometry(), trajMat);
    overlayGroup.add(trajLine);
    trajectoryLineRef.current = trajLine;

    // Ideal Ballistic Gravity Arc Guide (Amber Dashed)
    const ballisticMat = new THREE.LineDashedMaterial({
      color: 0xfbbf24,
      dashSize: 0.08,
      gapSize: 0.05,
      transparent: true,
      opacity: 0.85,
    });
    const ballisticLine = new THREE.Line(new THREE.BufferGeometry(), ballisticMat);
    overlayGroup.add(ballisticLine);
    ballisticLineRef.current = ballisticLine;

    // Cascadeur-style Onion Skinning / Ghost Skeletons (Prev Key = Coral Red, Next Key = Cyan)
    const prevGhostMat = new THREE.LineBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });
    const prevGhost = new THREE.LineSegments(new THREE.BufferGeometry(), prevGhostMat);
    prevGhost.renderOrder = 995;
    overlayGroup.add(prevGhost);
    prevGhostLinesRef.current = prevGhost;

    const nextGhostMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });
    const nextGhost = new THREE.LineSegments(new THREE.BufferGeometry(), nextGhostMat);
    nextGhost.renderOrder = 995;
    overlayGroup.add(nextGhost);
    nextGhostLinesRef.current = nextGhost;

    // Cascadeur-style CoM Velocity / Momentum Vector Arrow
    const velArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 1, 0),
      0.4,
      0x10b981,
      0.11,
      0.06
    );
    velArrow.visible = false;
    overlayGroup.add(velArrow);
    velocityArrowRef.current = velArrow;

    // OrbitControls
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0.95, 0.45);
    orbit.update();
    orbitRef.current = orbit;

    // TransformControls
    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.75);
    scene.add(transform.getHelper());
    transformRef.current = transform;

    const handleDraggingChanged = (event: { value: unknown }) => {
      orbit.enabled = !event.value;
      if (!event.value) {
        onTransformEndRef.current();
      }
    };
    const handleObjectChange = () => {
      if (rigRef.current) {
        const metrics = computePhysicsMetrics(rigRef.current, physicsSettingsRef.current);
        updateLivePhysicsVisuals(metrics, physicsSettingsRef.current);
        onPhysicsUpdateRef.current(metrics);
      }
      onTransformChangeRef.current();
    };

    transform.addEventListener('dragging-changed', handleDraggingChanged);
    transform.addEventListener('objectChange', handleObjectChange);

    // Raycasting for joint selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 5) return; // was orbiting or dragging
      if (transform.dragging) return;

      const currentRig = rigRef.current;
      if (!currentRig) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(currentRig.pickableMeshes, false);
      if (hits.length > 0) {
        const jointId = hits[0].object.userData.jointId as string | undefined;
        if (jointId) {
          onSelectJointRef.current(jointId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Render loop
    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.removeEventListener('dragging-changed', handleDraggingChanged);
      transform.removeEventListener('objectChange', handleObjectChange);
      transform.dispose();
      orbit.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Helper to update live CoM, Plumb Line, Ground Ring, and Support Polygon
  const updateLivePhysicsVisuals = (
    metrics: PhysicsMetrics,
    settings: PhysicsSettings
  ) => {
    const comMarker = comMarkerRef.current;
    const plumbLine = plumbLineRef.current;
    const groundRing = groundRingRef.current;
    const supportMesh = supportPolyMeshRef.current;
    const supportOutline = supportPolyOutlineRef.current;

    if (comMarker) {
      comMarker.visible = settings.showCoM;
      comMarker.position.set(metrics.com[0], metrics.com[1], metrics.com[2]);
    }

    if (plumbLine) {
      plumbLine.visible = settings.showGroundProjection;
      plumbLine.geometry.dispose();
      plumbLine.geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(metrics.com[0], metrics.com[1], metrics.com[2]),
        new THREE.Vector3(
          metrics.groundProjection[0],
          metrics.groundProjection[1],
          metrics.groundProjection[2]
        ),
      ]);
      plumbLine.computeLineDistances();
    }

    if (groundRing) {
      groundRing.visible = settings.showGroundProjection;
      groundRing.position.set(metrics.groundProjection[0], 0.008, metrics.groundProjection[2]);
      const mat = groundRing.material as THREE.MeshBasicMaterial;
      if (metrics.balanceStatus === 'balanced') mat.color.setHex(0x22c55e);
      else if (metrics.balanceStatus === 'unbalanced') mat.color.setHex(0xef4444);
      else mat.color.setHex(0xf59e0b);
    }

    if (supportMesh && supportOutline) {
      const hasPoly = settings.showSupportPolygon && metrics.supportPolygon.length >= 3;
      supportMesh.visible = hasPoly;
      supportOutline.visible = hasPoly;

      if (hasPoly) {
        const pts3 = metrics.supportPolygon.map(([x, z]) => new THREE.Vector3(x, 0, z));
        // Fan triangulation for convex hull
        const positions: number[] = [];
        for (let i = 1; i < pts3.length - 1; i++) {
          positions.push(
            pts3[0].x, 0, pts3[0].z,
            pts3[i].x, 0, pts3[i].z,
            pts3[i + 1].x, 0, pts3[i + 1].z
          );
        }
        supportMesh.geometry.dispose();
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        supportMesh.geometry = geom;

        const meshMat = supportMesh.material as THREE.MeshBasicMaterial;
        const lineMat = supportOutline.material as THREE.LineBasicMaterial;
        const colorHex = metrics.balanceStatus === 'balanced' ? 0x22c55e : 0xef4444;
        meshMat.color.setHex(colorHex);
        lineMat.color.setHex(colorHex);

        supportOutline.geometry.dispose();
        supportOutline.geometry = new THREE.BufferGeometry().setFromPoints(pts3);
      }
    }
  };

  // Mount/swap rig into scene
  useEffect(() => {
    const rigContainer = rigContainerRef.current;
    const transform = transformRef.current;
    if (!rigContainer) return;

    if (transform) transform.detach();
    while (rigContainer.children.length > 0) {
      rigContainer.remove(rigContainer.children[0]);
    }
    if (rig) {
      rigContainer.add(rig.rootObject);
    }
  }, [rig]);

  // Attach TransformControls and highlight selected joint
  useEffect(() => {
    const transform = transformRef.current;
    if (!transform || !rig) return;

    // Reset handle highlight colors
    rig.pickableMeshes.forEach((mesh) => {
      if (mesh.userData.isJointHandle && (mesh as THREE.Mesh).isMesh) {
        const mat = (mesh as THREE.Mesh).material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
        if (mat && 'color' in mat) {
          const isSelected = mesh.userData.jointId === selectedJointId;
          mat.color.setHex(isSelected ? 0xf59e0b : 0x38bdf8);
        }
      }
    });

    if (selectedJointId && rig.joints.has(selectedJointId)) {
      const joint = rig.joints.get(selectedJointId)!;
      transform.attach(joint.object);
      transform.setMode(transformMode);
      transform.setSpace(transformSpace);
    } else {
      transform.detach();
    }
  }, [rig, selectedJointId, transformMode, transformSpace]);

  // Recompute live physics metrics whenever pose changes
  useEffect(() => {
    if (!rig) return;
    const metrics = computePhysicsMetrics(rig, physicsSettings);
    updateLivePhysicsVisuals(metrics, physicsSettings);
    onPhysicsUpdate(metrics);
  }, [rig, poseVersion, physicsSettings]);

  // Recompute CoM Trajectory & Ballistic Gravity Arc whenever keyframes or physics settings change
  useEffect(() => {
    const trajLine = trajectoryLineRef.current;
    const ballisticLine = ballisticLineRef.current;
    if (!rig || !trajLine || !ballisticLine) return;

    if (!physicsSettings.showTrajectory && !physicsSettings.showBallisticGuide) {
      trajLine.visible = false;
      ballisticLine.visible = false;
      return;
    }

    const { points, airborneFrames } = sampleComTrajectory(rig, clip, physicsSettings);

    trajLine.visible = physicsSettings.showTrajectory && points.length >= 2;
    if (trajLine.visible) {
      trajLine.geometry.dispose();
      trajLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
    }

    const showBallistic =
      physicsSettings.showBallisticGuide &&
      (airborneFrames.length >= 2 || clip.keyframes.length >= 2);
    ballisticLine.visible = showBallistic;

    if (showBallistic) {
      let startF = 0;
      let endF = clip.totalFrames;
      if (airborneFrames.length >= 2) {
        startF = Math.max(0, airborneFrames[0] - 1);
        endF = Math.min(clip.totalFrames, airborneFrames[airborneFrames.length - 1] + 1);
      } else {
        const sorted = [...clip.keyframes].sort((a, b) => a.frame - b.frame);
        startF = sorted[0].frame;
        endF = sorted[sorted.length - 1].frame;
      }

      if (endF - startF >= 2 && points[startF] && points[endF]) {
        const arc = computeBallisticArc(
          points[startF],
          points[endF],
          startF,
          endF,
          clip.fps,
          physicsSettings.gravity
        );
        ballisticLine.geometry.dispose();
        ballisticLine.geometry = new THREE.BufferGeometry().setFromPoints(arc);
        ballisticLine.computeLineDistances();
      } else {
        ballisticLine.visible = false;
      }
    }
  }, [rig, clip, physicsSettings]);

  useImperativeHandle(ref, () => ({
    setCamera(opts: CameraCommandOptions) {
      const camera = cameraRef.current;
      const orbit = orbitRef.current;
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      if (!camera || !orbit) {
        return { position: [0, 0, 0], target: [0, 0, 0] };
      }

      // Compute rig center for natural framing
      let cx = 0;
      let cy = 0.95;
      let cz = 0;
      if (rigRef.current) {
        rigRef.current.rootObject.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rigRef.current.rootObject);
        if (!box.isEmpty()) {
          const c = new THREE.Vector3();
          box.getCenter(c);
          cx = c.x;
          cy = Math.max(0.5, c.y);
          cz = c.z;
        }
      }

      const dist = typeof opts.distance === 'number' && opts.distance > 0.3 ? opts.distance : 3.2;
      const targetVec = opts.target
        ? new THREE.Vector3(opts.target.x, opts.target.y, opts.target.z)
        : new THREE.Vector3(cx, cy, cz);

      if (opts.position) {
        camera.position.set(opts.position.x, opts.position.y, opts.position.z);
      } else {
        switch (opts.preset) {
          case 'front':
            camera.position.set(targetVec.x, targetVec.y + 0.1, targetVec.z + dist);
            break;
          case 'back':
            camera.position.set(targetVec.x, targetVec.y + 0.1, targetVec.z - dist);
            break;
          case 'left':
            camera.position.set(targetVec.x - dist, targetVec.y + 0.1, targetVec.z);
            break;
          case 'right':
            camera.position.set(targetVec.x + dist, targetVec.y + 0.1, targetVec.z);
            break;
          case 'top':
            camera.position.set(targetVec.x, targetVec.y + dist * 1.15, targetVec.z + 0.01);
            break;
          case 'perspective':
          default:
            camera.position.set(targetVec.x + dist * 0.72, targetVec.y + dist * 0.32, targetVec.z + dist * 0.85);
            break;
        }
      }

      orbit.target.copy(targetVec);
      orbit.update();
      if (scene && renderer) {
        renderer.render(scene, camera);
      }

      return {
        position: [
          Number(camera.position.x.toFixed(3)),
          Number(camera.position.y.toFixed(3)),
          Number(camera.position.z.toFixed(3)),
        ],
        target: [
          Number(orbit.target.x.toFixed(3)),
          Number(orbit.target.y.toFixed(3)),
          Number(orbit.target.z.toFixed(3)),
        ],
      };
    },

    captureImage(maxWidth = 768) {
      const renderer = rendererRef.current;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (!renderer || !scene || !camera) return '';

      renderer.render(scene, camera);
      const srcCanvas = renderer.domElement;
      if (srcCanvas.width <= maxWidth) {
        return srcCanvas.toDataURL('image/png');
      }

      const scale = maxWidth / srcCanvas.width;
      const outW = Math.max(1, Math.round(srcCanvas.width * scale));
      const outH = Math.max(1, Math.round(srcCanvas.height * scale));
      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const ctx2d = tmp.getContext('2d');
      if (!ctx2d) return srcCanvas.toDataURL('image/png');
      ctx2d.drawImage(srcCanvas, 0, 0, outW, outH);
      return tmp.toDataURL('image/png');
    },
  }));

  // Recompute Ghost Skeletons (Prev / Next Keyframe Onion Skin) & CoM Velocity Vector
  useEffect(() => {
    const prevGhost = prevGhostLinesRef.current;
    const nextGhost = nextGhostLinesRef.current;
    const velArrow = velocityArrowRef.current;
    if (!rig || !prevGhost || !nextGhost || !velArrow) return;

    const wantGhost = physicsSettings.showGhost && clip.keyframes.length >= 2;
    const wantVel = physicsSettings.showVelocityVector && clip.keyframes.length >= 2;

    if (!wantGhost && !wantVel) {
      prevGhost.visible = false;
      nextGhost.visible = false;
      velArrow.visible = false;
      return;
    }

    const savedPose = captureCurrentPose(rig);
    const roundedF = Math.round(currentFrame);

    const buildSkeletonSegments = (): number[] => {
      const pts: number[] = [];
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      rig.rootObject.updateMatrixWorld(true);
      rig.joints.forEach((joint) => {
        if (!joint.parentId) return;
        const parent = rig.joints.get(joint.parentId);
        if (!parent) return;
        // Skip minor finger/twist bones to keep ghost silhouette clean
        if (joint.mass < 0.15) return;
        parent.object.getWorldPosition(a);
        joint.object.getWorldPosition(b);
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      });
      return pts;
    };

    if (wantGhost) {
      const sorted = [...clip.keyframes].sort((x, y) => x.frame - y.frame);
      const prevKf = [...sorted].reverse().find((k) => k.frame < roundedF);
      const nextKf = sorted.find((k) => k.frame > roundedF);

      if (prevKf) {
        applyPoseAtFrame(rig, clip, prevKf.frame);
        const segs = buildSkeletonSegments();
        prevGhost.geometry.dispose();
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
        prevGhost.geometry = g;
        prevGhost.visible = segs.length > 0;
      } else {
        prevGhost.visible = false;
      }

      if (nextKf) {
        applyPoseAtFrame(rig, clip, nextKf.frame);
        const segs = buildSkeletonSegments();
        nextGhost.geometry.dispose();
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
        nextGhost.geometry = g;
        nextGhost.visible = segs.length > 0;
      } else {
        nextGhost.visible = false;
      }
    } else {
      prevGhost.visible = false;
      nextGhost.visible = false;
    }

    if (wantVel) {
      const f0 = Math.max(0, roundedF - 1);
      const f1 = Math.min(clip.totalFrames, roundedF + 1);
      if (f1 > f0) {
        applyPoseAtFrame(rig, clip, f0);
        const c0 = computePhysicsMetrics(rig, physicsSettings).com;
        applyPoseAtFrame(rig, clip, f1);
        const c1 = computePhysicsMetrics(rig, physicsSettings).com;
        applyPoseAtFrame(rig, clip, roundedF);
        const cNow = computePhysicsMetrics(rig, physicsSettings).com;

        const dt = (f1 - f0) / Math.max(1, clip.fps);
        const vx = (c1[0] - c0[0]) / dt;
        const vy = (c1[1] - c0[1]) / dt;
        const vz = (c1[2] - c0[2]) / dt;
        const speed = Math.hypot(vx, vy, vz);

        if (speed > 0.08) {
          velArrow.position.set(cNow[0], cNow[1], cNow[2]);
          velArrow.setDirection(new THREE.Vector3(vx / speed, vy / speed, vz / speed));
          const len = Math.min(1.1, Math.max(0.22, speed * 0.28));
          velArrow.setLength(len, Math.min(0.14, len * 0.3), 0.06);
          velArrow.visible = true;
        } else {
          velArrow.visible = false;
        }
      } else {
        velArrow.visible = false;
      }
    } else {
      velArrow.visible = false;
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
  }, [rig, clip, currentFrame, poseVersion, physicsSettings]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && /\.(glb|gltf)$/i.test(file.name)) {
      onDropGlbFile(file);
    }
  };

  return (
    <div
      ref={containerRef}
      className="viewport-canvas-wrap"
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    />
  );
});
