import { useState } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { LogOut, Plus, Settings, ShieldAlert } from "lucide-react";
import Dashboard from "./pages/Dashboard";
import ProjectsPage from "./pages/ProjectsPage";
import EstimatesPage from "./pages/EstimatesPage";
import EstimateEditor from "./pages/EstimateEditor";
import BuilderPage from "./pages/BuilderPage";
import FormsPage from "./pages/FormsPage";
import RateMasterPage from "./pages/RateMasterPage";
import SettingsPage from "./pages/SettingsPage";
import AuthPage from "./pages/AuthPage";
import NewEstimateModal from "./components/NewEstimateModal";
import { AuthProvider, useAuth } from "./components/AuthContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { getPermissions, useAppStore } from "./lib/store";

function Layout({ children }: { children: React.ReactNode }) {
  const company = useAppStore((s) => s.company);
  const { firebaseUser, account, effectiveRole, signOut } = useAuth();
  const perms = getPermissions(effectiveRole);
  const [newQuoteOpen, setNewQuoteOpen] = useState(false);

  const userLabel =
    account?.displayName ||
    firebaseUser?.displayName ||
    firebaseUser?.email?.split("@")[0] ||
    "User";

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="brand" title={`${company.name?.trim() || "Company"} · SmartQuote`}>
          {company.logoDataUrl && (
            <img src={company.logoDataUrl} alt="" className="brand-logo" />
          )}
          <span className="brand-text">
            <span className="brand-company">{company.name?.trim() || "Company Name"}</span>
            <span className="brand-software">SmartQuote</span>
          </span>
        </Link>

        <nav className="topnav" aria-label="Primary Navigation">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/estimates">Estimates</NavLink>
          <NavLink to="/projects">Projects</NavLink>
          <NavLink to="/forms">Forms</NavLink>
          <NavLink to="/rate-master">Rates</NavLink>
        </nav>

        <div className="topbar-actions">
          {perms.canEditEstimates && (
            <button
              type="button"
              className="btn small topbar-cta"
              onClick={() => setNewQuoteOpen(true)}
            >
              <Plus size={14} /> New Quote
            </button>
          )}
          <Link to="/settings" className="topbar-icon-link" title="Company Settings & Roles">
            <Settings size={16} />
          </Link>
          {userLabel && (
            <span className="topbar-user" title={firebaseUser?.email ?? userLabel}>
              {userLabel}
            </span>
          )}
          <button
            type="button"
            className="topbar-icon-link"
            style={{ border: "none", background: "transparent", cursor: "pointer" }}
            title="Sign Out"
            onClick={() => void signOut()}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="app-main">{children}</main>

      <NewEstimateModal open={newQuoteOpen} onClose={() => setNewQuoteOpen(false)} />
    </div>
  );
}

function AppRoutes() {
  const { authReady, firebaseUser, accountBlocked, signOut } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="auth-shell">
        <div className="panel auth-card" style={{ textAlign: "center" }}>
          <div className="auth-badge" style={{ margin: "0 auto 10px" }}>SQ</div>
          <div className="muted" style={{ fontSize: 13 }}>Loading workspace…</div>
        </div>
      </div>
    );
  }

  // Strictly block unauthenticated access to dashboard and all workspace routes
  if (!firebaseUser) {
    if (location.pathname === "/login" || location.pathname === "/register") {
      const initialMode = location.pathname === "/register" ? "register" : "login";
      return <AuthPage initialMode={initialMode} />;
    }
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  // Block deactivated accounts even if Firebase session exists
  if (accountBlocked) {
    return (
      <div className="auth-shell">
        <div className="panel auth-card" style={{ textAlign: "center" }}>
          <div className="auth-badge" style={{ margin: "0 auto 12px" }}>
            <ShieldAlert size={18} />
          </div>
          <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>Access Restricted</h2>
          <p className="muted" style={{ fontSize: 13.5, margin: "0 0 18px" }}>
            {accountBlocked}
          </p>
          <button
            type="button"
            className="btn secondary"
            style={{ width: "100%", justifyContent: "center" }}
            onClick={() => void signOut()}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Redirect signed-in users away from auth pages to their intended route (or Dashboard)
  if (location.pathname === "/login" || location.pathname === "/register") {
    const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
    const rawTarget = fromState?.pathname ? `${fromState.pathname}${fromState.search ?? ""}` : "/";
    const safeTarget =
      rawTarget.startsWith("/") &&
      !rawTarget.startsWith("//") &&
      !rawTarget.startsWith("/login") &&
      !rawTarget.startsWith("/register")
        ? rawTarget
        : "/";
    return <Navigate to={safeTarget} replace />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<ProjectsPage />} />
        <Route path="/estimates" element={<EstimatesPage />} />
        <Route path="/estimates/:id" element={<EstimateEditor />} />
        <Route path="/forms" element={<FormsPage />} />
        <Route path="/forms/fill/:templateId" element={<FormsPage />} />
        <Route path="/submissions/:submissionId" element={<FormsPage />} />
        <Route path="/builder" element={<BuilderPage />} />
        <Route path="/builder/:templateId" element={<BuilderPage />} />
        <Route path="/rate-master" element={<RateMasterPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ErrorBoundary>
  );
}
