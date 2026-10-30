import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { ArrowLeft, ArrowUpRight, CheckCircle2, Eye, EyeOff, GraduationCap, KeyRound, Mail, ShieldCheck, Sparkles } from 'lucide-react';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });

function Brand() {
  return <div className="brand"><span className="brand-icon"><GraduationCap /></span>Campus<span>Exam</span></div>;
}

function PasswordField({ label, value, onChange, autoComplete = 'current-password', required = true, minLength }) {
  const [visible, setVisible] = useState(false);
  return <div className="auth-field">
    <label>{label}</label>
    <div className="auth-password-wrap">
      <input type={visible ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} required={required} minLength={minLength} />
      <button type="button" className="password-toggle" onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
    </div>
  </div>;
}

export default function AuthScreens({ onLogin }) {
  const [screen, setScreen] = useState(() => new URLSearchParams(window.location.search).has('token') ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('Student');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [devResetUrl, setDevResetUrl] = useState('');
  const resetToken = useMemo(() => new URLSearchParams(window.location.search).get('token') || '', []);
  useEffect(() => {
    if (resetToken) window.history.replaceState({}, '', window.location.pathname);
  }, [resetToken]);

  function go(next) {
    setError(''); setNotice(''); setDevResetUrl(''); setScreen(next);
    if (next !== 'reset') window.history.replaceState({}, '', window.location.pathname);
  }

  async function requestAccount(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    if (newPassword !== confirmPassword) { setError('The passwords do not match.'); setBusy(false); return; }
    try {
      const response = await api.post('/auth/register', { name, email, password: newPassword, role, department });
      setNotice(response.data.message || 'Your account request has been sent to an Admin for approval.');
      setPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (err) { setError(err.response?.data?.message || 'Could not submit the request. Please try again.'); }
    finally { setBusy(false); }
  }

  async function signIn(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const response = await api.post('/auth/login', { email, password });
      onLogin(response.data.token, response.data.user);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to sign in. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function requestReset(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice(''); setDevResetUrl('');
    try {
      const response = await api.post('/auth/forgot-password', { email });
      setNotice(response.data.message || 'If an account matches that email, password-reset instructions will be sent.');
      if (response.data.developmentResetUrl && import.meta.env.DEV) setDevResetUrl(response.data.developmentResetUrl);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not process the request. Please try again.');
    } finally { setBusy(false); }
  }

  async function resetPassword(e) {
    e.preventDefault(); setError(''); setNotice('');
    if (newPassword !== confirmPassword) { setError('The passwords do not match.'); return; }
    if (!resetToken) { setError('This reset link is missing its token. Request a new link.'); return; }
    setBusy(true);
    try {
      const response = await api.post('/auth/reset-password', { token: resetToken, password: newPassword });
      setNotice(response.data.message || 'Password updated. You can sign in with your new password.');
      setPassword(''); setNewPassword(''); setConfirmPassword('');
      window.history.replaceState({}, '', window.location.pathname);
      setScreen('login');
    } catch (err) {
      setError(err.response?.data?.message || 'This reset link may be invalid or expired. Request another link.');
    } finally { setBusy(false); }
  }

  const isLogin = screen === 'login';
  const isForgot = screen === 'forgot';
  const isRegister = screen === 'register';
  const title = isLogin ? 'Welcome back' : isForgot ? 'Reset your password' : isRegister ? 'Request an account' : 'Create a new password';
  const subtitle = isLogin ? 'Sign in with your institution-issued account to continue.' : isForgot ? 'Enter your campus email. If the account exists, we will send password-reset instructions.' : isRegister ? 'Submit your details. An Admin must approve your request before an account is created.' : 'Choose a strong password you have not used before.';

  return <div className="login-shell auth-shell">
    <section className="login-art auth-art">
      <Brand />
      <div className="art-copy">
        <div className="eyebrow">ENGINEERING EXAMINATION OPERATIONS</div>
        <h1>One campus.<br/>Every exam,<br/><span>in sync.</span></h1>
        <p>Securely manage faculty allocations, question-paper approvals, tablet-based answer sheets, evaluations and results in one connected workspace.</p>
        <div className="auth-feature-list">
          <div><ShieldCheck size={18}/><span><b>Role-based access</b><small>Each user sees the right workspace</small></span></div>
          <div><KeyRound size={18}/><span><b>Account recovery</b><small>Time-limited password reset links</small></span></div>
          <div><Sparkles size={18}/><span><b>Exam lifecycle</b><small>From paper preparation to results</small></span></div>
        </div>
      </div>
      <div className="art-foot">CAMPUS OPERATIONS PLATFORM <span>● SECURITY-FIRST WORKSPACE</span></div>
    </section>
    <section className="login-panel auth-panel">
      <div className="login-card auth-card">
        <div className="mobile-brand"><GraduationCap/> CampusExam</div>
        <div className="auth-step-icon">{isLogin ? <ShieldCheck/> : isForgot ? <Mail/> : isRegister ? <GraduationCap/> : <KeyRound/>}</div>
        <div className="eyebrow">{isLogin ? 'SECURE SIGN IN' : isForgot ? 'ACCOUNT RECOVERY' : isRegister ? 'ADMIN-APPROVED REGISTRATION' : 'PASSWORD RESET'}</div>
        <h2>{title}</h2>
        <p className="muted">{subtitle}</p>
        {isRegister && <form onSubmit={requestAccount}>
          <div className="auth-field"><label htmlFor="register-name">Full name</label><input id="register-name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={120} required /></div>
          <div className="auth-field"><label htmlFor="register-email">Institution email</label><input id="register-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@college.edu" required /></div>
          <div className="auth-field"><label htmlFor="register-role">Requested role</label><select id="register-role" value={role} onChange={e => setRole(e.target.value)} required><option value="Student">Student</option><option value="Teacher">Teacher</option><option value="HOD">HOD</option></select><small>Admin accounts can only be created by an existing Admin.</small></div>
          <div className="auth-field"><label htmlFor="register-department">Department</label><input id="register-department" value={department} onChange={e => setDepartment(e.target.value)} maxLength={120} placeholder="e.g. Computer Science" /></div>
          <PasswordField label="Create password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          <PasswordField label="Confirm password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          <p className="password-guidance">Use at least 10 characters, including uppercase and lowercase letters, a number and a symbol.</p>
          <button className="primary full auth-submit" disabled={busy}>{busy ? 'Submitting request…' : 'Send for Admin approval'} <ArrowUpRight size={17}/></button>
          <button type="button" className="auth-back" onClick={() => go('login')}><ArrowLeft size={15}/> Back to sign in</button>
        </form>}
        {isLogin && <form onSubmit={signIn}>
          <div className="auth-field"><label htmlFor="login-email">Institution email</label><input id="login-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" placeholder="you@college.edu" required /></div>
          <PasswordField label="Password" value={password} onChange={e => setPassword(e.target.value)} />
          <div className="auth-inline"><span className="auth-security"><ShieldCheck size={14}/> Protected sign-in</span><button type="button" className="auth-link" onClick={() => go('forgot')}>Forgot password?</button></div>
          <button className="primary full auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to CampusExam'} <ArrowUpRight size={17}/></button>
          <button type="button" className="auth-back" onClick={() => go('register')}>Request a new account</button>
        </form>}
        {isForgot && <form onSubmit={requestReset}>
          <div className="auth-field"><label htmlFor="reset-email">Institution email</label><input id="reset-email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@college.edu" required /></div>
          <button className="primary full auth-submit" disabled={busy}>{busy ? 'Requesting link…' : 'Send reset instructions'} <ArrowUpRight size={17}/></button>
          <button type="button" className="auth-back" onClick={() => go('login')}><ArrowLeft size={15}/> Back to sign in</button>
        </form>}
        {screen === 'reset' && <form onSubmit={resetPassword}>
          <PasswordField label="New password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          <p className="password-guidance">Use at least 10 characters, with a mix of letters, numbers and symbols.</p>
          <PasswordField label="Confirm new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={10} />
          <button className="primary full auth-submit" disabled={busy}>{busy ? 'Updating password…' : 'Update password'} <CheckCircle2 size={17}/></button>
          <button type="button" className="auth-back" onClick={() => go('forgot')}><ArrowLeft size={15}/> Request another link</button>
        </form>}
        {error && <div className="error auth-message" role="alert">{error}</div>}
        {notice && <div className="success-message" role="status"><CheckCircle2 size={17}/><span>{notice}</span></div>}
        {devResetUrl && <div className="dev-reset-box"><b>Local development link</b><p>Email delivery is not configured. Open this one-time link to finish testing password recovery.</p><a href={devResetUrl}>Open password reset <ArrowUpRight size={14}/></a></div>}
        <div className="auth-bottom-note"><ShieldCheck size={15}/><span>Your password is never displayed on this page. Use credentials issued by your college administrator.</span></div>
      </div>
    </section>
  </div>;
}
