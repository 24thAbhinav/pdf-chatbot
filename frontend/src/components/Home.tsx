import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import {
  UploadCloud, FileText, AlertTriangle, Loader2, X,
  Clock, RefreshCw, Layers, LogOut, ShieldCheck,
} from 'lucide-react';
import { api, apiErrorMessage } from '../api';
import { useAuth } from '../auth-context';
import type { PdfItem } from '../types';

interface HomeProps {
  onSelectPdf: (pdf: PdfItem) => void;
}

export default function Home({ onSelectPdf }: HomeProps) {
  const { user, logout } = useAuth();

  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pdfList, setPdfList] = useState<PdfItem[]>([]);
  const [loadingPdfs, setLoadingPdfs] = useState(true);
  const [pdfListError, setPdfListError] = useState<string | null>(null);

  const fetchPdfs = async () => {
    setLoadingPdfs(true);
    setPdfListError(null);
    try {
      const response = await api.get('/pdfs');
      setPdfList(response.data.data.pdfs ?? []);
    } catch (err) {
      setPdfListError(apiErrorMessage(err));
    } finally {
      setLoadingPdfs(false);
    }
  };

  useEffect(() => {
    let active = true;
    api.get('/pdfs')
      .then((response) => {
        if (active) setPdfList(response.data.data.pdfs ?? []);
      })
      .catch((err) => {
        if (active) setPdfListError(apiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoadingPdfs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return '';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const validate = (f: File) => {
    setUploadError(null);
    if (!f.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Only PDF files are allowed.');
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      setUploadError('File exceeds 10 MB limit.');
      return;
    }
    setFile(f);
  };

  const handleDrag = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) validate(e.dataTransfer.files[0]);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) validate(e.target.files[0]);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setUploadError(null);

    const formData = new FormData();
    formData.append('pdf', file);

    try {
      const response = await api.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const { id, filename } = response.data.data;
      setFile(null);
      onSelectPdf({ id, file_name: filename });
    } catch (err) {
      setUploadError(apiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="home-container">
      <div className="glow-orb glow-orb-1" />
      <div className="glow-orb glow-orb-2" />

      <div className="top-bar">
        <div className="user-chip">
          {user?.is_admin && (
            <span className="admin-badge" title="Admin account">
              <ShieldCheck size={13} /> admin
            </span>
          )}
          <span className="user-email" title={user?.email}>{user?.email}</span>
          <button className="logout-btn" onClick={logout} title="Sign out">
            <LogOut size={14} />
          </button>
        </div>
      </div>

      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon-wrapper">
            <svg viewBox="0 0 75 65" fill="none" xmlns="http://www.w3.org/2000/svg" className="logo-icon animate-pulse">
              <path d="M37.5 0L75 65H0L37.5 0Z" fill="currentColor" />
            </svg>
          </div>
          <h1>DocuChat</h1>
        </div>
        <p className="subtitle">Transform your PDF documents into interactive conversational partners instantly.</p>
      </header>

      <main className="dashboard-grid">
        <section className="documents-panel">
          <div className="panel-header">
            <div className="panel-title-wrap">
              <Layers size={18} className="panel-title-icon" />
              <h2 className="panel-title">Your Documents</h2>
              <span className="count-badge">{pdfList.length}</span>
            </div>
            <button
              className="refresh-btn"
              onClick={fetchPdfs}
              disabled={loadingPdfs}
              title="Refresh documents list"
            >
              <RefreshCw size={14} className={loadingPdfs ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="documents-content">
            {pdfListError && (
              <div className="panel-alert error">
                <AlertTriangle size={14} />
                <span>{pdfListError}</span>
              </div>
            )}

            {loadingPdfs && (
              <div className="loading-state">
                <Loader2 size={24} className="animate-spin text-muted" />
                <span>Loading documents…</span>
              </div>
            )}

            {!loadingPdfs && pdfList.length === 0 && (
              <div className="empty-panel">
                <FileText size={36} className="empty-panel-icon" />
                <p className="empty-panel-title">No PDFs uploaded yet</p>
                <p className="empty-panel-subtitle">Upload a PDF on the right to start querying.</p>
              </div>
            )}

            {!loadingPdfs && pdfList.length > 0 && (
              <div className="pdf-items-list">
                {pdfList.map((item) => (
                  <div
                    key={item.id}
                    className="pdf-item-card"
                    onClick={() => onSelectPdf(item)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="pdf-item-icon-box">
                      <FileText size={18} />
                    </div>
                    <div className="pdf-item-details">
                      <span className="pdf-item-name" title={item.file_name}>
                        {item.file_name}
                      </span>
                      <div className="pdf-item-meta">
                        <span className="pdf-id-tag">ID #{item.id}</span>
                        {item.created_at && (
                          <span className="pdf-time-tag">
                            <Clock size={11} />
                            {formatDate(item.created_at)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="pdf-item-arrow">
                      <span>Chats →</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="upload-panel">
          <div className="upload-card">
            <h2 className="card-title">Upload a PDF</h2>
            <p className="card-subtitle">Select or drop a new document to index and start chatting.</p>

            {uploadError && (
              <div className="alert alert-error">
                <AlertTriangle className="alert-icon" />
                <span className="alert-message">{uploadError}</span>
                <button className="alert-close" onClick={() => setUploadError(null)}>
                  <X size={16} />
                </button>
              </div>
            )}

            {!file ? (
              <div
                className={`dropzone ${dragActive ? 'drag-active' : ''}`}
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="file-input-hidden"
                  accept=".pdf"
                  onChange={handleChange}
                />
                <div className="dropzone-content">
                  <div className="upload-icon-wrapper">
                    <UploadCloud className="upload-icon" />
                  </div>
                  <div className="dropzone-text">
                    <span className="highlight-text">Click to upload</span> or drag and drop
                  </div>
                  <span className="file-limit-text">PDF files only · Max 10 MB</span>
                </div>
              </div>
            ) : (
              <div className="file-details-card">
                <div className="file-info">
                  <div className="file-icon-wrapper">
                    <FileText className="pdf-icon" />
                  </div>
                  <div className="file-meta">
                    <span className="file-name" title={file.name}>{file.name}</span>
                    <span className="file-size">{formatBytes(file.size)}</span>
                  </div>
                  <button
                    className="remove-btn"
                    onClick={() => setFile(null)}
                    disabled={uploading}
                    title="Remove file"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="action-section">
                  <button
                    className="upload-submit-btn"
                    onClick={handleUpload}
                    disabled={uploading}
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="btn-icon animate-spin" />
                        Processing &amp; Indexing…
                      </>
                    ) : (
                      <>
                        <UploadCloud className="btn-icon" />
                        Upload &amp; Index PDF
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <p>© 2026 DocuChat · Powered by FastAPI, pgvector &amp; OpenCode Console</p>
      </footer>
    </div>
  );
}
