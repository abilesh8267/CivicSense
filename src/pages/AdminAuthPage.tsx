import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import type { AuthUser, Language } from '../types';

export function AdminAuthPage({
  lang,
  onAuthenticated,
  onBackToCitizen,
  onNotify,
}: {
  lang: Language;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onBackToCitizen: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);
  const [adminEmailHint, setAdminEmailHint] = useState<string | null>(null);

  const [name, setName] = useState('Municipal Control Officer');
  const [email, setEmail] = useState('officer@civicsense.gov');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{
      envPasscodeConfigured: boolean;
      hasAdminAccount: boolean;
      requiresSetup: boolean;
      adminEmailHint: string | null;
    }>('/api/auth/admin-status')
      .then((res) => {
        setRequiresSetup(res.requiresSetup);
        setEnvPasscodeConfigured(res.envPasscodeConfigured);
        setAdminEmailHint(res.adminEmailHint);
        if (res.adminEmailHint) {
          setEmail(res.adminEmailHint);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to check admin status.');
      })
      .finally(() => setStatusLoading(false));
  }, []);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      onAuthenticated(res.token, res.user);
      onNotify('success', lang === 'ta' ? 'அலுவலர் கணக்கு அமைக்கப்பட்டது.' : 'Municipal admin access configured and signed in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify(envPasscodeConfigured ? { passcode } : { email, password }),
      });
      onAuthenticated(res.token, res.user);
      onNotify('success', lang === 'ta' ? 'அலுவலர் பக்கத்தில் உள்நுழைந்தீர்கள்.' : 'Signed in to Municipal Operations Console.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOfficerSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/firebase', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.user.role !== 'admin') {
        await signOut(auth).catch(() => {});
        setError(
          lang === 'ta'
            ? 'இந்த Google கணக்கிற்கு நகராட்சி அலுவலர் அனுமதி இல்லை. அலுவலர் கடவுச்சொல் மூலம் உள்நுழையவும்.'
            : 'This Google account does not have municipal officer privileges. Please sign in with the authorized officer account or use credentials below.'
        );
        return;
      }
      onAuthenticated(idToken, res.user);
      onNotify(
        'success',
        lang === 'ta' ? 'அலுவலர் பக்கத்தில் உள்நுழைந்தீர்கள்.' : 'Signed in to Municipal Operations Console.'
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

  return (
    <div className="max-w-md mx-auto py-8 space-y-5">
      <button
        type="button"
        onClick={onBackToCitizen}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>{UI_TEXT[lang].switchToCitizen}</span>
      </button>

      <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-7 shadow-xs">
        <div className="flex items-center gap-2.5 text-violet-800 mb-2">
          <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          <span className="text-xs font-semibold uppercase tracking-wider">
            {UI_TEXT[lang].admin.portalTitle}
          </span>
        </div>

        {statusLoading ? (
          <div className="py-8 text-sm text-zinc-500 text-center">{UI_TEXT[lang].loading}</div>
        ) : requiresSetup ? (
          <>
            <h1 className="text-xl font-bold text-zinc-900 mb-1.5">
              {lang === 'ta' ? 'முதல் முறை அலுவலர் கணக்கு அமைப்பு' : 'First-Time Municipal Admin Setup'}
            </h1>
            <p className="text-xs text-zinc-600 leading-relaxed mb-5">
              {lang === 'ta'
                ? 'முதல் நகராட்சி நிர்வாகக் கணக்கைப் பாதுகாப்பாக அமைக்கவும். இந்தக் கடவுச்சொல் சேவையகத்தில் குறியாக்கம் செய்து சேமிக்கப்படும்.'
                : 'Claim the primary municipal administrator account by choosing a secure password (minimum 8 characters). This one-time setup locks automatically once claimed.'}
            </p>

            {error && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                {error}
              </div>
            )}

            <form onSubmit={handleClaim} className="space-y-4">
              <div>
                <label htmlFor="claim-name" className="block text-sm font-medium text-zinc-800 mb-1">
                  Officer Name
                </label>
                <input
                  id="claim-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                />
              </div>
              <div>
                <label htmlFor="claim-email" className="block text-sm font-medium text-zinc-800 mb-1">
                  Municipal Email
                </label>
                <input
                  id="claim-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                />
              </div>
              <div>
                <label htmlFor="claim-password" className="block text-sm font-medium text-zinc-800 mb-1">
                  Create Admin Password (min. 8 chars)
                </label>
                <input
                  id="claim-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter a strong password"
                  className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
              >
                {busy ? UI_TEXT[lang].loading : 'Claim Admin Access & Continue'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold text-zinc-900 mb-1.5">
              {lang === 'ta' ? 'நகராட்சி அலுவலர் உள்நுழைவு' : 'Municipal Officer Sign In'}
            </h1>
            <p className="text-xs text-zinc-600 mb-5">
              {envPasscodeConfigured
                ? 'Enter the configured municipal administrator passcode.'
                : `Sign in with your administrator credentials${adminEmailHint ? ` (${adminEmailHint})` : ''}.`}
            </p>

            {error && (
              <div role="alert" className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              {envPasscodeConfigured ? (
                <div>
                  <label htmlFor="admin-passcode" className="block text-sm font-medium text-zinc-800 mb-1">
                    Administrator Passcode
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="admin-passcode"
                      type="password"
                      required
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="admin-email" className="block text-sm font-medium text-zinc-800 mb-1">
                      Municipal Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-password" className="block text-sm font-medium text-zinc-800 mb-1">
                      Password
                    </label>
                    <input
                      id="admin-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-zinc-300 rounded-lg min-h-[44px]"
                    />
                  </div>
                </>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 text-sm font-semibold text-white bg-violet-700 hover:bg-violet-800 rounded-xl min-h-[44px] disabled:opacity-60"
              >
                {busy ? UI_TEXT[lang].loading : UI_TEXT[lang].signIn}
              </button>
            </form>
          </>
        )}

        {!statusLoading && (
          <div className="mt-5 pt-5 border-t border-zinc-100 space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleOfficerSignIn()}
              className="w-full py-2.5 px-4 text-xs font-semibold text-zinc-800 bg-zinc-50 hover:bg-zinc-100 border border-zinc-300 rounded-xl min-h-[42px] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              <span>
                {lang === 'ta' ? 'அலுவலர் Google கணக்கு மூலம் உள்நுழைக' : 'Sign in with Authorized Officer Google Account'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
