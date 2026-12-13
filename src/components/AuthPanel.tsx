import { FormEvent, useState } from 'react';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  KeyRound,
  Mail,
  ShieldCheck,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';
import { MivtzahBrandMark } from './MivtzahLogo';
import { EditableText } from './AdminEditable';

type AuthMode = 'signin' | 'signup' | 'reset';
export type PortalChoice = 'shliach' | 'volunteer';

interface AuthPanelProps {
  onClose?: () => void;
  isModal?: boolean;
  sessionNotice?: string | null;
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email or password. Please check your credentials or reset your password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled in Firebase Console yet. Enable it under Authentication > Sign-in method > Email/Password, or continue with Google Sign-In below.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in window was closed before completing.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

function preparePortalSessionChoice(selectedPortal: PortalChoice, isSignUp: boolean) {
  try {
    localStorage.setItem('mivtzah_portal_choice', selectedPortal);
    localStorage.setItem('mivtzah_is_signup', isSignUp ? '1' : '0');
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith('mivtzah_tab_session_')) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage unavailability
  }
}

export function AuthPanel({ onClose, isModal = false, sessionNotice }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [selectedPortal, setSelectedPortal] = useState<PortalChoice>(() => {
    try {
      const saved = localStorage.getItem('mivtzah_portal_choice');
      return saved === 'volunteer' ? 'volunteer' : 'shliach';
    } catch {
      return 'shliach';
    }
  });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setBusy(true);
    setError(null);
    setInfoMessage(null);
    try {
      const effectivePortal: PortalChoice = mode === 'signup' ? 'shliach' : selectedPortal;
      preparePortalSessionChoice(effectivePortal, mode === 'signup');
      await setPersistence(auth, browserLocalPersistence);
      await signInWithPopup(auth, googleProvider);
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setBusy(true);
    try {
      await setPersistence(auth, browserLocalPersistence);

      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMessage(`Password reset link sent to ${trimmedEmail}. Check your inbox.`);
        setBusy(false);
        return;
      }

      if (mode === 'signup') {
        if (!name.trim()) {
          setError('Please enter your full name.');
          setBusy(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          setBusy(false);
          return;
        }
        preparePortalSessionChoice('shliach', true);
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user);
        setInfoMessage('Shliach account created. A verification link was sent to your email.');
        onClose?.();
        return;
      }

      // Sign in
      preparePortalSessionChoice(selectedPortal, false);
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  const card = (
    <div className="w-full max-w-[440px] rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 lg:hidden mb-3">
            <MivtzahBrandMark size="sm" />
            <span className="font-display text-sm font-bold tracking-tight text-slate-900">
              <EditableText textKey="brand_title" defaultText="Mivtzah Route" />
            </span>
          </div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {mode === 'signin' && (
              <EditableText textKey="auth_title_signin" defaultText="Welcome back" />
            )}
            {mode === 'signup' && (
              <EditableText textKey="auth_title_signup" defaultText="Create your account" />
            )}
            {mode === 'reset' && (
              <EditableText textKey="auth_title_reset" defaultText="Reset your password" />
            )}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            {mode === 'signin' && (
              <EditableText
                textKey="auth_sub_signin"
                multiline
                defaultText="Sign in to your Shliach or Volunteer portal."
              />
            )}
            {mode === 'signup' && (
              <EditableText
                textKey="auth_sub_signup"
                multiline
                defaultText="Start on the Starters plan and manage routes in minutes."
              />
            )}
            {mode === 'reset' && (
              <EditableText
                textKey="auth_sub_reset"
                multiline
                defaultText="Enter your email to receive a password reset link."
              />
            )}
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {sessionNotice && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>{sessionNotice}</span>
        </div>
      )}

      {/* Mode Switcher */}
      <div
        className="mt-5 flex gap-1 rounded-xl bg-slate-100 p-1"
        role="tablist"
        aria-label="Authentication options"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signin'}
          onClick={() => {
            setMode('signin');
            setError(null);
            setInfoMessage(null);
          }}
          className={`flex-1 min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'signin'
              ? 'bg-white text-[#005147] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <EditableText textKey="auth_tab_signin" defaultText="Sign In" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => {
            setMode('signup');
            setError(null);
            setInfoMessage(null);
          }}
          className={`flex-1 min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'signup'
              ? 'bg-white text-[#005147] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <EditableText textKey="auth_tab_signup" defaultText="Sign Up" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'reset'}
          onClick={() => {
            setMode('reset');
            setError(null);
            setInfoMessage(null);
          }}
          className={`flex-1 min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            mode === 'reset'
              ? 'bg-white text-[#005147] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <EditableText textKey="auth_tab_reset" defaultText="Reset" />
        </button>
      </div>

      {/* Portal Selector for Sign In */}
      {mode === 'signin' && (
        <div className="mt-4">
          <span className="block text-xs font-semibold text-slate-700 mb-2">
            <EditableText textKey="auth_select_portal" defaultText="Select Portal" />
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPortal('shliach')}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                selectedPortal === 'shliach'
                  ? 'border-[#0D7A6B] bg-teal-50/70 ring-1 ring-[#0D7A6B]'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Building2 className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
                <EditableText textKey="auth_portal_shliach_title" defaultText="Shliach" />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                <EditableText textKey="auth_portal_shliach_desc" defaultText="Routes, contacts & team" />
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPortal('volunteer')}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                selectedPortal === 'volunteer'
                  ? 'border-[#0D7A6B] bg-teal-50/70 ring-1 ring-[#0D7A6B]'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Truck className="h-3.5 w-3.5 text-[#0D7A6B]" aria-hidden="true" />
                <EditableText textKey="auth_portal_volunteer_title" defaultText="Volunteer" />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                <EditableText textKey="auth_portal_volunteer_desc" defaultText="Drive route & check in" />
              </p>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 leading-relaxed"
        >
          {error}
        </div>
      )}

      {infoMessage && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 leading-relaxed"
        >
          {infoMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              <EditableText textKey="auth_label_fullname" defaultText="Full Name" />
            </label>
            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rabbi Mendel / Sarah Goldstein"
              required
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A6B] focus:ring-1 focus:ring-[#0D7A6B] focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
            <EditableText textKey="auth_label_email" defaultText="Email Address" />
          </label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="dispatcher@mivtzah.org"
              required
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A6B] focus:ring-1 focus:ring-[#0D7A6B] focus:outline-none"
            />
          </div>
        </div>

        {mode !== 'reset' && (
          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              <EditableText textKey="auth_label_password" defaultText="Password" />
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                required
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A6B] focus:ring-1 focus:ring-[#0D7A6B] focus:outline-none"
              />
            </div>
          </div>
        )}

        {mode === 'signup' && (
          <div>
            <label
              htmlFor="auth-confirm-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              <EditableText textKey="auth_label_confirm_password" defaultText="Confirm Password" />
            </label>
            <input
              id="auth-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              required
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A6B] focus:ring-1 focus:ring-[#0D7A6B] focus:outline-none"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full bg-[#0D7A6B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A6357] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {mode === 'signin' && (
            <>
              <span>
                {busy ? (
                  'Signing in...'
                ) : selectedPortal === 'shliach' ? (
                  <EditableText textKey="auth_cta_signin_shliach" defaultText="Sign In as Shliach" />
                ) : (
                  <EditableText textKey="auth_cta_signin_volunteer" defaultText="Sign In as Volunteer" />
                )}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
          {mode === 'signup' && (
            <>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>
                {busy ? (
                  'Creating account...'
                ) : (
                  <EditableText textKey="auth_cta_signup" defaultText="Create Account" />
                )}
              </span>
            </>
          )}
          {mode === 'reset' && (
            <span>
              {busy ? (
                'Sending link...'
              ) : (
                <EditableText textKey="auth_cta_reset" defaultText="Send Reset Email" />
              )}
            </span>
          )}
        </button>
      </form>

      {mode !== 'reset' && (
        <>
          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4 text-[#0D7A6B]" aria-hidden="true" />
            <span>
              <EditableText textKey="auth_cta_google_prefix" defaultText="Continue with Google" /> (
              {mode === 'signup' ? 'Shliach' : selectedPortal === 'shliach' ? 'Shliach' : 'Volunteer'}
              )
            </span>
          </button>
        </>
      )}
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]">
        {card}
      </div>
    );
  }

  return card;
}
