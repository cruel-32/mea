import React, { useState } from 'react';
import { Check, Copy, Cpu, X } from 'lucide-react';
import { Language } from '../i18n';

interface McpModalProps {
  open: boolean;
  connected: boolean;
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
  { name: 'get_studio_state', ko: '현재 모델·프레임·무게중심·균형 상태 조회', en: 'Read rig, frame, CoM & balance state' },
  { name: 'list_joints', ko: '관절(본) 목록 및 질량 검색', en: 'List/search rig joints and masses' },
  { name: 'select_joint', ko: '특정 관절 선택', en: 'Select a joint by ID or name' },
  { name: 'set_joint_transform', ko: '관절 회전·위치·질량 조절', en: 'Set joint rotation, position, or mass' },
  { name: 'set_pose_batch', ko: '여러 관절을 한 번에 포징 + 키 저장', en: 'Apply full-body multi-joint pose at once' },
  { name: 'reset_joint', ko: '특정 관절 또는 전체 포즈 초기화', en: 'Reset one joint or all joints' },
  { name: 'set_frame', ko: '타임라인 특정 프레임으로 이동', en: 'Seek playhead to a frame' },
  { name: 'set_keyframe', ko: '현재/지정 프레임에 키프레임 저장', en: 'Save/update keyframe' },
  { name: 'delete_keyframe', ko: '키프레임 삭제', en: 'Delete keyframe at frame' },
  { name: 'control_playback', ko: '재생/일시정지·반복·FPS·보간 설정', en: 'Play/pause, loop, FPS, interpolation' },
  { name: 'configure_physics', ko: '무게중심/균형/궤적 표시 및 중력 변경', en: 'Toggle physics overlays & set gravity' },
  { name: 'snap_ballistic_arc', ko: '물리 포물선 자동 보정 실행', en: 'Snap root keyframes to ballistic gravity arc' },
  { name: 'switch_model', ko: '샘플 GLB / 마네킹 전환 및 프리셋 적용', en: 'Switch sample/mannequin or apply preset' },
  { name: 'set_viewport_options', ko: '회전/이동 모드, 로컬/월드, 한/영 언어 전환', en: 'Set gizmo mode, space, or language' },
  { name: 'export_glb', ko: '애니메이션이 내장된 GLB 파일 베이킹 및 다운로드', en: 'Bake & download standalone animated GLB' },
];

export const McpModal: React.FC<McpModalProps> = ({ open, connected, lang, onClose }) => {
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
            <span>{isKo ? '로컬 MCP 연동 (AI 원격 제어)' : 'Local MCP Server (AI Control)'}</span>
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
