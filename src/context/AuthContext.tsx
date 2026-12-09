import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getTokenPayload } from "pocketbase";
import {
  COLLECTIONS,
  errorStatus,
  pb,
  type UsersRecord,
} from "../data/pb";

export type AuthUser = UsersRecord;

// Cache decoded user & JWT expiry so useSyncExternalStore gets a stable snapshot
// without re-parsing localStorage on every render.
let cachedUser: AuthUser | null = null;
let cachedExpMs = 0;

function syncAuthCache() {
  const token = pb.authStore.token;
  const record = pb.authStore.record;

  if (!token || record?.collectionName !== COLLECTIONS.users) {
    cachedUser = null;
    cachedExpMs = 0;
    return;
  }

  const payload = getTokenPayload(token);
  if (
    typeof payload.exp !== "number" ||
    !Number.isFinite(payload.exp) ||
    (typeof payload.id === "string" && payload.id !== record.id)
  ) {
    cachedUser = null;
    cachedExpMs = 0;
    return;
  }

  cachedUser = record as unknown as AuthUser;
  cachedExpMs = payload.exp * 1000;
}

syncAuthCache();
pb.authStore.onChange(syncAuthCache);

if (pb.authStore.token && !(cachedUser && cachedExpMs > Date.now())) {
  pb.authStore.clear();
}

export function getCurrentUser(): AuthUser | null {
  return cachedUser && cachedExpMs > Date.now() ? cachedUser : null;
}

function subscribeAuth(onChange: () => void): () => void {
  return pb.authStore.onChange(onChange);
}

interface AuthContextValue {
  user: AuthUser | null;
  isCheckingSession: boolean;
  isSigningIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACCESS_DENIED_MESSAGE =
  "This Google account doesn't have access to FretFlow yet.";

function isSafariBrowser(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  return /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const user = useSyncExternalStore(subscribeAuth, getCurrentUser);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(() =>
    Boolean(getCurrentUser()),
  );
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Revalidate any cached PocketBase session on startup.
  // If offline (status 0), keep the cached valid token so the PWA remains usable.
  useEffect(() => {
    if (!getCurrentUser()) {
      setIsCheckingSession(false);
      return;
    }

    let cancelled = false;

    async function refresh() {
      try {
        await pb.collection(COLLECTIONS.users).authRefresh();
      } catch (err) {
        const status = errorStatus(err);
        if (status === 401 || status === 403 || status === 404) {
          pb.authStore.clear();
        }
      } finally {
        if (!cancelled) {
          setIsCheckingSession(false);
        }
      }
    }

    void refresh();
    return () => {
      cancelled = true;
    };
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loginWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    setIsSigningIn(true);

    // Safari blocks window.open if called after an async tick (such as fetching
    // OAuth2 provider metadata). Pre-open a blank window synchronously on click.
    let safariPopup: Window | null = null;
    if (isSafariBrowser()) {
      safariPopup = window.open("", "_blank");
    }

    try {
      await pb.collection(COLLECTIONS.users).authWithOAuth2({
        provider: "google",
        urlCallback: safariPopup
          ? (url) => {
              if (safariPopup && !safariPopup.closed) {
                safariPopup.location.href = url;
              } else {
                window.open(url, "_blank");
              }
            }
          : undefined,
      });
      return true;
    } catch (err) {
      if (safariPopup && !safariPopup.closed) {
        safariPopup.close();
      }

      const status = errorStatus(err);
      if (status === 403) {
        setAuthError(ACCESS_DENIED_MESSAGE);
      } else if (status === 0) {
        setAuthError(
          "Could not reach PocketBase. Check your internet connection and try again.",
        );
      } else {
        const msg = err instanceof Error ? err.message : "";
        if (msg.toLowerCase().includes("popup") || msg.toLowerCase().includes("closed")) {
          setAuthError("Sign-in window was closed before finishing.");
        } else {
          setAuthError(msg || "Google sign-in failed. Please try again.");
        }
      }
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const logout = useCallback(() => {
    pb.authStore.clear();
    setAuthError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isCheckingSession,
      isSigningIn,
      authError,
      clearAuthError,
      loginWithGoogle,
      logout,
    }),
    [
      user,
      isCheckingSession,
      isSigningIn,
      authError,
      clearAuthError,
      loginWithGoogle,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
