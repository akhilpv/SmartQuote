import { useState, type FormEvent } from "react";
import { Building2, Eye, EyeOff, Lock, LogIn, Mail, Phone, User, UserPlus } from "lucide-react";
import {
  formatAuthError,
  registerWithEmail,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
} from "../lib/firebase";

interface AuthPageProps {
  initialMode?: "login" | "register";
}

export default function AuthPage({ initialMode = "login" }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Registration state
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!loginEmail.trim() || !loginPassword) {
      setErrorMsg("Please enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      await signInWithEmail(loginEmail, loginPassword);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!fullName.trim()) {
      setErrorMsg("Please enter your full name.");
      return;
    }
    if (!companyName.trim()) {
      setErrorMsg("Please enter your company name.");
      return;
    }
    if (!regEmail.trim() || !regEmail.includes("@")) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }
    if (regPassword !== regConfirm) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      await registerWithEmail({
        fullName: fullName.trim(),
        companyName: companyName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim() || undefined,
        password: regPassword,
      });
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!loginEmail.trim()) {
      setErrorMsg("Enter your email address above first, then click Forgot Password.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(loginEmail);
      setInfoMsg(`Password reset email sent to ${loginEmail.trim()}.`);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="panel auth-card">
        <div className="auth-header">
          <div className="auth-brand-row">
            <span className="auth-badge">SQ</span>
            <div>
              <div className="auth-company-title">{companyName.trim() || "SmartQuote"}</div>
              <div className="muted" style={{ fontSize: 11 }}>
                SmartQuote · Construction Estimation &amp; Site Forms
              </div>
            </div>
          </div>

          <div className="segmented-control" style={{ width: "100%", marginTop: 14 }}>
            <button
              type="button"
              style={{ flex: 1, justifyContent: "center" }}
              className={mode === "login" ? "active" : ""}
              onClick={() => switchMode("login")}
            >
              <LogIn size={14} /> Sign In
            </button>
            <button
              type="button"
              style={{ flex: 1, justifyContent: "center" }}
              className={mode === "register" ? "active" : ""}
              onClick={() => switchMode("register")}
            >
              <UserPlus size={14} /> Create Account
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="auth-alert error" role="alert">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="auth-alert info" role="status">
            {infoMsg}
          </div>
        )}

        {mode === "login" ? (
          <form onSubmit={handleLoginSubmit} noValidate>
            <div className="field">
              <label htmlFor="login-email">Email Address</label>
              <div className="auth-input-wrap">
                <Mail size={14} className="auth-input-icon" />
                <input
                  id="login-email"
                  type="email"
                  className="input auth-input"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="field">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <label htmlFor="login-password">Password</label>
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={handleForgotPassword}
                  disabled={busy}
                >
                  Forgot password?
                </button>
              </div>
              <div className="auth-input-wrap">
                <Lock size={14} className="auth-input-icon" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  className="input auth-input"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn"
              style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
              disabled={busy}
            >
              <LogIn size={15} /> {busy ? "Signing in…" : "Sign In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} noValidate>
            <div className="field">
              <label htmlFor="reg-name">Full Name</label>
              <div className="auth-input-wrap">
                <User size={14} className="auth-input-icon" />
                <input
                  id="reg-name"
                  type="text"
                  className="input auth-input"
                  autoComplete="name"
                  maxLength={100}
                  placeholder="e.g. Akhil PV"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="reg-company">Company Name (shown in header &amp; exports)</label>
              <div className="auth-input-wrap">
                <Building2 size={14} className="auth-input-icon" />
                <input
                  id="reg-company"
                  type="text"
                  className="input auth-input"
                  autoComplete="organization"
                  maxLength={120}
                  placeholder="e.g. Apex Civil Builders Pvt Ltd"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="reg-email">Work Email</label>
                <div className="auth-input-wrap">
                  <Mail size={14} className="auth-input-icon" />
                  <input
                    id="reg-email"
                    type="email"
                    className="input auth-input"
                    autoComplete="email"
                    maxLength={160}
                    placeholder="name@company.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-phone">Phone (optional)</label>
                <div className="auth-input-wrap">
                  <Phone size={14} className="auth-input-icon" />
                  <input
                    id="reg-phone"
                    type="tel"
                    className="input auth-input"
                    autoComplete="tel"
                    maxLength={40}
                    placeholder="+91 98470 11223"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label htmlFor="reg-password">Password</label>
                <div className="auth-input-wrap">
                  <Lock size={14} className="auth-input-icon" />
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    className="input auth-input"
                    autoComplete="new-password"
                    placeholder="Min 6 characters"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-confirm">Confirm Password</label>
                <div className="auth-input-wrap">
                  <Lock size={14} className="auth-input-icon" />
                  <input
                    id="reg-confirm"
                    type={showPassword ? "text" : "password"}
                    className="input auth-input"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    disabled={busy}
                  />
                </div>
              </div>
            </div>

            <div className="muted" style={{ fontSize: 11.5, marginBottom: 10 }}>
              New accounts start with <strong>Viewer</strong> access. An Admin or Project Manager can update your role afterwards.
            </div>

            <button
              type="submit"
              className="btn"
              style={{ width: "100%", justifyContent: "center", marginTop: 4 }}
              disabled={busy}
            >
              <UserPlus size={15} /> {busy ? "Creating account…" : "Create Account"}
            </button>
          </form>
        )}

        <div className="auth-divider">
          <span>or</span>
        </div>

        <button
          type="button"
          className="btn secondary"
          style={{ width: "100%", justifyContent: "center" }}
          onClick={handleGoogleSignIn}
          disabled={busy}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>{mode === "register" ? "Sign up with Google" : "Continue with Google"}</span>
        </button>

        <div className="muted" style={{ textAlign: "center", fontSize: 12, marginTop: 14 }}>
          {mode === "login" ? (
            <>
              New to SmartQuote?{" "}
              <button type="button" className="auth-link-btn" onClick={() => switchMode("register")}>
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button type="button" className="auth-link-btn" onClick={() => switchMode("login")}>
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
