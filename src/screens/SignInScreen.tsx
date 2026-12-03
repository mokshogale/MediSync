import { useState, type FormEvent } from 'react';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AuthUser, TenantInfo } from '../types.ts';

const CLINIC_HERO_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrCxBoY2yH-39hc7O033NKLWnPp48obu33uvjhLTi97feT1P9jjMIufaOehZXModOmSpN1dH4R6g8V87OYmPqsfcgKeBhD7NbmC2kLauaHCkp7Kug2KPhMBS6ZkP_OQ7wfVPk4YS4H6C9m7uboYrwYcxbATNM8p0jwFd3wtzMbbWJq_8hWoo-gLeTdF44UXb3Hvf7YdzI_F58hdT0hIutqGh_e2bml1_RfVZkGoi97N7NBqAOyE';

interface LoginResponse {
  token: string;
  user: AuthUser;
  tenant: TenantInfo;
}

interface SignInScreenProps {
  onAuthenticated: (user: AuthUser, tenant: TenantInfo) => void;
}

export function SignInScreen({ onAuthenticated }: SignInScreenProps) {
  const [tab, setTab] = useState<'signin' | 'reset' | 'register'>('signin');
  const [email, setEmail] = useState('riya.sharma@arogyaclinic.in');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  // Reset password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetMessage, setResetMessage] = useState('');

  // Patient self-registration state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAge, setRegAge] = useState('32');
  const [regGender, setRegGender] = useState('Female');
  const [regPassword, setRegPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your work email and password, or use a quick role preview below.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.tenant);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoRole(targetEmail: string) {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/v1/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.tenant);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start preview session.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setResetMessage('');
    if (!resetEmail.trim()) {
      setError('Please enter your verified email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; previewResetToken?: string }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      setResetMessage(res.message);
      if (res.previewResetToken) {
        setResetToken(res.previewResetToken);
        setResetStep('confirm');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      setResetMessage(res.message);
      setResetStep('request');
      setNewPassword('');
      setTab('signin');
      setEmail(resetEmail.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName.trim(),
          email: regEmail.trim(),
          phone: regPhone.trim(),
          age: Number(regAge),
          gender: regGender,
          password: regPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.tenant);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-light-surface text-light-on-surface">
      {/* Left Brand & Facility Context */}
      <aside className="lg:col-span-5 bg-light-primary text-light-on-primary p-8 lg:p-12 flex flex-col justify-between gap-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-light-primary-container flex items-center justify-center">
            <span className="material-symbols-outlined text-light-on-primary-container">local_hospital</span>
          </div>
          <div>
            <p className="font-headline text-headline-sm text-light-on-primary">MediSync</p>
            <p className="font-body text-body-sm text-light-on-primary-container">Clinical Operations Platform</p>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="rounded-md overflow-hidden border border-light-primary-container bg-light-primary-container">
            {!heroImgFailed ? (
              <img
                src={CLINIC_HERO_URL}
                alt="Arogya Polyclinic reception area"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-56 object-cover"
              />
            ) : (
              <div className="w-full h-56 flex flex-col items-center justify-center gap-2 text-light-on-primary-container">
                <span className="material-symbols-outlined text-4xl">local_hospital</span>
                <span className="font-body text-label-md">Arogya Polyclinic &amp; Diagnostics</span>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-lg text-light-on-primary text-balance">
              One dependable record from front desk to consultation.
            </h1>
            <p className="font-body text-body-md text-light-on-primary-container text-pretty">
              Role-based access for administrators, consulting doctors, receptionists, and patients at Arogya
              Polyclinic &amp; Diagnostics, Nashik.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-light-primary-container">
          <span className="font-body text-body-sm text-light-on-primary-container">
            Session security: HTTPS • Role-scoped RBAC
          </span>
          <span className="font-mono text-mono-sm text-light-on-primary-container">v1.0 MVP</span>
        </div>
      </aside>

      {/* Right Auth Card */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12 bg-light-surface">
        <div className="w-full max-w-md bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-8 flex flex-col gap-6">
          <div className="flex items-center justify-between border-b border-light-outline-variant pb-4 gap-2">
            <div className="flex gap-4">
              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setError('');
                }}
                className={`pb-2 border-b-2 transition-colors ${
                  tab === 'signin'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-body text-label-lg whitespace-nowrap">Sign in</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('reset');
                  setError('');
                }}
                className={`pb-2 border-b-2 transition-colors ${
                  tab === 'reset'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-body text-label-lg whitespace-nowrap">Reset password</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
                className={`pb-2 border-b-2 transition-colors ${
                  tab === 'register'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="font-body text-label-lg whitespace-nowrap">Patient sign up</span>
              </button>
            </div>
            <span className="font-body text-label-sm px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container whitespace-nowrap">
              Arogya Clinic
            </span>
          </div>

          {error && (
            <div role="alert" className="rounded p-3 bg-light-error-container text-light-on-error-container flex items-start gap-2">
              <span className="material-symbols-outlined shrink-0">error</span>
              <span className="font-body text-body-sm">{error}</span>
            </div>
          )}

          {resetMessage && tab === 'signin' && (
            <div className="rounded p-3 bg-success-container text-on-success-container flex items-center gap-2">
              <span className="material-symbols-outlined">check_circle</span>
              <span className="font-body text-body-sm">{resetMessage}</span>
            </div>
          )}

          {/* Sign In Panel */}
          {tab === 'signin' && (
            <form className="flex flex-col gap-5" onSubmit={handleSignIn}>
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">Sign in to MediSync</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  You will be routed to your assigned role workspace automatically.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-body text-label-md text-light-on-surface">Email or staff ID</span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-light-outline absolute left-3 pointer-events-none" aria-hidden="true">
                    person
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@arogyaclinic.in"
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-3.5 py-2.5 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-body text-label-md text-light-on-surface">Password</span>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('reset');
                      setResetEmail(email);
                      setError('');
                    }}
                    className="text-light-primary hover:underline"
                  >
                    <span className="font-body text-label-sm">Forgot password?</span>
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-light-outline absolute left-3 pointer-events-none" aria-hidden="true">
                    lock
                  </span>
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (or use Quick role preview)"
                    autoComplete="current-password"
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-10 py-2.5 text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                  />
                  <button
                    type="button"
                    aria-label="Toggle password visibility"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3 text-light-outline hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined">{showPw ? 'visibility_off' : 'visibility'}</span>
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors disabled:opacity-60"
              >
                <span className="font-body text-label-lg">{loading ? 'Signing in...' : 'Sign in to workspace'}</span>
              </button>

              <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-2">
                <span className="font-body text-label-sm text-light-on-surface-variant">Quick role preview</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoRole('riya.sharma@arogyaclinic.in')}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-center transition-colors"
                  >
                    <span className="font-body text-label-md text-light-on-surface">Admin (Riya)</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoRole('arjun.mehta@arogyaclinic.in')}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-center transition-colors"
                  >
                    <span className="font-body text-label-md text-light-on-surface">Doctor (Dr. Arjun)</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoRole('neha.patil@arogyaclinic.in')}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-center transition-colors"
                  >
                    <span className="font-body text-label-md text-light-on-surface">Receptionist (Neha)</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoRole('sameer.kulkarni@example.in')}
                    className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-center transition-colors"
                  >
                    <span className="font-body text-label-md text-light-on-surface">Patient (Sameer)</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Password Reset Panel */}
          {tab === 'reset' && (
            <form
              className="flex flex-col gap-5"
              onSubmit={resetStep === 'request' ? handleRequestReset : handleConfirmReset}
            >
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">Reset your password</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  If an active account matches your verified email, a single-use reset token valid for 15 minutes will
                  be issued.
                </p>
              </div>

              {resetMessage && (
                <div className="rounded p-3 bg-light-secondary-container text-light-on-secondary-container flex items-start gap-2">
                  <span className="material-symbols-outlined shrink-0">mail</span>
                  <span className="font-body text-body-sm">{resetMessage}</span>
                </div>
              )}

              {resetStep === 'request' ? (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">Verified email address</span>
                    <div className="relative flex items-center">
                      <span className="material-symbols-outlined text-light-outline absolute left-3 pointer-events-none">
                        mail
                      </span>
                      <input
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="you@arogyaclinic.in"
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-3.5 py-2.5 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary"
                      />
                    </div>
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
                  >
                    <span className="font-body text-label-lg">{loading ? 'Issuing token...' : 'Send reset link'}</span>
                  </button>
                </>
              ) : (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">Single-use reset token</span>
                    <input
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 text-mono-sm font-mono text-light-on-surface"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-body text-label-md text-light-on-surface">New password (min 8 chars)</span>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 text-body-md text-light-on-surface"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors"
                  >
                    <span className="font-body text-label-lg">{loading ? 'Updating...' : 'Set new password'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setTab('signin');
                  setResetStep('request');
                  setError('');
                }}
                className="text-center text-light-primary hover:underline"
              >
                <span className="font-body text-label-md">Back to sign in</span>
              </button>
            </form>
          )}

          {/* Patient Self-Registration Panel */}
          {tab === 'register' && (
            <form className="flex flex-col gap-4" onSubmit={handleRegister}>
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">Patient self-registration</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Create your portal account to book consultations and download prescriptions.
                </p>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md text-light-on-surface">Full name *</span>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g., Priya Deshpande"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md text-light-on-surface">Email *</span>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="you@example.in"
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md text-light-on-surface">Mobile *</span>
                  <input
                    type="tel"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+91 98230 00000"
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md text-light-on-surface">Age *</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={regAge}
                    onChange={(e) => setRegAge(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-body text-label-md text-light-on-surface">Gender *</span>
                  <select
                    value={regGender}
                    onChange={(e) => setRegGender(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-body text-label-md text-light-on-surface">Password (min 8 chars) *</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container font-body text-label-lg"
              >
                {loading ? 'Creating account...' : 'Create patient account'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
