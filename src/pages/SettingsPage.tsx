import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Check, Copy, LogOut, Plus, RefreshCw, Sun, Trash2, Upload, X } from "lucide-react";
import { ROLE_LABELS, TeamMember, UserRole, useAppStore, getPermissions } from "../lib/store";
import { useAuth } from "../components/AuthContext";
import { CardTable } from "../components/CardTable";
import {
  type PendingInvite,
  apiGetTeam,
  apiInviteMember,
  apiPatchMe,
  apiRevokeInvite,
  apiUpdateMemberRole,
  apiUpdateMemberStatus,
} from "../lib/api";

export default function SettingsPage() {
  const company = useAppStore((s) => s.company);
  const setCompany = useAppStore((s) => s.setCompany);
  const quoteOptions = useAppStore((s) => s.quoteOptions);
  const setQuoteOptions = useAppStore((s) => s.setQuoteOptions);
  const outdoorMode = useAppStore((s) => s.outdoorMode);
  const setOutdoorMode = useAppStore((s) => s.setOutdoorMode);
  const team = useAppStore((s) => s.team);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const setCurrentUser = useAppStore((s) => s.setCurrentUser);
  const inviteMember = useAppStore((s) => s.inviteMember);
  const updateMemberRole = useAppStore((s) => s.updateMemberRole);
  const updateMemberStatus = useAppStore((s) => s.updateMemberStatus);
  const rateChangeRequests = useAppStore((s) => s.rateChangeRequests);
  const reviewRateChangeRequest = useAppStore((s) => s.reviewRateChangeRequest);
  const auditLogs = useAppStore((s) => s.auditLogs);

  const currentUser = team.find((u) => u.id === currentUserId);
  const { firebaseUser, account, effectiveRole, refreshProfile, signOut } = useAuth();
  const activeRole: UserRole = firebaseUser ? effectiveRole : currentUser?.role ?? "viewer";
  const perms = getPermissions(activeRole);

  const [invName, setInvName] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invRole, setInvRole] = useState<UserRole>("viewer");
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [cloudUsers, setCloudUsers] = useState<TeamMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const [myDisplayName, setMyDisplayName] = useState(
    currentUser?.name || account?.displayName || firebaseUser?.displayName || ""
  );
  const [myPhone, setMyPhone] = useState(currentUser?.phone || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser?.name) setMyDisplayName(currentUser.name);
    if (currentUser?.phone !== undefined) setMyPhone(currentUser.phone ?? "");
  }, [currentUser?.name, currentUser?.phone]);

  const loadUsers = useCallback(async () => {
    if (!firebaseUser || !perms.canManageRoles) return;
    setLoadingUsers(true);
    setRoleError(null);
    try {
      const data = await apiGetTeam();
      setCloudUsers(data.members);
      setPendingInvites(data.invites);
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Unable to load team members.");
    } finally {
      setLoadingUsers(false);
    }
  }, [firebaseUser, perms.canManageRoles]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleSaveMyProfile = async () => {
    if (!firebaseUser || !myDisplayName.trim()) return;
    setSavingProfile(true);
    setProfileNotice(null);
    try {
      const res = await apiPatchMe({
        displayName: myDisplayName.trim(),
        phone: myPhone.trim() || null,
      });
      useAppStore.setState((s) => ({
        team: s.team.map((m) =>
          m.id === firebaseUser.uid
            ? { ...m, name: res.user.displayName, phone: res.user.phone ?? undefined }
            : m
        ),
      }));
      await refreshProfile();
      setProfileNotice("Saved profile");
      setTimeout(() => setProfileNotice(null), 2000);
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCloudRoleChange = async (targetUid: string, nextRole: UserRole) => {
    setRoleError(null);
    setSavingUid(targetUid);
    try {
      const updated = await apiUpdateMemberRole(targetUid, nextRole);
      setCloudUsers((prev) =>
        prev.map((u) => (u.id === targetUid ? { ...u, role: updated.role } : u))
      );
      if (targetUid === firebaseUser?.uid) {
        await refreshProfile();
      }
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Failed to update user role.");
    } finally {
      setSavingUid(null);
    }
  };

  const handleCloudStatusChange = async (targetUid: string, nextActive: boolean) => {
    setRoleError(null);
    setSavingUid(targetUid);
    try {
      const updated = await apiUpdateMemberStatus(targetUid, nextActive);
      setCloudUsers((prev) =>
        prev.map((u) => (u.id === targetUid ? { ...u, active: updated.active } : u))
      );
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Failed to update user status.");
    } finally {
      setSavingUid(null);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setRoleError(null);
    try {
      await apiRevokeInvite(inviteId);
      setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Failed to revoke invitation.");
    }
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCompany({ logoDataUrl: String(reader.result || "") });
    reader.readAsDataURL(file);
  };

  const handleInvite = async () => {
    if (!invName.trim() || !invEmail.trim()) return;
    setRoleError(null);
    if (firebaseUser) {
      try {
        const created = await apiInviteMember({
          name: invName.trim(),
          email: invEmail.trim(),
          role: invRole,
        });
        setPendingInvites((prev) => [
          created,
          ...prev.filter((p) => p.email.toLowerCase() !== created.email.toLowerCase()),
        ]);
        setInvName("");
        setInvEmail("");
      } catch (err) {
        setRoleError(err instanceof Error ? err.message : "Failed to send invite.");
      }
      return;
    }

    inviteMember({ name: invName.trim(), email: invEmail.trim(), role: invRole });
    setInvName("");
    setInvEmail("");
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/register`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  return (
    <div>
      <h1 className="page-title">Company Settings, Roles & Audit Log</h1>

      <div className="dashboard-grid">
        {/* Company Profile */}
        <section className="panel">
          <h2 className="panel-title">Company Profile, Header & Export Letterhead</h2>
          {firebaseUser && (
            <div className="panel" style={{ background: "#f8fafc", marginBottom: 12, padding: 10 }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {account?.displayName || firebaseUser.displayName || "Signed-in Account"}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {firebaseUser.email} · Role: <strong>{ROLE_LABELS[activeRole]}</strong>
                  </div>
                </div>
                <button type="button" className="btn small secondary" onClick={() => void signOut()}>
                  <LogOut size={13} /> Sign Out
                </button>
              </div>
              <div className="grid-2" style={{ marginTop: 10 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Your Display Name</label>
                  <input
                    className="input"
                    value={myDisplayName}
                    onChange={(e) => setMyDisplayName(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Your Phone</label>
                  <input
                    className="input"
                    placeholder="+91 …"
                    value={myPhone}
                    onChange={(e) => setMyPhone(e.target.value)}
                  />
                </div>
              </div>
              <div className="row" style={{ marginTop: 8, justifyContent: "space-between" }}>
                <label className="check-row" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={outdoorMode}
                    onChange={(e) => setOutdoorMode(e.target.checked)}
                  />
                  <Sun size={13} /> High-Contrast Outdoor Mode
                </label>
                <div className="row" style={{ gap: 6 }}>
                  {profileNotice && (
                    <span style={{ fontSize: 12, color: "var(--color-success)", fontWeight: 600 }}>
                      {profileNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn small"
                    disabled={savingProfile || !myDisplayName.trim()}
                    onClick={() => void handleSaveMyProfile()}
                  >
                    {savingProfile ? "Saving…" : "Save Profile"}
                  </button>
                </div>
              </div>
              {activeRole === "viewer" && (
                <div className="muted" style={{ fontSize: 12, marginTop: 8, color: "#92400e" }}>
                  Your account currently has <strong>Viewer</strong> access (read-only). Ask an Admin or Project Manager to update your role.
                </div>
              )}
            </div>
          )}
          <div className="field">
            <label>Company Name</label>
            <input
              className="input"
              disabled={!perms.canManageCompany}
              value={company.name}
              onChange={(e) => setCompany({ name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Address</label>
            <textarea
              className="input"
              rows={2}
              disabled={!perms.canManageCompany}
              value={company.address}
              onChange={(e) => setCompany({ address: e.target.value })}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label>GST / Tax Number</label>
              <input
                className="input mono"
                disabled={!perms.canManageCompany}
                value={company.gstNumber}
                onChange={(e) => setCompany({ gstNumber: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Default Qty Decimals</label>
              <select
                className="input"
                disabled={!perms.canManageCompany}
                value={company.defaultQuantityDecimals}
                onChange={(e) => setCompany({ defaultQuantityDecimals: Number(e.target.value) as 2 | 3 })}
              >
                <option value={2}>2 decimals (0.00)</option>
                <option value={3}>3 decimals (0.000)</option>
              </select>
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label>Contact Phone</label>
              <input
                className="input"
                disabled={!perms.canManageCompany}
                value={company.phone}
                onChange={(e) => setCompany({ phone: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Contact Email</label>
              <input
                className="input"
                disabled={!perms.canManageCompany}
                value={company.email}
                onChange={(e) => setCompany({ email: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label>Company Logo (used in Header & PDF Exports)</label>
            <div className="row">
              {company.logoDataUrl && (
                <img
                  src={company.logoDataUrl}
                  alt="Company Logo"
                  style={{ height: 40, borderRadius: 6, border: "1px solid var(--color-border)", padding: 2 }}
                />
              )}
              {perms.canManageCompany && (
                <label className="btn small secondary" style={{ cursor: "pointer" }}>
                  <Upload size={13} /> Upload Logo
                  <input type="file" accept="image/*" hidden onChange={handleLogoUpload} />
                </label>
              )}
              {company.logoDataUrl && perms.canManageCompany && (
                <button className="btn small ghost" onClick={() => setCompany({ logoDataUrl: undefined })}>
                  Remove
                </button>
              )}
            </div>
          </div>

          <hr style={{ border: "none", borderTop: "1px solid var(--color-border)", margin: "14px 0" }} />
          <strong style={{ fontSize: 13, display: "block", marginBottom: 8 }}>
            Default Quote Tax, Margins &amp; Rate Governance
          </strong>
          <div className="grid-4" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(105px, 1fr))", gap: 8 }}>
            <div className="field">
              <label>GST %</label>
              <input
                className="input num"
                type="number"
                step="any"
                disabled={!perms.canManageCompany}
                value={quoteOptions.gstPct ?? 18}
                onChange={(e) =>
                  setQuoteOptions({ ...quoteOptions, gstPct: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="field">
              <label>Overheads %</label>
              <input
                className="input num"
                type="number"
                step="any"
                disabled={!perms.canManageCompany}
                value={quoteOptions.overheadsPct ?? 0}
                onChange={(e) =>
                  setQuoteOptions({ ...quoteOptions, overheadsPct: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="field">
              <label>Profit %</label>
              <input
                className="input num"
                type="number"
                step="any"
                disabled={!perms.canManageCompany}
                value={quoteOptions.profitPct ?? 0}
                onChange={(e) =>
                  setQuoteOptions({ ...quoteOptions, profitPct: Number(e.target.value) || 0 })
                }
              />
            </div>
            <div className="field">
              <label>Contingency %</label>
              <input
                className="input num"
                type="number"
                step="any"
                disabled={!perms.canManageCompany}
                value={quoteOptions.contingencyPct ?? 0}
                onChange={(e) =>
                  setQuoteOptions({ ...quoteOptions, contingencyPct: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
            <label className="check-row" style={{ fontSize: 12.5 }}>
              <input
                type="checkbox"
                disabled={!perms.canManageCompany}
                checked={quoteOptions.roundOff ?? true}
                onChange={(e) => setQuoteOptions({ ...quoteOptions, roundOff: e.target.checked })}
              />
              Round off grand totals to nearest rupee by default
            </label>
            <label className="check-row" style={{ fontSize: 12.5 }}>
              <input
                type="checkbox"
                disabled={!perms.canManageCompany}
                checked={company.requireAdminApprovalForMasterRate}
                onChange={(e) =>
                  setCompany({ requireAdminApprovalForMasterRate: e.target.checked })
                }
              />
              Require Admin / Owner approval when a non-admin updates a Master Rate from a quote
            </label>
          </div>
        </section>

        {/* Active User Role & Team RBAC */}
        <section className="panel">
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 className="panel-title" style={{ margin: 0 }}>
              Users &amp; Role-Based Access Control
            </h2>
            <div className="spacer" />
            {perms.canManageRoles && firebaseUser && (
              <button
                type="button"
                className="btn small secondary"
                onClick={() => void loadUsers()}
                disabled={loadingUsers}
                title="Refresh registered users"
              >
                <RefreshCw size={12} /> {loadingUsers ? "Loading…" : "Refresh"}
              </button>
            )}
          </div>

          <div className="panel" style={{ background: "#f8fafc", marginBottom: 12 }}>
            <div className="muted" style={{ fontSize: 12 }}>
              Your Permissions ({ROLE_LABELS[activeRole]}):{" "}
              {perms.canEditEstimates ? "Edit Quotes" : "Read-only"} ·{" "}
              {perms.canEditMasterRates ? "Edit Rate Master" : "No Master Rate Edit"} ·{" "}
              {perms.canManageRoles ? "Manage User Roles" : "Cannot Change Roles"} ·{" "}
              {perms.canBuildTemplates ? "Build Templates" : "No Template Builder"}
            </div>
            {perms.canManageCompany && !firebaseUser && (
              <div className="field" style={{ marginBottom: 0, marginTop: 8 }}>
                <label>Preview Workspace as Role (Demo Tool)</label>
                <select
                  className="input"
                  value={currentUserId}
                  onChange={(e) => setCurrentUser(e.target.value)}
                >
                  {team.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} — {ROLE_LABELS[u.role]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {roleError && (
            <div className="auth-alert error" style={{ marginBottom: 10 }}>
              {roleError}
            </div>
          )}

          {perms.canManageRoles && firebaseUser ? (
            <>
              <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
                Company Team Members ({cloudUsers.length}):
              </div>
              {cloudUsers.length === 0 ? (
                <p className="muted" style={{ textAlign: "center", fontSize: 12, padding: 12, margin: 0 }}>
                  {loadingUsers ? "Loading team members…" : "No registered accounts found yet."}
                </p>
              ) : (
                <CardTable
                  columns={[
                    { key: "user", label: "User" },
                    { key: "role", label: "Role" },
                    { key: "status", label: "Status" },
                  ]}
                  rows={cloudUsers.map((u) => {
                    const isLockedForPm =
                      !perms.canManageCompany && (u.role === "owner" || u.role === "admin");
                    const isSelf = u.id === firebaseUser?.uid;
                    return {
                      id: u.id,
                      user: (
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            {u.name} {isSelf ? "(You)" : ""}
                          </div>
                          <div className="muted" style={{ fontSize: 11 }}>{u.email}</div>
                        </div>
                      ),
                      role: (
                        <select
                          className="input"
                          style={{ padding: "4px 6px", fontSize: 12 }}
                          disabled={savingUid === u.id || isLockedForPm}
                          value={u.role}
                          onChange={(e) => void handleCloudRoleChange(u.id, e.target.value as UserRole)}
                        >
                          {Object.entries(ROLE_LABELS).map(([k, lbl]) => {
                            const restrictedToAdmin =
                              !perms.canManageCompany && (k === "owner" || k === "admin");
                            return (
                              <option key={k} value={k} disabled={restrictedToAdmin}>
                                {lbl}
                              </option>
                            );
                          })}
                        </select>
                      ),
                      status: (
                        <button
                          type="button"
                          className={`btn small ${u.active ? "secondary" : "ghost"}`}
                          disabled={savingUid === u.id || isLockedForPm || isSelf}
                          onClick={() => void handleCloudStatusChange(u.id, !u.active)}
                          title={isSelf ? "Cannot deactivate yourself" : "Toggle active access"}
                        >
                          {u.active ? "Active" : "Inactive"}
                        </button>
                      ),
                    };
                  })}
                  rowKey={(r) => r.id}
                />
              )}
              {pendingInvites.length > 0 && (
                <div style={{ marginTop: 10, marginBottom: 10 }}>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                    Pending Invitations ({pendingInvites.length}) — joined automatically when they sign up with matching email:
                  </div>
                  <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                    {pendingInvites.map((inv) => (
                      <span key={inv.id} className="pill" style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>
                          {inv.name} ({inv.email}) · {ROLE_LABELS[inv.role]}
                        </span>
                        <button
                          type="button"
                          className="icon-btn danger"
                          style={{ width: 18, height: 18, padding: 0 }}
                          title="Revoke invitation"
                          onClick={() => void handleRevokeInvite(inv.id)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : !firebaseUser ? null : (
            <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
              Only an Owner, Admin, or Project Manager can view and update team member roles.
            </div>
          )}

          {perms.canManageRoles && (
            <div className="panel" style={{ padding: 10, background: "#f8fafc" }}>
              <strong style={{ fontSize: 12, display: "block", marginBottom: 6 }}>
                {firebaseUser ? "Invite Team Member & Share Signup Link" : "Team Directory & Invite Link"}
              </strong>
              {!firebaseUser && (
                <CardTable
                  columns={[
                    { key: "member", label: "Member" },
                    { key: "role", label: "Role" },
                    { key: "status", label: "Status" },
                  ]}
                  rows={team.map((m) => ({
                    id: m.id,
                    member: (
                      <div>
                        <div style={{ fontWeight: 600 }}>{m.name}</div>
                        <div className="muted" style={{ fontSize: 11 }}>{m.email}</div>
                      </div>
                    ),
                    role: (
                      <select
                        className="input"
                        style={{ padding: "4px 6px", fontSize: 12 }}
                        disabled={!perms.canManageRoles}
                        value={m.role}
                        onChange={(e) => updateMemberRole(m.id, e.target.value as UserRole)}
                      >
                        {Object.entries(ROLE_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    ),
                    status: (
                      <button
                        type="button"
                        className={`btn small ${m.active ? "secondary" : "ghost"}`}
                        disabled={m.id === currentUserId}
                        onClick={() => updateMemberStatus(m.id, !m.active)}
                      >
                        {m.active ? "Active" : "Inactive"}
                      </button>
                    ),
                  }))}
                  rowKey={(r) => r.id}
                />
              )}
              <div className="row" style={{ gap: 6 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Name"
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                />
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Email"
                  value={invEmail}
                  onChange={(e) => setInvEmail(e.target.value)}
                />
                <select
                  className="input"
                  style={{ width: 150 }}
                  value={invRole}
                  onChange={(e) => setInvRole(e.target.value as UserRole)}
                >
                  {Object.entries(ROLE_LABELS).map(([k, lbl]) => {
                    const restrictedToAdmin =
                      !perms.canManageCompany && (k === "owner" || k === "admin");
                    return (
                      <option key={k} value={k} disabled={restrictedToAdmin}>
                        {lbl}
                      </option>
                    );
                  })}
                </select>
                <button className="btn small" onClick={() => void handleInvite()}>
                  <Plus size={13} /> Invite
                </button>
                <button className="btn small secondary" onClick={() => void copyInviteLink()}>
                  {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                  {copiedInvite ? "Copied" : "Copy Register Link"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {rateChangeRequests.some((r) => r.status === "pending") && (
        <section className="panel" style={{ marginTop: 14, borderColor: "#f59e0b", background: "#fffbeb" }}>
          <h2 className="panel-title" style={{ color: "#92400e" }}>
            Pending Master Rate Change Approvals ({rateChangeRequests.filter((r) => r.status === "pending").length})
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {rateChangeRequests
              .filter((r) => r.status === "pending")
              .map((req) => (
                <div
                  key={req.id}
                  className="row"
                  style={{
                    justifyContent: "space-between",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#ffffff",
                    border: "1px solid #fde68a",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 13 }}>{req.rateName}</strong>{" "}
                    <span className="tabular" style={{ fontSize: 13, fontWeight: 600, color: "#92400e" }}>
                      {req.oldRate} → {req.proposedRate}
                    </span>
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      By {req.requestedByName} · Quote: {req.quoteRef}
                    </div>
                  </div>
                  {perms.canApproveMasterRateChange && (
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => void reviewRateChangeRequest(req.id, "approved")}
                      >
                        <Check size={12} /> Approve
                      </button>
                      <button
                        type="button"
                        className="btn small secondary"
                        onClick={() => void reviewRateChangeRequest(req.id, "rejected")}
                      >
                        <X size={12} /> Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Audit Log */}
      <section className="panel" style={{ marginTop: 14 }}>
        <h2 className="panel-title">Audit Trail ({auditLogs.length})</h2>
        {auditLogs.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>
            Actions across estimates, rate updates, templates, and submissions will appear here.
          </p>
        ) : (
          <table className="rate-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>User</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.slice(0, 40).map((log) => (
                <tr key={log.id}>
                  <td className="tabular muted" style={{ fontSize: 12 }}>
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td>{log.user}</td>
                  <td style={{ fontWeight: 600 }}>{log.action}</td>
                  <td>{log.entityName}</td>
                  <td className="muted">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
