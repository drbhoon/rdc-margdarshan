"use client";
import { BASE_PATH } from "@/lib/base-path";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { useRouter, usePathname } from "next/navigation";
export interface User {
  employeeCode: string;
  email: string;
  name: string;
  role: "MENTEE" | "MENTOR" | "ADMIN";
  department: string;
  designation: string;
  highestQualification?: string | null;
  location?: string | null;
  discStyle: string | null;
  isConsentShared: boolean;
  careerGoals: string | null;
  topics: string[];
  challenges: string[];
  availability: string | null;
  commStyleNotes: string | null;
}
interface AuthContextType {
  user: User | null;
  allUsers: User[];
  loading: boolean;
  login: (code: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshAllUsers: () => Promise<void>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [allUsers, setAllUsers] = useState<User[]>([]),
    [loading, setLoading] = useState(true),
    // True on hr.rdcc.ai, where the portal signs people in and out (/api/auth/me says so).
    [portalSignIn, setPortalSignIn] = useState(false),
    // Signed in on hr.rdcc.ai, but not someone Margdarshan can place.
    [notRegistered, setNotRegistered] = useState(false);
  const router = useRouter(),
    pathname = usePathname();
  const refreshAllUsers = useCallback(async () => {
    const r = await fetch(BASE_PATH + "/api/auth/users");
    if (r.ok) setAllUsers((await r.json()).users || []);
  }, []);
  const refreshUser = useCallback(async () => {
    try {
      const r = await fetch(BASE_PATH + "/api/auth/me");
      const d = await r.json().catch(() => ({}));
      const portal = d.signIn === "portal";
      setPortalSignIn(portal);
      setNotRegistered(r.status === 403 && d.reason === "not_registered");
      if (r.ok) {
        setUser(d.user);
        if (d.user?.role === "ADMIN") await refreshAllUsers();
        else setAllUsers([]);
      } else {
        setUser(null);
        setAllUsers([]);
      }
    } finally {
      setLoading(false);
    }
  }, [refreshAllUsers]);
  useEffect(() => {
    async function init() {
      // The ?emp= link signs in by employee code alone. Never on hr.rdcc.ai,
      // where the server refuses it anyway; asking first avoids two 404s.
      const meFirst = await fetch(BASE_PATH + "/api/auth/me").catch(() => null);
      const portal = (await meFirst?.json().catch(() => ({})))?.signIn === "portal";
      if (typeof window !== "undefined" && !portal) {
        const params = new URLSearchParams(window.location.search);
        const empParam =
          params.get("emp") || params.get("code") || params.get("employeeCode");
        if (empParam) {
          try {
            const loginRes = await fetch(BASE_PATH + "/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ identifier: empParam }),
            });
            if (!loginRes.ok) {
              await fetch(BASE_PATH + "/api/auth/demo-login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ employeeCode: empParam }),
              });
            }
          } catch {
            // Ignore and fall through to refreshUser
          }
        }
      }
      await refreshUser().catch(() => setLoading(false));
    }
    void init();
  }, [refreshUser]);
  useEffect(() => {
    if (!loading && !user && notRegistered) return;
    if (!loading && !user && portalSignIn) {
      // Session ended on the portal: sign in there, then come back here.
      window.location.href =
        "/?error=signin_required&next=" + encodeURIComponent(BASE_PATH + pathname);
      return;
    }
    if (!loading && !user && pathname !== "/login") router.replace("/login");
    if (!loading && user && pathname === "/login") {
      const params =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      const hasEmpParam = Boolean(
        params?.get("emp") || params?.get("code") || params?.get("employeeCode"),
      );
      router.replace(hasEmpParam ? "/onboarding" : "/dashboard");
    }
  }, [loading, user, pathname, router, portalSignIn, notRegistered]);
  const logout = async () => {
    if (portalSignIn) {
      // One sign-out for the whole of hr.rdcc.ai.
      window.location.href = "/api/auth/logout";
      return;
    }
    const r = await fetch(BASE_PATH + "/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok) {
      alert("Sign out failed. Please retry.");
      return;
    }
    setUser(null);
    setAllUsers([]);
    router.replace("/login");
    router.refresh();
  };
  const login = async (code: string) => {
    try {
      const r = await fetch(BASE_PATH + "/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeCode: code }),
      });
      const d = await r.json();
      if (!r.ok) return { success: false, error: d.error || "Login failed" };
      await refreshUser();
      router.replace("/dashboard");
      router.refresh();
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Connection failed" };
    }
  };
  return (
    <AuthContext.Provider
      value={{
        user,
        allUsers,
        loading,
        login,
        logout,
        refreshUser,
        refreshAllUsers,
      }}
    >
      {notRegistered ? (
        <main style={{ maxWidth: 560, margin: "80px auto", padding: "0 16px", fontFamily: "inherit" }}>
          <h1 style={{ fontSize: 22, marginBottom: 12 }}>Margdarshan</h1>
          <p>
            You are signed in to hr.rdcc.ai, but Margdarshan could not find you
            in the Employee Master, or your access here has been switched off.
            Please contact HR.
          </p>
          <p style={{ marginTop: 16 }}>
            {/* The portal's home, outside this app: <Link> would add /margdarshan. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Back to hr.rdcc.ai</a>
          </p>
        </main>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("AuthProvider is missing");
  return c;
}
