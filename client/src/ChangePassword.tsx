import { useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, setToken } from './api';

export default function ChangePassword() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const currentField = useRef<HTMLInputElement>(null);

  if (pathname !== '/change-password') return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmation) { setError('New passwords do not match'); return; }
    if (newPassword === currentPassword) { setError('Choose a different password'); return; }
    setSaving(true);
    try {
      await api('/auth/change-password', 'POST', { currentPassword, newPassword });
      setCurrentPassword(''); setNewPassword(''); setConfirmation('');
      setToken('');
      setDone(true);
    } catch (cause) {
      setError((cause as Error).message);
      currentField.current?.focus();
    } finally { setSaving(false); }
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/60 p-4" onKeyDown={e => { if (e.key === 'Escape' && !saving && !done) navigate('/overview'); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="change-password-title" className="card w-full max-w-md space-y-4">
      <h2 id="change-password-title" className="text-xl font-bold text-teal-900">Change password</h2>
      {done ? <><p role="status">Password changed. All sessions were signed out. Sign in with your new password.</p><button className="btn" onClick={() => window.location.replace('/overview')}>Sign in again</button></>
        : <form className="space-y-4" onSubmit={submit}>
          <label className="block"><span className="label">Current password</span><input ref={currentField} autoFocus className="field" type="password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required /></label>
          <label className="block"><span className="label">New password (at least 12 characters)</span><input className="field" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={newPassword} onChange={e => setNewPassword(e.target.value)} required /></label>
          <label className="block"><span className="label">Confirm new password</span><input className="field" type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} required /></label>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          <div className="flex gap-2"><button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Change password'}</button><button type="button" className="ghost" disabled={saving} onClick={() => navigate('/overview')}>Cancel</button></div>
        </form>}
    </section>
  </div>;
}
