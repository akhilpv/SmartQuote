import type { NextFunction, Request, Response } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth } from "../lib/firebase-admin.ts";
import {
  getOrCreateCompanyUser,
  type AuthenticatedAppUser,
  type CompanyRow,
} from "../db/repository.ts";
import type { UserRole } from "../db/schema.ts";

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: AuthenticatedAppUser;
  company?: CompanyRow;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized: Missing bearer token" });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Unauthorized: Empty bearer token" });
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return res.status(401).json({ error: "Unauthorized: Invalid or expired token" });
  }

  try {
    const { appUser, company } = await getOrCreateCompanyUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@user.local`,
      emailVerified: Boolean(decoded.email_verified),
      displayName: typeof decoded.name === "string" ? decoded.name : undefined,
    });

    if (!appUser.active) {
      return res.status(403).json({ error: "Account has been deactivated." });
    }

    req.user = decoded;
    req.appUser = appUser;
    req.company = company;
    next();
  } catch (error) {
    console.error("Failed to load workspace account:", error);
    return res.status(500).json({ error: "Failed to initialize user workspace." });
  }
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.appUser?.role;
    if (!role || !allowedRoles.includes(role)) {
      return res.status(403).json({ error: "Forbidden: Insufficient permissions for this action." });
    }
    next();
  };
}

// Lightweight sliding-window rate limiter (per IP + route bucket)
const rateWindows = new Map<string, { count: number; resetAt: number }>();

export function apiRateLimiter(maxRequests = 240, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const bucket = rateWindows.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateWindows.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      res.setHeader("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }
    bucket.count += 1;
    next();
  };
}
