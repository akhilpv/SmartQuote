import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  UserAccountDoc,
  UserPrivateProfileDoc,
  auth,
  createUserProfileAtomic,
  fetchUserProfiles,
  isBootstrappedAdminUser,
  signOutUser,
} from "../lib/firebase";
import { ApiError, apiGetBootstrap, apiPatchCompany, setApiTokenProvider } from "../lib/api";
import { UserRole, useAppStore } from "../lib/store";

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  account: UserAccountDoc | null;
  privateProfile: UserPrivateProfileDoc | null;
  effectiveRole: UserRole;
  isGuest: boolean;
  accountBlocked: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  authReady: false,
  firebaseUser: null,
  account: null,
  privateProfile: null,
  effectiveRole: "viewer",
  isGuest: true,
  accountBlocked: null,
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccountDoc | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfileDoc | null>(null);
  const [backendRole, setBackendRole] = useState<UserRole | null>(null);
  const [accountBlocked, setAccountBlocked] = useState<string | null>(null);

  const syncToAppStoreFallback = (
    user: User,
    acc: UserAccountDoc | null,
    priv: UserPrivateProfileDoc | null
  ) => {
    const resolvedRole: UserRole =
      acc?.role ?? (isBootstrappedAdminUser(user) ? "owner" : "viewer");
    const displayName =
      acc?.displayName || user.displayName || user.email?.split("@")[0] || "User";
    const email = priv?.email || user.email || "";

    useAppStore.setState((state) => {
      const existingMember = state.team.find((m) => m.id === user.uid);
      const updatedTeam = existingMember
        ? state.team.map((m) =>
            m.id === user.uid
              ? { ...m, name: displayName, email: email || m.email, role: resolvedRole, active: true }
              : m
          )
        : [
            {
              id: user.uid,
              name: displayName,
              email,
              phone: priv?.phone,
              role: resolvedRole,
              active: true,
            },
            ...state.team,
          ];

      const companyName = acc?.companyName || priv?.companyName;
      return {
        team: updatedTeam,
        currentUserId: user.uid,
        company: {
          ...state.company,
          ...(companyName ? { name: companyName } : {}),
          ...(email ? { email } : {}),
          ...(priv?.phone ? { phone: priv.phone } : {}),
          ...(priv?.companyAddress ? { address: priv.companyAddress } : {}),
          ...(priv?.gstNumber ? { gstNumber: priv.gstNumber } : {}),
        },
      };
    });
  };

  const loadOrBootstrapProfile = async (user: User) => {
    setAccountBlocked(null);
    setApiTokenProvider(() => user.getIdToken());

    let acc: UserAccountDoc | null = null;
    let priv: UserPrivateProfileDoc | null = null;

    try {
      const res = await fetchUserProfiles(user.uid);
      if (res.account && res.privateProfile) {
        acc = res.account;
        priv = res.privateProfile;
      } else {
        const storeCompany = useAppStore.getState().company;
        const created = await createUserProfileAtomic({
          uid: user.uid,
          displayName: user.displayName || user.email?.split("@")[0] || "User",
          companyName: storeCompany.name || "My Construction Co.",
          initialRole: isBootstrappedAdminUser(user) ? "owner" : "viewer",
          email: user.email || `${user.uid}@user.local`,
          phone: storeCompany.phone || undefined,
          companyAddress: storeCompany.address || undefined,
          gstNumber: storeCompany.gstNumber || undefined,
        });
        acc = created.account;
        priv = created.privateProfile;
      }
      setAccount(acc);
      setPrivateProfile(priv);
    } catch (err) {
      console.error("Failed to load user profile:", err);
    }

    try {
      let bootstrap = await apiGetBootstrap();

      // Sync registration company name/phone to newly created backend company if still default
      if (
        (bootstrap.user.role === "owner" || bootstrap.user.role === "admin") &&
        bootstrap.company.name === "My Construction Co." &&
        acc?.companyName &&
        acc.companyName !== "My Construction Co."
      ) {
        await apiPatchCompany({
          name: acc.companyName,
          ...(priv?.phone ? { phone: priv.phone } : {}),
          ...(priv?.companyAddress ? { address: priv.companyAddress } : {}),
          ...(priv?.gstNumber ? { gstNumber: priv.gstNumber } : {}),
        });
        bootstrap = await apiGetBootstrap();
      }

      setBackendRole(bootstrap.user.role);
      useAppStore.getState().hydrateFromServer(bootstrap, user.uid);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAccountBlocked(err.message || "Your account has been deactivated.");
        useAppStore.getState().clearWorkspace();
        return;
      }
      console.error("Workspace sync fallback:", err);
      syncToAppStoreFallback(user, acc, priv);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setAuthReady(true);
    }, 2500);

    const unsub = onAuthStateChanged(auth, async (user) => {
      clearTimeout(timer);
      if (user) {
        setApiTokenProvider(() => user.getIdToken());
        setFirebaseUser(user);
        await loadOrBootstrapProfile(user);
      } else {
        setApiTokenProvider(null);
        setFirebaseUser(null);
        setAccount(null);
        setPrivateProfile(null);
        setBackendRole(null);
        setAccountBlocked(null);
        useAppStore.getState().clearWorkspace();
      }
      setAuthReady(true);
    });

    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, []);

  const refreshProfile = async () => {
    if (!firebaseUser) return;
    await loadOrBootstrapProfile(firebaseUser);
  };

  const isGuest = !firebaseUser;
  const effectiveRole: UserRole =
    backendRole ??
    account?.role ??
    (isBootstrappedAdminUser(firebaseUser) ? "owner" : "viewer");

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        account,
        privateProfile,
        effectiveRole,
        isGuest,
        accountBlocked,
        refreshProfile,
        signOut: signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
