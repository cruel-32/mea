import React from 'react';
import { ArrowUpCircle, CheckCircle2, ExternalLink, RefreshCw, X } from 'lucide-react';
import { Language } from '../i18n';

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  publishedAt: string | null;
  releaseUrl: string;
  downloadUrl: string;
  downloadLabel: string;
  notes: string;
  checked: boolean;
  checking: boolean;
  error: string | null;
}

interface UpdateModalProps {
  open: boolean;
  info: ReleaseUpdateInfo;
  lang: Language;
  onCheckNow: () => void;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  info,
  lang,
  onCheckNow,
  onClose,
}) => {
  if (!open) return null;
  const isKo = lang === 'ko';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <ArrowUpCircle size={16} className="brand-icon" />
            <span>{isKo ? 'MEA Studio 업데이트 확인' : 'MEA Studio Updates'}</span>
            <span className={`mcp-dot-badge ${info.hasUpdate ? 'online' : 'offline'}`}>
              {info.hasUpdate
                ? isKo
                  ? `새 버전 ${info.latestVersion}`
                  : `New ${info.latestVersion}`
                : `v${info.currentVersion}`}
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="update-summary-box">
            <div>
              <div className="update-ver-label">
                {isKo ? '현재 설치 버전' : 'Current Version'}
              </div>
              <strong className="update-ver-num">v{info.currentVersion}</strong>
            </div>
            <div className="update-arrow">→</div>
            <div>
              <div className="update-ver-label">
                {isKo ? '최신 릴리스' : 'Latest Release'}
              </div>
              <strong className="update-ver-num">
                {info.checking
                  ? isKo
                    ? '확인 중...'
                    : 'Checking...'
                  : info.latestVersion || `v${info.currentVersion}`}
              </strong>
            </div>
          </div>

          {info.error ? (
            <p className="modal-desc" style={{ color: '#f87171' }}>
              {info.error}
            </p>
          ) : info.hasUpdate ? (
            <p className="modal-desc" style={{ color: '#4ade80' }}>
              {isKo
                ? `새로운 버전(${info.latestVersion})이 출시되었습니다. 아래 버튼으로 현재 OS용 설치 파일을 바로 다운로드할 수 있습니다.`
                : `A new version (${info.latestVersion}) is available. Click below to download the installer for your OS.`}
            </p>
          ) : (
            <p className="modal-desc" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} style={{ color: '#4ade80', flexShrink: 0 }} />
              <span>
                {isKo
                  ? '현재 최신 버전을 사용 중입니다. 새 릴리스가 올라오면 상단 버튼에 자동으로 표시됩니다.'
                  : 'You are on the latest version. New releases will automatically appear on the toolbar button.'}
              </span>
            </p>
          )}

          {info.notes && (
            <>
              <div className="modal-subtitle">
                {isKo ? '릴리스 노트' : 'Release Notes'}
              </div>
              <pre className="code-block" style={{ whiteSpace: 'pre-wrap' }}>
                {info.notes}
              </pre>
            </>
          )}

          <div className="update-actions">
            <button
              type="button"
              className="tool-btn"
              disabled={info.checking}
              onClick={onCheckNow}
            >
              <RefreshCw size={13} />
              <span>
                {info.checking
                  ? isKo
                    ? '확인 중...'
                    : 'Checking...'
                  : isKo
                    ? '업데이트 다시 확인'
                    : 'Check Again'}
              </span>
            </button>

            <a
              className="tool-btn primary"
              href={info.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={13} />
              <span>
                {info.hasUpdate
                  ? info.downloadLabel
                  : isKo
                    ? 'GitHub 릴리스 페이지 열기'
                    : 'Open GitHub Releases'}
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
