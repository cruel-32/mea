import React from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import { Language } from '../i18n';

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  publishedAt: string | null;
  releaseUrl: string;
  downloadUrl: string;
  downloadFilename: string;
  downloadLabel: string;
  hasDirectBinary: boolean;
  notes: string;
  checked: boolean;
  checking: boolean;
  error: string | null;
}

export interface DownloadProgressState {
  status: 'idle' | 'downloading' | 'launching' | 'cancelled' | 'error';
  percent: number;
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}

interface UpdateModalProps {
  open: boolean;
  info: ReleaseUpdateInfo;
  progress: DownloadProgressState;
  canInAppInstall: boolean;
  lang: Language;
  onCheckNow: () => void;
  onStartInAppUpdate: () => void;
  onCancelDownload: () => void;
  onClose: () => void;
}

function fmtMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  info,
  progress,
  canInAppInstall,
  lang,
  onCheckNow,
  onStartInAppUpdate,
  onCancelDownload,
  onClose,
}) => {
  if (!open) return null;
  const isKo = lang === 'ko';
  const isDownloading = progress.status === 'downloading';
  const isLaunching = progress.status === 'launching';

  return (
    <div className="modal-backdrop" onClick={() => !isDownloading && !isLaunching && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <ArrowUpCircle size={16} className="brand-icon" />
            <span>{isKo ? 'MEA Studio 업데이트' : 'MEA Studio Updates'}</span>
            <span className={`mcp-dot-badge ${info.hasUpdate ? 'online' : 'offline'}`}>
              {info.hasUpdate
                ? isKo
                  ? `새 버전 ${info.latestVersion}`
                  : `New ${info.latestVersion}`
                : `v${info.currentVersion}`}
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            disabled={isDownloading || isLaunching}
            onClick={onClose}
          >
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

          {/* In-App Download Progress UI */}
          {(isDownloading || isLaunching) && (
            <div className="update-progress-panel">
              <div className="update-progress-head">
                <span>
                  {isLaunching
                    ? isKo
                      ? '다운로드 완료! 설치 프로그램을 실행하고 앱을 종료합니다...'
                      : 'Download complete! Launching installer and closing app...'
                    : isKo
                      ? `다운로드 중: ${info.downloadFilename}`
                      : `Downloading: ${info.downloadFilename}`}
                </span>
                <strong>{progress.percent}%</strong>
              </div>
              <div className="update-progress-track">
                <div
                  className="update-progress-fill"
                  style={{ width: `${Math.max(2, progress.percent)}%` }}
                />
              </div>
              {progress.totalBytes > 0 && (
                <div className="update-progress-sub">
                  {fmtMb(progress.receivedBytes)} / {fmtMb(progress.totalBytes)}
                </div>
              )}
            </div>
          )}

          {progress.status === 'error' && progress.error && (
            <p className="modal-desc" style={{ color: '#f87171' }}>
              {isKo ? `다운로드 오류: ${progress.error}` : `Download error: ${progress.error}`}
            </p>
          )}

          {info.error ? (
            <p className="modal-desc" style={{ color: '#f87171' }}>
              {info.error}
            </p>
          ) : info.hasUpdate ? (
            <p className="modal-desc" style={{ color: '#4ade80' }}>
              {canInAppInstall && info.hasDirectBinary
                ? isKo
                  ? `새 버전(${info.latestVersion})이 준비되었습니다. 아래 버튼을 누르면 앱 내에서 다운로드한 뒤 자동으로 설치 프로그램을 실행하고 현재 앱을 종료합니다.`
                  : `New version (${info.latestVersion}) is ready. Click below to download in-app, auto-launch the installer, and quit this app.`
                : isKo
                  ? `새로운 버전(${info.latestVersion})이 출시되었습니다. 아래 버튼으로 현재 OS용 설치 파일을 바로 다운로드할 수 있습니다.`
                  : `A new version (${info.latestVersion}) is available. Click below to download the installer for your OS.`}
            </p>
          ) : (
            <p className="modal-desc" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} style={{ color: '#4ade80', flexShrink: 0 }} />
              <span>
                {isKo
                  ? '현재 최신 버전을 사용 중입니다. 새 릴리스가 올라오면 상단 버튼에 자동으로 표시됩니다.'
                  : 'You are on the latest version. New releases will automatically appear on the toolbar.'}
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
            {isDownloading ? (
              <button type="button" className="tool-btn" onClick={onCancelDownload}>
                <span>{isKo ? '다운로드 취소' : 'Cancel Download'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="tool-btn"
                  disabled={info.checking || isLaunching}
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

                {canInAppInstall && info.hasDirectBinary && info.hasUpdate ? (
                  <button
                    type="button"
                    className="tool-btn primary"
                    disabled={isLaunching}
                    onClick={onStartInAppUpdate}
                  >
                    <Download size={13} />
                    <span>
                      {isKo ? '지금 다운로드 및 자동 설치' : 'Download & Install Now'}
                    </span>
                  </button>
                ) : (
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
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
