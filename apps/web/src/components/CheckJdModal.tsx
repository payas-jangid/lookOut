import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { JobMatchReport } from '../types';

interface CheckJdModalProps {
  open: boolean;
  token: string;
  llmAvailable: boolean;
  llmProvider: string;
  onClose: () => void;
  onAnalyzed: (report: JobMatchReport) => void;
  onError: (msg: string) => void;
}

export function CheckJdModal({
  open,
  token,
  llmAvailable,
  llmProvider,
  onClose,
  onAnalyzed,
  onError,
}: CheckJdModalProps) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [rawText, setRawText] = useState('');
  const [useLlm, setUseLlm] = useState(llmAvailable);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setUseLlm(llmAvailable);
  }, [llmAvailable]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    const cleanText = rawText.trim();
    if (!cleanUrl && !cleanText) {
      onError('Paste a job URL or the job description text.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.analyzeJob(token, {
        url: cleanUrl || null,
        rawText: cleanText || null,
        title: title.trim() || null,
        company: company.trim() || null,
        useLlm: llmAvailable ? useLlm : false,
      });
      setUrl('');
      setTitle('');
      setCompany('');
      setRawText('');
      onAnalyzed(res.report);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not analyze job description');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Check job description"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-card-wide">
        <div className="sheet-handle" aria-hidden="true" />
        <div className="overlay-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 600 }}>Check a JD</h2>
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-subtle)' }}>
              Paste a link, raw job description, or both.
            </span>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <div className="overlay-body">
          <form
            className="stack"
            style={{ gap: '0.75rem', padding: '0.5rem 0' }}
            onSubmit={(e) => void handleSubmit(e)}
          >
            <input
              name="jdUrl"
              aria-label="Job or application URL"
              className="input"
              type="url"
              placeholder="Job link (e.g. https://boards.greenhouse.io/...)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <div className="form-row">
              <input
                name="jdTitle"
                aria-label="Role title (optional)"
                className="input form-grow"
                placeholder="Role title (optional)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                name="jdCompany"
                aria-label="Company (optional)"
                className="input form-grow"
                placeholder="Company (optional)"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </div>
            <textarea
              name="jdRawText"
              aria-label="Job description text"
              className="input textarea-jd"
              placeholder="Paste job description text here (recommended for LinkedIn, Workday, or WhatsApp/campus forwards)..."
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />

            <div className="rule-actions">
              {llmAvailable ? (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={useLlm}
                    onChange={(e) => setUseLlm(e.target.checked)}
                  />
                  Enrich with AI ({llmProvider})
                </label>
              ) : (
                <span style={{ fontSize: '0.76rem', color: 'var(--ink-subtle)' }}>
                  Zero-LLM deterministic extractor active
                </span>
              )}
              <div className="row" style={{ gap: '0.45rem' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                  {submitting ? 'Analyzing...' : 'Analyze JD'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
