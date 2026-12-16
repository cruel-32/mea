import React from 'react';
import { Bone, Box, Footprints } from 'lucide-react';
import { JointMeta, LoadedRig } from '../types/animation';
import { Translations } from '../i18n';
import { HelpTip } from './HelpTip';

interface OutlinerPanelProps {
  rig: LoadedRig | null;
  selectedJointId: string | null;
  onSelectJoint: (id: string) => void;
  width?: number;
  t: Translations;
}

export const OutlinerPanel: React.FC<OutlinerPanelProps> = ({
  rig,
  selectedJointId,
  onSelectJoint,
  width,
  t,
}) => {
  const style = width ? { width: `${width}px` } : undefined;
  if (!rig) {
    return (
      <aside className="panel panel-left" style={style}>
        <div className="panel-header">
          <span className="header-with-help">
            {t.rigOutliner}
            <HelpTip text={t.help.outliner} />
          </span>
        </div>
        <div className="panel-empty">{t.noRigLoaded}</div>
      </aside>
    );
  }

  const rootJoints: JointMeta[] = [];
  rig.joints.forEach((joint) => {
    if (!joint.parentId || !rig.joints.has(joint.parentId)) {
      rootJoints.push(joint);
    }
  });

  const renderTree = (joint: JointMeta, depth: number): React.ReactNode => {
    const isSelected = joint.id === selectedJointId;
    return (
      <React.Fragment key={joint.id}>
        <button
          type="button"
          className={`tree-row ${isSelected ? 'selected' : ''}`}
          style={{ paddingLeft: `${10 + depth * 12}px` }}
          onClick={() => onSelectJoint(joint.id)}
        >
          {joint.isRoot ? (
            <Box size={13} className="icon-root" />
          ) : joint.isFoot ? (
            <Footprints size={13} className="icon-foot" />
          ) : (
            <Bone size={13} className="icon-bone" />
          )}
          <span className="tree-name">{joint.name}</span>
          <span className="tree-mass">{joint.mass.toFixed(1)}kg</span>
        </button>
        {joint.childrenIds.map((childId) => {
          const child = rig.joints.get(childId);
          return child ? renderTree(child, depth + 1) : null;
        })}
      </React.Fragment>
    );
  };

  return (
    <aside className="panel panel-left" style={style}>
      <div className="panel-header">
        <span className="header-with-help">
          {t.rigOutliner}
          <HelpTip text={t.help.outliner} />
        </span>
        <span className="badge">{t.jointsCount(rig.joints.size)}</span>
      </div>
      <div className="rig-meta-banner">
        <div className="rig-meta-title">{rig.name}</div>
        <div className="rig-meta-sub">
          {rig.source === 'builtin' ? t.sourceBuiltin : t.sourceGlb}
        </div>
      </div>
      <div className="tree-scroll">
        {rootJoints.map((root) => renderTree(root, 0))}
      </div>
    </aside>
  );
};
