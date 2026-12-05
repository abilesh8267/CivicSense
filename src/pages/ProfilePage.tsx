import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { LogOut, Shield, User, UserPlus } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { AuthUser, Language } from '../types';
import { CHENNAI_WARDS } from '../types';

export function ProfilePage({
  lang,
  user,
  onSetLang,
  onAuthenticated,
  onDemoCitizenLogin,
  onLogout,
  onOpenAdminPortal,
  onNotify,
}: {
  lang: Language;
  user: AuthUser | null;
  onSetLang: (l: Language) => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onDemoCitizenLogin: () => Promise<void>;
  onLogout: () => void;
  onOpenAdminPortal: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const t = UI_TEXT[lang].profile;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [ward, setWard] = useState(user?.ward || CHENNAI_WARDS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.token, res.user);
        onNotify('success', lang === 'ta' ? 'வெற்றிகரமாக உள்நுழைந்தீர்கள்.' : 'Signed in successfully.');
      } else {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, phone, ward, preferredLang: lang }),
        });
        onAuthenticated(res.token, res.user);
        onNotify('success', lang === 'ta' ? 'கணக்கு உருவாக்கப்பட்டது.' : 'Citizen account created.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      onAuthenticated(idToken, res.user);
      onNotify(
        'success',
        lang === 'ta' ? 'Google கணக்கு மூலம் வெற்றிகரமாக உள்நுழைந்தீர்கள்.' : 'Signed in with Google.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone, ward, preferred_lang: lang }),
      });
      onAuthenticated('', res.user);
      onNotify('success', t.savedSuccess);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <div className="max-w-2xl mx-auto pb-12 space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">{t.title}</h1>
          <p className="text-sm text-zinc-600 mt-1">{t.subtitle}</p>
        </div>

        <form onSubmit={handleSaveProfile} className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-100">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-violet-100 text-violet-800 flex items-center justify-center font-semibold">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div className="text-base font-semibold text-zinc-900">{user.name}</div>
                <div className="text-xs text-zinc-500">
                  {user.email} · {user.role === 'admin' ? 'Administrator' : 'Citizen'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-lg min-h-[38px]"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{UI_TEXT[lang].signOut}</span>
            </button>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-medium text-zinc-800 mb-1.5">
                {t.nameLabel}
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-sm font-medium text-zinc-800 mb-1.5">
                {t.phoneLabel}
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
              />
            </div>
            <div>
              <label htmlFor="prof-ward" className="block text-sm font-medium text-zinc-800 mb-1.5">
                {t.wardLabel}
              </label>
              <select
                id="prof-ward"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px] bg-white"
              >
                {CHENNAI_WARDS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-sm font-medium text-zinc-800 mb-1.5">{t.langLabel}</span>
              <div className="flex gap-2 p-1 bg-zinc-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onSetLang('en')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md ${
                    lang === 'en' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onSetLang('ta')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md ${
                    lang === 'ta' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  தமிழ்
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
            >
              {busy ? UI_TEXT[lang].loading : t.saveProfile}
            </button>
          </div>
        </form>

        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-violet-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-zinc-900">{UI_TEXT[lang].switchToAdmin}</p>
              <p className="text-xs text-zinc-600">
                {lang === 'ta'
                  ? 'நகராட்சி அலுவலர் பலகை மற்றும் புகார் நிர்வாகத்திற்குச் செல்லவும்.'
                  : 'Authorized municipal staff can access triage queues, maps, and analytics.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdminPortal}
            className="px-4 py-2 text-xs font-semibold text-violet-800 bg-white border border-violet-200 hover:bg-violet-50 rounded-lg whitespace-nowrap min-h-[40px]"
          >
            {UI_TEXT[lang].switchToAdmin}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto pb-12 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">{t.title}</h1>
        <p className="text-sm text-zinc-600 mt-1">{t.subtitle}</p>
      </div>

      <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex gap-1 p-1 bg-zinc-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 py-2 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 ${
              mode === 'login' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
            }`}
          >
            <User className="w-4 h-4" aria-hidden="true" />
            <span>{UI_TEXT[lang].signIn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`flex-1 py-2 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 ${
              mode === 'register' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
            }`}
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{t.createBtn}</span>
          </button>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleGoogleSignIn()}
          className="w-full py-2.5 px-4 text-sm font-semibold text-zinc-800 bg-white hover:bg-zinc-50 border border-zinc-300 rounded-xl min-h-[44px] inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
            <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
          </svg>
          <span>{t.continueWithGoogle}</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="grow border-t border-zinc-200" />
          <span className="px-3 text-xs text-zinc-400">{t.orEmailDivider}</span>
          <div className="grow border-t border-zinc-200" />
        </div>

        <form onSubmit={handleAuthSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-sm font-medium text-zinc-800 mb-1">
                {t.nameLabel}
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-zinc-800 mb-1">
              {t.emailLabel}
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-zinc-800 mb-1">
              {t.passwordLabel}
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
            />
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-phone" className="block text-sm font-medium text-zinc-800 mb-1">
                  {t.phoneLabel}
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                />
              </div>
              <div>
                <label htmlFor="auth-ward" className="block text-sm font-medium text-zinc-800 mb-1">
                  {t.wardLabel}
                </label>
                <select
                  id="auth-ward"
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px] bg-white"
                >
                  {CHENNAI_WARDS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
          >
            {busy ? UI_TEXT[lang].loading : mode === 'login' ? UI_TEXT[lang].signIn : t.createBtn}
          </button>
        </form>

        <div className="pt-4 border-t border-zinc-100 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => void onDemoCitizenLogin()}
            className="w-full py-2.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded-xl min-h-[40px]"
          >
            {UI_TEXT[lang].myComplaints.tryDemoCitizen}
          </button>
          <button
            type="button"
            onClick={onOpenAdminPortal}
            className="w-full py-2 text-xs font-medium text-zinc-600 hover:text-zinc-900 underline"
          >
            {UI_TEXT[lang].switchToAdmin}
          </button>
        </div>
      </div>
    </div>
  );
}
