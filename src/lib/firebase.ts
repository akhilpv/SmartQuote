import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type { UserRole } from "./store";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export const VALID_ROLES: readonly UserRole[] = [
  "owner",
  "admin",
  "project_manager",
  "engineer",
  "viewer",
] as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = "akhilpv00@gmail.com";

export interface UserAccountDoc {
  uid: string;
  displayName: string;
  companyName: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateProfileDoc {
  uid: string;
  email: string;
  phone?: string;
  companyName: string;
  companyAddress?: string;
  gstNumber?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

void testConnection();

function clampString(val: string | undefined, maxLen: number): string {
  return (val ?? "").trim().slice(0, maxLen);
}

export function isBootstrappedAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      user.emailVerified
  );
}

export async function fetchUserProfiles(uid: string): Promise<{
  account: UserAccountDoc | null;
  privateProfile: UserPrivateProfileDoc | null;
}> {
  const accountPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;

  let account: UserAccountDoc | null = null;
  let privateProfile: UserPrivateProfileDoc | null = null;

  try {
    const accSnap = await getDoc(doc(db, "users", uid));
    if (accSnap.exists()) {
      account = accSnap.data() as UserAccountDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, accountPath);
  }

  try {
    const privSnap = await getDoc(doc(db, "users", uid, "private", "profile"));
    if (privSnap.exists()) {
      privateProfile = privSnap.data() as UserPrivateProfileDoc;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  return { account, privateProfile };
}

export async function createUserProfileAtomic(input: {
  uid: string;
  displayName: string;
  companyName: string;
  initialRole?: "viewer" | "owner";
  email: string;
  phone?: string;
  companyAddress?: string;
  gstNumber?: string;
}): Promise<{ account: UserAccountDoc; privateProfile: UserPrivateProfileDoc }> {
  const uid = clampString(input.uid, 128);
  const displayName = clampString(input.displayName, 100) || "User";
  const companyName = clampString(input.companyName, 120) || "My Construction Co.";
  // Default role on registration is always "viewer" unless verified bootstrapped admin
  const role: UserRole = input.initialRole === "owner" ? "owner" : "viewer";
  const email = clampString(input.email, 160);
  const phone = clampString(input.phone, 40);
  const companyAddress = clampString(input.companyAddress, 300);
  const gstNumber = clampString(input.gstNumber, 40);

  const accountPayload = {
    uid,
    displayName,
    companyName,
    role,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const privatePayload: Record<string, unknown> = {
    uid,
    email,
    companyName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (phone) privatePayload.phone = phone;
  if (companyAddress) privatePayload.companyAddress = companyAddress;
  if (gstNumber) privatePayload.gstNumber = gstNumber;

  const batch = writeBatch(db);
  batch.set(doc(db, "users", uid), accountPayload);
  batch.set(doc(db, "users", uid, "private", "profile"), privatePayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }

  return {
    account: { uid, displayName, companyName, role },
    privateProfile: {
      uid,
      email,
      companyName,
      ...(phone ? { phone } : {}),
      ...(companyAddress ? { companyAddress } : {}),
      ...(gstNumber ? { gstNumber } : {}),
    },
  };
}

export async function listCloudUsers(): Promise<UserAccountDoc[]> {
  const path = "users";
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserAccountDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCloudUserRole(targetUid: string, role: UserRole): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, "users", targetUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudCompanyProfile(
  uid: string,
  patch: {
    companyName?: string;
    phone?: string;
    email?: string;
    companyAddress?: string;
    gstNumber?: string;
  }
) {
  const accountUpdates: Record<string, unknown> = {};
  const privateUpdates: Record<string, unknown> = {};

  if (patch.companyName !== undefined) {
    const cleanName = clampString(patch.companyName, 120) || "My Construction Co.";
    accountUpdates.companyName = cleanName;
    privateUpdates.companyName = cleanName;
  }
  if (patch.phone !== undefined) {
    privateUpdates.phone = clampString(patch.phone, 40);
  }
  if (patch.email !== undefined && patch.email.trim().length >= 3) {
    privateUpdates.email = clampString(patch.email, 160);
  }
  if (patch.companyAddress !== undefined) {
    privateUpdates.companyAddress = clampString(patch.companyAddress, 300);
  }
  if (patch.gstNumber !== undefined) {
    privateUpdates.gstNumber = clampString(patch.gstNumber, 40);
  }

  if (Object.keys(accountUpdates).length > 0) {
    accountUpdates.updatedAt = serverTimestamp();
    try {
      await updateDoc(doc(db, "users", uid), accountUpdates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  }

  if (Object.keys(privateUpdates).length > 0) {
    privateUpdates.updatedAt = serverTimestamp();
    try {
      await updateDoc(doc(db, "users", uid, "private", "profile"), privateUpdates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/private/profile`);
    }
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function registerWithEmail(params: {
  fullName: string;
  companyName: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const cleanName = clampString(params.fullName, 100);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName });
  }
  await createUserProfileAtomic({
    uid: cred.user.uid,
    displayName: cleanName || params.email.split("@")[0],
    companyName: params.companyName,
    initialRole: isBootstrappedAdminUser(cred.user) ? "owner" : "viewer",
    email: cred.user.email || params.email.trim(),
    phone: params.phone,
  });
  return cred.user;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  const msg = err instanceof Error ? err.message : String(err);
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/popup-closed-by-user":
      return "Google sign-in popup was closed before completing.";
    case "auth/cancelled-popup-request":
      return "Previous Google sign-in request was cancelled. Please try again.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Please allow popups for this site and try again.";
    case "auth/unauthorized-domain":
      return "This app domain is not yet authorized in Firebase Authentication.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with the same email using a different sign-in method.";
    case "auth/network-request-failed":
      return "Network error during sign-in. Please check your connection and try again.";
    case "auth/operation-not-supported-in-this-environment":
      return "Google popup sign-in is not supported in this browser context. Try opening the app in a full browser tab.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not yet enabled in your Firebase Console (Authentication → Sign-in method → Email/Password). You can use Continue with Google right away, or enable Email/Password in Firebase Console.";
    default:
      return msg || "Authentication failed. Please try again.";
  }
}
