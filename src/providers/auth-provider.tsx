"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, dataMode } from "@/services/api";
import { onSessionExpired, type SessionExpiryReason } from "@/services/api/session";
import { ApiError } from "@/types/api";
import type { LoginOutcome, SessionStatusResponse } from "@/services/api/types";
import { resetDemoData } from "@/services/mock/mockPosApiClient";
import { SessionTakeoverDialog } from "@/components/shared/SessionTakeoverDialog";
import type { User } from "@/types/domain";

type TakeoverState = {
  challengeId: string;
  deviceLabel: string | null;
  requestedIp: string | null;
  totalSeconds: number;
  deadlineMs: number;
  secondsLeft: number;
};

type Auth = {
  user: User | null;
  ready: boolean;
  sessionError: boolean;
  login: (username: string, password: string) => Promise<void>;
  initiateLogin: (username: string, password: string) => Promise<LoginOutcome>;
  completeTakeoverLogin: (u: User) => void;
  logout: () => Promise<void>;
  resetDemo: () => Promise<void>;
};

const Context = createContext<Auth | null>(null);

export function AuthProvider({
  children,
  onSessionRedirect,
}: {
  children: React.ReactNode;
  onSessionRedirect?: (reason?: SessionExpiryReason) => void;
}) {
  const pathname = usePathname();
  const isPublicMenuRoute =
    pathname === "/menu" || Boolean(pathname?.startsWith("/menu/"));
  const [user, setUser] = useState<User | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionError, setSessionError] = useState(false);
  const [takeover, setTakeover] = useState<TakeoverState | null>(null);
  const [takeoverBusy, setTakeoverBusy] = useState<"cancel" | "approve" | null>(null);
  const [takeoverError, setTakeoverError] = useState("");
  const query = useQueryClient();
  const expiring = useRef(false);
  const autoLogoutStarted = useRef<string | null>(null);
  const initialSession = useRef<Promise<User | null> | null>(null);
  const ready = isPublicMenuRoute || sessionChecked;

  const finishForceLogout = useCallback(
    (reason: SessionExpiryReason) => {
      if (expiring.current) return;
      expiring.current = true;
      setTakeover(null);
      setTakeoverBusy(null);
      setTakeoverError("");
      setUser(null);
      void query.cancelQueries();
      query.clear();
      if (dataMode === "mock") void api.logout();
      if (onSessionRedirect) onSessionRedirect(reason);
      else if (typeof window !== "undefined") {
        window.location.assign(`/login?reason=${encodeURIComponent(reason)}`);
      }
    },
    [onSessionRedirect, query],
  );

  useEffect(() => {
    if (isPublicMenuRoute) return;
    let live = true;
    if (!initialSession.current) {
      const request = api.getMe();
      initialSession.current = new Promise<User | null>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Session request timed out")), 10000);
        request.then(resolve, reject).finally(() => clearTimeout(timer));
      });
    }
    initialSession.current
      .then((u) => {
        if (live) setUser(u);
      })
      .catch(() => {
        if (live) {
          setUser(null);
          setSessionError(true);
        }
      })
      .finally(() => {
        if (live) setSessionChecked(true);
      });
    return () => {
      live = false;
    };
  }, [isPublicMenuRoute]);

  useEffect(
    () =>
      onSessionExpired((reason) => {
        finishForceLogout(reason ?? "session_expired");
      }),
    [finishForceLogout],
  );

  // Poll for incoming login attempts from another device while signed in.
  useEffect(() => {
    if (dataMode !== "mock" || !user || isPublicMenuRoute || typeof api.getSessionStatus !== "function") {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const stopPolling = () => {
      active = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onFocusOrVisible);
        document.removeEventListener("visibilitychange", onFocusOrVisible);
      }
    };
    const syncStatus = async () => {
      if (!active) return;
      try {
        const status: SessionStatusResponse = await api.getSessionStatus();
        if (!active) return;
        const pending = status.takeover_pending;
        if (!pending) {
          setTakeover((prev) => (prev ? null : prev));
          setTakeoverError("");
          return;
        }
        const remaining = Math.max(0, Math.round(pending.remaining_seconds));
        const deadlineMs = Date.now() + remaining * 1000;
        setTakeover((prev) => {
          if (prev && prev.challengeId === pending.challenge_id) {
            return {
              ...prev,
              deadlineMs: Math.min(prev.deadlineMs, deadlineMs),
              secondsLeft: Math.min(prev.secondsLeft, remaining),
            };
          }
          autoLogoutStarted.current = null;
          setTakeoverError("");
          return {
            challengeId: pending.challenge_id,
            deviceLabel: pending.requested_device_label,
            requestedIp: pending.requested_ip,
            totalSeconds: Math.max(15, remaining),
            deadlineMs,
            secondsLeft: remaining,
          };
        });
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 403 || err.status === 404 || err.status === 405 || err.status === 501)
        ) {
          stopPolling();
        }
        // Ignore transient network failures; 401 takeover errors flow via onSessionExpired.
      }
    };

    timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden") {
        void syncStatus();
      }
    }, 2500);

    const onFocusOrVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void syncStatus();
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("focus", onFocusOrVisible);
      document.addEventListener("visibilitychange", onFocusOrVisible);
    }

    return () => {
      stopPolling();
    };
  }, [user, isPublicMenuRoute]);

  const handleApproveOrExpire = useCallback(
    async (challengeId: string) => {
      if (autoLogoutStarted.current === challengeId) return;
      autoLogoutStarted.current = challengeId;
      setTakeoverBusy("approve");
      try {
        await api.approveTakeover(challengeId);
      } catch {
        // Even if the request raced with backend completion, force clean local logout.
      }
      finishForceLogout("other_device_login");
    },
    [finishForceLogout],
  );

  // Tick live countdown and auto-logout when countdown reaches 0 without cancellation.
  useEffect(() => {
    if (!takeover) return;
    if (takeover.secondsLeft <= 0) {
      void handleApproveOrExpire(takeover.challengeId);
      return;
    }
    const tick = setInterval(() => {
      setTakeover((prev) => {
        if (!prev) return null;
        const left = Math.max(0, Math.ceil((prev.deadlineMs - Date.now()) / 1000));
        return left === prev.secondsLeft ? prev : { ...prev, secondsLeft: left };
      });
    }, 250);
    return () => clearInterval(tick);
  }, [takeover, handleApproveOrExpire]);

  async function handleCancelTakeover() {
    if (!takeover || takeoverBusy) return;
    setTakeoverBusy("cancel");
    setTakeoverError("");
    try {
      await api.cancelTakeover(takeover.challengeId);
      setTakeover(null);
    } catch (e) {
      setTakeoverError(
        e instanceof Error ? e.message : "Could not cancel the new device login.",
      );
    } finally {
      setTakeoverBusy(null);
    }
  }

  async function login(username: string, password: string) {
    const u = await api.login(username, password);
    query.clear();
    expiring.current = false;
    autoLogoutStarted.current = null;
    setTakeover(null);
    setUser(u);
  }

  async function initiateLogin(username: string, password: string) {
    const outcome = await api.initiateLogin(username, password);
    if (outcome.status === "AUTHENTICATED") {
      query.clear();
      expiring.current = false;
      autoLogoutStarted.current = null;
      setTakeover(null);
      setUser(outcome.user);
    }
    return outcome;
  }

  function completeTakeoverLogin(u: User) {
    query.clear();
    expiring.current = false;
    autoLogoutStarted.current = null;
    setTakeover(null);
    setUser(u);
  }

  async function logout() {
    setTakeover(null);
    await api.logout();
    await query.cancelQueries();
    query.clear();
    setUser(null);
  }

  async function resetDemo() {
    if (dataMode !== "mock") throw new Error("Demo reset is unavailable.");
    setTakeover(null);
    await query.cancelQueries();
    resetDemoData();
    query.clear();
    setUser(null);
  }

  return (
    <Context.Provider
      value={{
        user,
        ready,
        sessionError,
        login,
        initiateLogin,
        completeTakeoverLogin,
        logout,
        resetDemo,
      }}
    >
      {children}
      {user && takeover && (
        <SessionTakeoverDialog
          open
          deviceLabel={takeover.deviceLabel}
          requestedIp={takeover.requestedIp}
          secondsLeft={takeover.secondsLeft}
          totalSeconds={takeover.totalSeconds}
          busy={takeoverBusy}
          error={takeoverError}
          onCancel={() => void handleCancelTakeover()}
          onApprove={() => void handleApproveOrExpire(takeover.challengeId)}
        />
      )}
    </Context.Provider>
  );
}

export function useAuth() {
  const value = useContext(Context);
  if (!value) throw new Error("AuthProvider missing");
  return value;
}
