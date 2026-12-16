import React, { useState } from 'react';
import { Check, Copy, Cpu, X } from 'lucide-react';
import { Language } from '../i18n';

interface McpModalProps {
  open: boolean;
  connected: boolean;
  version: string;
  lang: Language;
  onClose: () => void;
}

const MCP_CONFIG_SNIPPET = `{
  "mcpServers": {
    "mea-studio": {
      "command": "node",
      "args": ["c:/works/mea/mcp/server.mjs"],
      "env": {
        "MEA_STUDIO_URL": "http://localhost:5180"
      }
    }
  }
}`;

const MCP_TOOLS: Array<{ name: string; ko: string; en: string }> = [
  { name: 'get_skeleton', ko: '전체 본 구조 및 계층 조회', en: 'Get full bone hierarchy tree' },
  { name: 'get_bone_transform', ko: '관절 위치 및 회전 조회', en: 'Get bone local/world transform' },
  { name: 'set_bone_transform', ko: '관절 자세·위치·질량 변경', en: 'Set bone rotation, position, or mass' },
  { name: 'set_keyframe', ko: '현재/지정 프레임 키프레임 생성', en: 'Create/update keyframe' },
  { name: 'set_keyframes_batch', ko: '여러 키프레임 일괄 생성', en: 'Create multiple keyframes in batch' },
  { name: 'set_current_frame', ko: '특정 프레임으로 이동', en: 'Seek playhead to a frame' },
  { name: 'capture_viewport', ko: '현재 3D 화면 PNG 이미지 반환', en: 'Capture 3D viewport as PNG image' },
  { name: 'render_animation_frames', ko: '여러 프레임을 PNG 이미지로 반환', en: 'Render multiple frames as PNG images' },
  { name: 'set_camera', ko: '정면·측면·후면·상단 카메라 변경', en: 'Switch front/side/back/top camera' },
  { name: 'set_ik_target', ko: '손·발 2-Bone IK 목표 위치 지정', en: 'Solve 2-Bone IK for hand/foot target' },
  { name: 'get_center_of_mass', ko: '무게중심(CoM) 및 균형 상태 조회', en: 'Get real-time CoM & balance status' },
  { name: 'mirror_animation', ko: '좌우 반전 동작 생성', en: 'Mirror animation left-to-right' },
  { name: 'set_interpolation', ko: '키프레임 보간 방식 변경', en: 'Set interpolation curve mode' },
  { name: 'import_animation', ko: '외부 애니메이션 클립 가져오기', en: 'Import external animation clip' },
  { name: 'export_animation', ko: 'GLB / FBX / JSON 내보내기', en: 'Export animated GLB, FBX, or JSON' },
  { name: 'undo', ko: '작업 되돌리기 (Undo)', en: 'Undo last pose/keyframe action' },
  { name: 'get_studio_state', ko: '현재 모델·클립·프레임·물리 전체 상태 조회', en: 'Get full rig, clip, frame & physics state' },
  { name: 'list_joints', ko: '관절 목록 및 이름 검색', en: 'List/search flat rig joints' },
  { name: 'select_joint', ko: '특정 관절 선택', en: 'Select a joint in viewport & Inspector' },
  { name: 'set_pose_batch', ko: '현재 프레임 다중 관절 일괄 포징', en: 'Apply multi-bone pose at current frame' },
  { name: 'reset_joint', ko: '특정 관절 또는 전체 포즈 초기화', en: 'Reset one bone or all bones' },
  { name: 'delete_keyframe', ko: '현재/지정 프레임 키프레임 삭제', en: 'Delete keyframe at frame' },
  { name: 'configure_physics', ko: '물리 오버레이 표시 및 중력 변경', en: 'Toggle physics overlays & set gravity' },
  { name: 'snap_ballistic_arc', ko: '체공 구간 중력 포물선 자동 보정', en: 'Snap airborne arc to gravity parabola' },
  { name: 'switch_model', ko: '샘플 모델·클립·프리셋 전환', en: 'Switch sample model, clip, or preset' },
  { name: 'control_playback', ko: '재생/일시정지·반복·FPS 제어', en: 'Control playback, loop, and FPS' },
];

export const McpModal: React.FC<McpModalProps> = ({ open, connected, version, lang, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const isKo = lang === 'ko';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(MCP_CONFIG_SNIPPET);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Cpu size={16} className="brand-icon" />
            <span>
              {isKo ? `로컬 MCP 연동 (v${version})` : `Local MCP Server (v${version})`}
            </span>
            <span className={`mcp-dot-badge ${connected ? 'online' : 'offline'}`}>
              {connected
                ? isKo
                  ? '브릿지 연결됨'
                  : 'Bridge Connected'
                : isKo
                  ? '연결 대기'
                  : 'Disconnected'}
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-desc">
            {isKo
              ? '아래 설정을 Antigravity, Claude Desktop, Cursor 등 MCP 클라이언트에 추가하면 AI에게 자연어로 관절 포징·키프레임·물리 보정을 직접 명령할 수 있습니다.'
              : 'Add this config to any MCP client (Antigravity, Claude Desktop, Cursor) to control posing, keyframes, and physics directly via AI.'}
          </p>

          <div className="code-block-header">
            <span>mcp-config.json</span>
            <button type="button" className="btn-ghost-sm" onClick={handleCopy}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? (isKo ? '복사됨' : 'Copied') : isKo ? '복사' : 'Copy'}</span>
            </button>
          </div>
          <pre className="code-block">{MCP_CONFIG_SNIPPET}</pre>

          <div className="modal-subtitle">
            {isKo ? `제공되는 AI 도구 (${MCP_TOOLS.length}개)` : `Available MCP Tools (${MCP_TOOLS.length})`}
          </div>
          <div className="mcp-tool-list">
            {MCP_TOOLS.map((item) => (
              <div className="mcp-tool-row" key={item.name}>
                <code>{item.name}</code>
                <span>{isKo ? item.ko : item.en}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
