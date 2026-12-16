import React from 'react';
import * as THREE from 'three';
import { Activity, RotateCcw, Sparkles } from 'lucide-react';
import {
  LoadedRig,
  PhysicsMetrics,
  PhysicsSettings,
} from '../types/animation';
import { Translations } from '../i18n';
import { HelpTip } from './HelpTip';

interface InspectorPanelProps {
  rig: LoadedRig | null;
  selectedJointId: string | null;
  poseVersion: number;
  physicsMetrics: PhysicsMetrics | null;
  physicsSettings: PhysicsSettings;
  onUpdateJointTransform: () => void;
  onUpdateJointMass: (jointId: string, mass: number) => void;
  onResetJoint: (jointId: string) => void;
  onUpdatePhysicsSettings: (patch: Partial<PhysicsSettings>) => void;
  onApplyBallisticPhysics: () => void;
  statusMessage: string | null;
  width?: number;
  t: Translations;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  rig,
  selectedJointId,
  physicsMetrics,
  physicsSettings,
  onUpdateJointTransform,
  onUpdateJointMass,
  onResetJoint,
  onUpdatePhysicsSettings,
  onApplyBallisticPhysics,
  statusMessage,
  width,
  t,
}) => {
  const joint = rig && selectedJointId ? rig.joints.get(selectedJointId) : null;

  const eulerDeg = joint
    ? [
        THREE.MathUtils.radToDeg(joint.object.rotation.x),
        THREE.MathUtils.radToDeg(joint.object.rotation.y),
        THREE.MathUtils.radToDeg(joint.object.rotation.z),
      ]
    : [0, 0, 0];

  const pos = joint
    ? [joint.object.position.x, joint.object.position.y, joint.object.position.z]
    : [0, 0, 0];

  const handleRotationAxis = (axis: 'x' | 'y' | 'z', degValue: number) => {
    if (!joint || Number.isNaN(degValue)) return;
    joint.object.rotation[axis] = THREE.MathUtils.degToRad(degValue);
    joint.object.updateMatrixWorld(true);
    onUpdateJointTransform();
  };

  const handlePositionAxis = (axis: 'x' | 'y' | 'z', val: number) => {
    if (!joint || Number.isNaN(val)) return;
    joint.object.position[axis] = val;
    joint.object.updateMatrixWorld(true);
    onUpdateJointTransform();
  };

  const balanceLabel =
    physicsMetrics?.balanceStatus === 'balanced'
      ? t.statusBalanced
      : physicsMetrics?.balanceStatus === 'unbalanced'
        ? t.statusUnbalanced
        : t.statusAirborne;

  return (
    <aside className="panel panel-right" style={width ? { width: `${width}px` } : undefined}>
      <div className="panel-header">
        <span>{t.inspectorTitle}</span>
      </div>

      <div className="inspector-scroll">
        {/* Physics & Equilibrium Section */}
        <section className="inspector-section">
          <div className="section-title">
            <Activity size={14} />
            <span>{t.comAndBalance}</span>
            <HelpTip text={t.help.comAndBalance} />
          </div>

          {physicsMetrics ? (
            <>
              <div className={`balance-pill status-${physicsMetrics.balanceStatus}`}>
                <span className="status-dot" />
                <span>{balanceLabel}</span>
                <span className="balance-feet">
                  {t.footContact(physicsMetrics.groundedFeetCount)}
                </span>
              </div>

              <div className="metric-grid">
                <div className="metric-box">
                  <span className="metric-label">{t.comX}</span>
                  <span className="metric-val">{physicsMetrics.com[0].toFixed(2)}m</span>
                </div>
                <div className="metric-box">
                  <span className="metric-label">{t.comY}</span>
                  <span className="metric-val">{physicsMetrics.com[1].toFixed(2)}m</span>
                </div>
                <div className="metric-box">
                  <span className="metric-label">{t.comZ}</span>
                  <span className="metric-val">{physicsMetrics.com[2].toFixed(2)}m</span>
                </div>
              </div>

              <div className="metric-row">
                <span>{t.totalRigMass}</span>
                <strong>{physicsMetrics.totalMass.toFixed(1)} kg</strong>
              </div>
            </>
          ) : (
            <div className="panel-empty">{t.computingPhysics}</div>
          )}

          <div className="field-row">
            <label htmlFor="gravity-input" className="label-with-help">
              <span>{t.gravityLabel}</span>
              <HelpTip text={t.help.gravity} />
            </label>
            <input
              id="gravity-input"
              type="number"
              step="0.1"
              min="0.5"
              max="30"
              value={physicsSettings.gravity}
              onChange={(e) =>
                onUpdatePhysicsSettings({
                  gravity: Math.max(0.5, parseFloat(e.target.value) || 9.81),
                })
              }
            />
          </div>

          <div className="action-with-help">
            <button
              type="button"
              className="btn-accent full-width"
              onClick={onApplyBallisticPhysics}
            >
              <Sparkles size={14} />
              <span>{t.snapBallistic}</span>
            </button>
            <HelpTip text={t.help.snapBallistic} />
          </div>

          {statusMessage && <div className="status-toast">{statusMessage}</div>}
        </section>

        {/* Selected Joint Section */}
        <section className="inspector-section">
          <div className="section-title-row">
            <span className="section-title">
              <span>{t.selectedJoint}</span>
              <HelpTip text={t.help.selectedJoint} />
            </span>
            {joint && (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => onResetJoint(joint.id)}
              >
                <RotateCcw size={12} />
                <span>{t.reset}</span>
              </button>
            )}
          </div>

          {joint ? (
            <>
              <div className="joint-title-bar">
                <strong className="joint-name-ellipsis">{joint.name}</strong>
                <span className="badge">
                  {joint.isRoot ? t.rootBadge : t.jointBadge}
                </span>
              </div>

              <div className="sub-label">{t.localRotation}</div>
              {(['x', 'y', 'z'] as const).map((axis, i) => (
                <div className="axis-slider-row" key={`rot-${axis}`}>
                  <span className={`axis-tag axis-${axis}`}>{axis.toUpperCase()}</span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(eulerDeg[i])}
                    onChange={(e) => handleRotationAxis(axis, parseFloat(e.target.value))}
                  />
                  <input
                    type="number"
                    className="num-input"
                    value={Math.round(eulerDeg[i])}
                    onChange={(e) => handleRotationAxis(axis, parseFloat(e.target.value))}
                  />
                </div>
              ))}

              <div className="sub-label">{t.localPosition}</div>
              {(['x', 'y', 'z'] as const).map((axis, i) => (
                <div className="axis-slider-row" key={`pos-${axis}`}>
                  <span className={`axis-tag axis-${axis}`}>{axis.toUpperCase()}</span>
                  <input
                    type="range"
                    min={-3}
                    max={3}
                    step={0.01}
                    value={Number(pos[i].toFixed(2))}
                    onChange={(e) => handlePositionAxis(axis, parseFloat(e.target.value))}
                  />
                  <input
                    type="number"
                    step={0.02}
                    className="num-input"
                    value={Number(pos[i].toFixed(2))}
                    onChange={(e) => handlePositionAxis(axis, parseFloat(e.target.value))}
                  />
                </div>
              ))}

              <div className="field-row" style={{ marginTop: 10 }}>
                <label htmlFor="mass-input" className="label-with-help">
                  <span>{t.segmentMass}</span>
                  <HelpTip text={t.help.segmentMass} />
                </label>
                <input
                  id="mass-input"
                  type="number"
                  step="0.5"
                  min="0.1"
                  max="100"
                  value={joint.mass}
                  onChange={(e) =>
                    onUpdateJointMass(joint.id, Math.max(0.1, parseFloat(e.target.value) || 0.1))
                  }
                />
              </div>
            </>
          ) : (
            <div className="panel-empty">{t.selectJointEmpty}</div>
          )}
        </section>
      </div>
    </aside>
  );
};
