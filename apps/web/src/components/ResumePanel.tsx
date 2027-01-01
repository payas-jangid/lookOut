import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Pencil, Star, Trash2, Upload } from 'lucide-react';
import { api, ApiError } from '../api/client';
import type { ParsedLatexResume, ResumeSummary, UserProfileRecord } from '../types';

interface ResumePanelProps {
  token: string;
  onChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type ResumeTab = 'resumes' | 'profile';

export function ResumePanel({ token, onChanged, onError, onNotice }: ResumePanelProps) {
  const [tab, setTab] = useState<ResumeTab>('resumes');
  const [resumes, setResumes] = useState<ResumeSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Create / edit LaTeX resume state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resumeName, setResumeName] = useState('');
  const [contentTex, setContentTex] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [preview, setPreview] = useState<ParsedLatexResume | null>(null);
  const [savingResume, setSavingResume] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Profile state
  const [gradYear, setGradYear] = useState('');
  const [degree, setDegree] = useState('');
  const [branch, setBranch] = useState('');
  const [cgpa, setCgpa] = useState('');
  const [cgpaScale, setCgpaScale] = useState('10');
  const [preferredLocationsCsv, setPreferredLocationsCsv] = useState('');
  const [targetRolesCsv, setTargetRolesCsv] = useState('');
  const [openToUnpaid, setOpenToUnpaid] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const hydrateProfile = (p: UserProfileRecord | null) => {
    setGradYear(p?.gradYear ? String(p.gradYear) : '');
    setDegree(p?.degree ?? '');
    setBranch(p?.branch ?? '');
    setCgpa(p?.cgpa !== null && p?.cgpa !== undefined ? String(p.cgpa) : '');
    setCgpaScale(p?.cgpaScale ? String(p.cgpaScale) : '10');
    setPreferredLocationsCsv(p?.preferredLocations.join(', ') ?? '');
    setTargetRolesCsv(p?.targetRoles.join(', ') ?? '');
    setOpenToUnpaid(p?.openToUnpaid ?? false);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([api.listResumes(token), api.getProfile(token)])
      .then(([resList, profRes]) => {
        if (cancelled) return;
        setResumes(resList.items);
        hydrateProfile(profRes.profile);
      })
      .catch((err) => {
        if (!cancelled)
          onError(err instanceof ApiError ? err.message : 'Could not load resume data');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, onError]);

  const resetEditor = () => {
    setEditingId(null);
    setResumeName('');
    setContentTex('');
    setIsDefault(false);
    setPreview(null);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.tex') && file.type && !file.type.startsWith('text/')) {
      onError('Only LaTeX (.tex) files are supported right now.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setContentTex(text);
      if (!resumeName.trim()) {
        setResumeName(file.name.replace(/\.tex$/i, ''));
      }
      setPreview(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePreviewLatex = async () => {
    if (!contentTex.trim()) {
      onError('Paste or upload LaTeX (.tex) content first.');
      return;
    }
    try {
      const res = await api.previewResumeLatex(token, contentTex);
      setPreview(res.parsed);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not parse LaTeX');
    }
  };

  const handleSaveResume = async (e: FormEvent) => {
    e.preventDefault();
    if (!resumeName.trim() || !contentTex.trim()) {
      onError('Enter a name and LaTeX (.tex) content.');
      return;
    }
    setSavingResume(true);
    try {
      if (editingId) {
        await api.updateResume(token, editingId, {
          name: resumeName.trim(),
          contentTex,
          isDefault,
        });
        onNotice(`Updated resume "${resumeName.trim()}"`);
      } else {
        await api.createResume(token, {
          name: resumeName.trim(),
          contentTex,
          isDefault: isDefault || resumes.length === 0,
        });
        onNotice(`Saved resume "${resumeName.trim()}"`);
      }
      const list = await api.listResumes(token);
      setResumes(list.items);
      resetEditor();
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not save resume');
    } finally {
      setSavingResume(false);
    }
  };

  const handleEditResume = async (id: string) => {
    try {
      const res = await api.getResume(token, id);
      setEditingId(res.resume.id);
      setResumeName(res.resume.name);
      setContentTex(res.resume.contentTex);
      setIsDefault(res.resume.isDefault);
      setPreview(res.resume.parsed);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not load resume');
    }
  };

  const handleSetDefault = async (item: ResumeSummary) => {
    try {
      await api.updateResume(token, item.id, { isDefault: true });
      const list = await api.listResumes(token);
      setResumes(list.items);
      onNotice(`Set "${item.name}" as default`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not set default resume');
    }
  };

  const handleDeleteResume = async (item: ResumeSummary) => {
    try {
      await api.deleteResume(token, item.id);
      const list = await api.listResumes(token);
      setResumes(list.items);
      if (editingId === item.id) resetEditor();
      onNotice(`Deleted "${item.name}"`);
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not delete resume');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const parsedYear = gradYear.trim() ? Number(gradYear.trim()) : null;
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 2020 || parsedYear > 2035)
    ) {
      onError('Enter a valid graduation year (2020–2035).');
      return;
    }
    const parsedCgpa = cgpa.trim() ? Number(cgpa.trim()) : null;
    if (
      parsedCgpa !== null &&
      (!Number.isFinite(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10)
    ) {
      onError('Enter a valid CGPA (0–10).');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.saveProfile(token, {
        gradYear: parsedYear,
        degree: degree.trim() || null,
        branch: branch.trim() || null,
        cgpa: parsedCgpa,
        cgpaScale: parsedCgpa !== null ? Number(cgpaScale) : null,
        preferredLocations: preferredLocationsCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        targetRoles: targetRolesCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        openToUnpaid,
      });
      hydrateProfile(res.profile);
      onNotice('Saved eligibility profile');
      await onChanged();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Could not save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div>
      <div className="tabs-bar">
        <div className="tabs-list" role="tablist" aria-label="Resume and profile settings">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'resumes'}
            className={`tab-btn ${tab === 'resumes' ? 'active' : ''}`}
            onClick={() => setTab('resumes')}
          >
            LaTeX Resumes ({resumes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            className={`tab-btn ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
          >
            My Profile
          </button>
        </div>
        <span className="count-label">.tex only</span>
      </div>

      {loading ? (
        <div className="empty-state" style={{ padding: '2.5rem 1rem', fontSize: '0.88rem' }}>
          Loading...
        </div>
      ) : tab === 'resumes' ? (
        <div>
          <form className="form-card stack" onSubmit={(e) => void handleSaveResume(e)}>
            <div className="form-row">
              <input
                name="resumeName"
                aria-label="Resume version name"
                className="input form-grow"
                placeholder="Version name (e.g. Backend SWE, Fullstack)"
                required
                value={resumeName}
                onChange={(e) => setResumeName(e.target.value)}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept=".tex,text/x-tex,text/plain"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} />
                Upload .tex
              </button>
            </div>

            <textarea
              name="contentTex"
              aria-label="LaTeX resume source"
              className="input textarea-tex"
              placeholder="Paste your LaTeX resume (.tex) source here..."
              required
              value={contentTex}
              onChange={(e) => {
                setContentTex(e.target.value);
                setPreview(null);
              }}
            />

            <div className="rule-actions">
              <div className="rule-options">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Default resume
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handlePreviewLatex()}
                >
                  Preview parse
                </button>
              </div>
              <div className="row" style={{ gap: '0.4rem' }}>
                {editingId && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={resetEditor}>
                    Cancel
                  </button>
                )}
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingResume}>
                  {savingResume ? 'Saving...' : editingId ? 'Update resume' : 'Save resume'}
                </button>
              </div>
            </div>

            {preview && (
              <div className="latex-preview-box">
                <div className="term-text" style={{ marginBottom: '0.35rem' }}>
                  Detected sections: {preview.sections.map((s) => s.heading).join(' · ') || 'None'}
                </div>
                {preview.warnings.length > 0 && (
                  <div className="term-text" style={{ color: '#e5b869' }}>
                    {preview.warnings.join(' · ')}
                  </div>
                )}
              </div>
            )}
          </form>

          {resumes.length === 0 ? (
            <div className="empty-state" style={{ padding: '2rem 1rem', fontSize: '0.88rem' }}>
              Save one or more named LaTeX resumes above to compare keyword matches on every JD.
            </div>
          ) : (
            <div className="list-section">
              {resumes.map((item) => (
                <div key={item.id} className="list-row list-row-source">
                  <div className="list-row-content">
                    <div className="row" style={{ gap: '0.45rem' }}>
                      <span className="list-row-title">{item.name}</span>
                      {item.isDefault && <span className="status-pill status-pass">Default</span>}
                    </div>
                    <div className="source-meta-line">
                      <span>{item.sectionCount} sections</span>
                      <span className="meta-sep">·</span>
                      <span className="tabular">
                        {Math.max(1, Math.round(item.charCount / 1000))} KB
                      </span>
                      {item.warningCount > 0 && (
                        <>
                          <span className="meta-sep">·</span>
                          <span style={{ color: '#e5b869' }}>
                            {item.warningCount} warning{item.warningCount === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="list-row-actions">
                    {!item.isDefault && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleSetDefault(item)}
                      >
                        <Star size={13} />
                        Default
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Edit ${item.name}`}
                      title="Edit resume"
                      onClick={() => void handleEditResume(item.id)}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Delete ${item.name}`}
                      title="Delete resume"
                      onClick={() => void handleDeleteResume(item)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form className="form-card stack" onSubmit={(e) => void handleSaveProfile(e)}>
          <div className="form-row">
            <input
              name="gradYear"
              aria-label="Graduation batch year"
              className="input form-grow"
              type="number"
              min={2020}
              max={2035}
              placeholder="Graduation batch (e.g. 2027)"
              value={gradYear}
              onChange={(e) => setGradYear(e.target.value)}
            />
            <input
              name="degree"
              aria-label="Degree"
              className="input form-grow"
              placeholder="Degree (e.g. B.Tech)"
              value={degree}
              onChange={(e) => setDegree(e.target.value)}
            />
            <input
              name="branch"
              aria-label="Branch or major"
              className="input form-grow"
              placeholder="Branch (e.g. CS)"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            />
          </div>

          <div className="form-row">
            <input
              name="cgpa"
              aria-label="CGPA"
              className="input form-grow"
              type="number"
              step="0.01"
              min={0}
              max={10}
              placeholder="CGPA (optional, e.g. 8.4)"
              value={cgpa}
              onChange={(e) => setCgpa(e.target.value)}
            />
            <select
              name="cgpaScale"
              aria-label="CGPA scale"
              className="select"
              value={cgpaScale}
              onChange={(e) => setCgpaScale(e.target.value)}
            >
              <option value="10">/ 10 scale</option>
              <option value="4">/ 4.0 scale</option>
            </select>
          </div>

          <input
            name="preferredLocations"
            aria-label="Preferred locations"
            className="input"
            placeholder="Preferred locations (CSV): Bengaluru, Hyderabad, Remote"
            value={preferredLocationsCsv}
            onChange={(e) => setPreferredLocationsCsv(e.target.value)}
          />

          <input
            name="targetRoles"
            aria-label="Target roles"
            className="input"
            placeholder="Target roles (CSV): SWE Intern, Backend, Fullstack"
            value={targetRolesCsv}
            onChange={(e) => setTargetRolesCsv(e.target.value)}
          />

          <div className="rule-actions">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={openToUnpaid}
                onChange={(e) => setOpenToUnpaid(e.target.checked)}
              />
              Open to unpaid internships
            </label>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingProfile}>
              {savingProfile ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
