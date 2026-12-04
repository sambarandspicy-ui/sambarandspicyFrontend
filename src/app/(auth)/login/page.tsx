"use client";
import { WorkspaceError } from "@/components/shared/WorkspaceError";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Image from "next/image";
import { ArrowRight, Clock, Lock, ShieldAlert, User as UserIcon } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/form-field";
import { api, dataMode } from "@/services/api";
import type { LoginTakeoverPending } from "@/services/api/types";
import { ApiError } from "@/types/api";
import { WorkspaceLoading } from "@/components/shared/WorkspaceLoading";
import { ResetDemoDialog } from "@/components/shared/ResetDemoDialog";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { useAuth } from "@/providers/auth-provider";
import type { Role } from "@/types/auth";

const subscribeLocation = () => () => {};
const schema = z.object({
  username: z.string().min(1, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
});
type Values = z.infer<typeof schema>;

type WaitingTakeover = LoginTakeoverPending & {
  deadlineMs: number;
  secondsLeft: number;
};

export default function Login() {
  const { user, ready, sessionError, initiateLogin, completeTakeoverLogin } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [banner, setBanner] = useState("");
  const [pending, setPending] = useState<"form" | Role | null>(null);
  const [waiting, setWaiting] = useState<WaitingTakeover | null>(null);
  const [aborting, setAborting] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) });
  const reason = useSyncExternalStore(
    subscribeLocation,
    () => new URLSearchParams(window.location.search).get("reason") ?? "",
    () => "",
  );
  const notice =
    banner ||
    (reason === "other_device_login"
      ? "You were logged out because your account signed in on another device."
      : reason === "session_expired"
        ? "Your session has expired. Please sign in again."
        : reason === "demo_reset"
          ? "Demo data was reset successfully."
          : "");

  useEffect(() => {
    if (ready && user) router.replace("/billing");
  }, [ready, user, sessionError, router]);

  const waitingChallengeId = waiting?.challenge_id ?? null;
  const waitingChallengeSecret = waiting?.challenge_secret ?? null;

  useEffect(() => {
    if (!waitingChallengeId || !waitingChallengeSecret) return;
    let cancelled = false;
    let completing = false;

    const poll = async () => {
      if (cancelled || completing) return;
      completing = true;
      try {
        const res = await api.pollOrCompleteTakeover(
          waitingChallengeId,
          waitingChallengeSecret,
        );
        if (cancelled) return;
        if (res.status === "COMPLETED" && res.user) {
          setWaiting(null);
          setPending(null);
          completeTakeoverLogin(res.user);
          router.replace("/billing");
          return;
        }
        if (res.status === "CANCELLED" || res.status === "ABORTED") {
          setWaiting(null);
          setPending(null);
          setError(
            res.message || "Sign-in request was cancelled by the active device.",
          );
          return;
        }
        if (typeof res.remaining_seconds === "number") {
          const nextLeft = Math.max(0, Math.round(res.remaining_seconds));
          const parsedExpires = res.expires_at ? Date.parse(res.expires_at) : NaN;
          const nextDeadline = Number.isFinite(parsedExpires)
            ? parsedExpires
            : new Date().getTime() + nextLeft * 1000;
          setWaiting((prev) =>
            prev
              ? {
                  ...prev,
                  secondsLeft: Math.min(prev.secondsLeft, nextLeft),
                  deadlineMs: Math.min(prev.deadlineMs, nextDeadline),
                }
              : null,
          );
        }
      } catch (e) {
        if (!cancelled) {
          setWaiting(null);
          setPending(null);
          setError(
            e instanceof Error
              ? e.message
              : "Could not complete sign-in. Please try again.",
          );
        }
      } finally {
        completing = false;
      }
    };

    const tick = setInterval(() => {
      let reachedZero = false;
      setWaiting((prev) => {
        if (!prev) return null;
        const left = Math.max(
          0,
          Math.ceil((prev.deadlineMs - new Date().getTime()) / 1000),
        );
        if (left <= 0) reachedZero = true;
        return left === prev.secondsLeft ? prev : { ...prev, secondsLeft: left };
      });
      if (reachedZero) {
        void poll();
      }
    }, 250);

    const pollTimer = setInterval(() => {
      void poll();
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(tick);
      clearInterval(pollTimer);
    };
  }, [waitingChallengeId, waitingChallengeSecret, completeTakeoverLogin, router]);

  function enterTakeoverWait(outcome: LoginTakeoverPending) {
    const parsedExpires = Date.parse(outcome.expires_at);
    const deadlineMs = Number.isFinite(parsedExpires)
      ? parsedExpires
      : new Date().getTime() + outcome.countdown_seconds * 1000;
    setWaiting({
      ...outcome,
      secondsLeft: outcome.countdown_seconds,
      deadlineMs,
    });
    setPending(null);
  }

  async function abortWaiting() {
    if (!waiting || aborting) return;
    setAborting(true);
    try {
      await api.abortTakeover(waiting.challenge_id, waiting.challenge_secret);
    } catch {
      // Ignore abort errors and reset local state cleanly.
    } finally {
      setAborting(false);
      setWaiting(null);
      setPending(null);
    }
  }

  async function demo(role: Role) {
    if (pending || waiting) return;
    setPending(role);
    const username = {
      ADMIN: "admin",
      BILLING: "cashier",
      READ_ONLY: "viewer",
    }[role];
    try {
      setError("");
      const outcome = await initiateLogin(username, "demo");
      if (outcome.status === "TAKEOVER_PENDING") {
        enterTakeoverWait(outcome);
        return;
      }
      router.replace("/billing");
    } catch {
      setPending(null);
      setError(
        "Demo login failed. The account may be inactive or its credentials changed.",
      );
    }
  }

  async function submit(values: Values) {
    if (pending || waiting) return;
    setPending("form");
    try {
      setError("");
      const outcome = await initiateLogin(values.username, values.password);
      if (outcome.status === "TAKEOVER_PENDING") {
        enterTakeoverWait(outcome);
        return;
      }
      router.replace("/billing");
    } catch (error) {
      setPending(null);
      setError(
        error instanceof ApiError && error.status === 429
          ? "Too many sign-in attempts. Please wait a minute and try again."
          : error instanceof ApiError && (error.status === 0 || error.status >= 500)
          ? "Could not reach the server. Check your connection and try again."
          : "Invalid username or password, or account inactive.",
      );
    }
  }

  if (sessionError) return <WorkspaceError />;

  if (!ready || user) {
    return (
      <WorkspaceLoading
        message={user ? "Opening workspace..." : "Loading workspace..."}
      />
    );
  }

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background text-foreground">
      <OfflineBanner />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        <Card className="overflow-hidden border-[#b99a46]/40 shadow-xl">
          <div className="border-b border-[#b99a46]/40 bg-[#103b20] px-5 py-5 text-[#fff9e9] sm:px-6">
            <div className="flex items-center gap-3.5">
              <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-[#d6b45e] bg-[#092b16] shadow-md">
                <Image
                  src="/images/Sambar&SpicyRestaurantLogo.png"
                  alt="Sambar & Spicy Logo"
                  width={48}
                  height={48}
                  className="size-full object-cover"
                  priority
                />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#ebc96f]">
                  Restaurant Workspace
                </p>
                <p className="truncate text-lg font-bold tracking-tight text-[#fff7dc]">
                  Sambar &amp; Spicy
                </p>
              </div>
            </div>
          </div>

          <CardHeader className="pb-3">
            <CardTitle className="text-xl sm:text-2xl">Welcome back</CardTitle>
            <CardDescription>
              Sign in to access counter billing, inventory, and reports.
              Signing in here signs out any other device using this account.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {notice && (
              <Alert variant="info" role="status" className="mb-4">
                {notice}
              </Alert>
            )}
            {waiting ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                      <ShieldAlert size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-foreground">
                        Account already signed in on another device
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        We notified the previous device. If it does not cancel, it
                        will log out automatically and you will be signed in here.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 text-xs font-semibold text-foreground">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Clock size={13} aria-hidden="true" />
                      Waiting for previous device
                    </span>
                    <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 font-bold tabular-nums text-amber-950 dark:bg-amber-900 dark:text-amber-100">
                      {waiting.secondsLeft}s
                    </span>
                  </div>
                  <div
                    className="mt-2 h-2 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-950"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, waiting.countdown_seconds)}
                    aria-valuenow={waiting.secondsLeft}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{
                        width: `${Math.round(
                          (waiting.secondsLeft /
                            Math.max(1, waiting.countdown_seconds)) *
                            100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-full"
                  loading={aborting}
                  onClick={() => void abortWaiting()}
                >
                  {aborting ? "Cancelling..." : "Cancel sign-in"}
                </Button>
              </div>
            ) : (
            <>
            <form
              onSubmit={handleSubmit(submit)}
              noValidate
              className="space-y-4"
            >
              <FormField
                label="Username"
                htmlFor="username"
                required
                error={errors.username?.message}
              >
                <Input
                  id="username"
                  autoComplete="username"
                  placeholder="Enter your username"
                  leadingIcon={<UserIcon className="size-4" />}
                  error={Boolean(errors.username)}
                  {...register("username")}
                />
              </FormField>

              <FormField
                label="Password"
                htmlFor="password"
                required
                error={errors.password?.message}
              >
                <Input
                  id="password"
                  type="password"
                  showPasswordToggle
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  leadingIcon={<Lock className="size-4" />}
                  error={Boolean(errors.password)}
                  {...register("password")}
                />
              </FormField>

              {error && (
                <Alert variant="destructive" role="alert">
                  {error}
                </Alert>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={pending === "form"}
                disabled={pending !== null}
                rightIcon={<ArrowRight size={17} aria-hidden="true" />}
              >
                {pending === "form" ? "Signing in..." : "Sign in"}
              </Button>
              <span className="sr-only" role="status">
                {pending === "form" ? "Signing in, please wait." : ""}
              </span>
            </form>

            {dataMode === "mock" && (
              <div className="mt-6 border-t border-border pt-5">
                <div className="flex justify-between gap-2 text-sm font-semibold">
                  <span>Quick demo login</span>
                  <span className="font-normal text-muted-foreground">
                    Choose a role
                  </span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <Button
                    variant="outline"
                    className="h-auto min-h-16 flex-col gap-1 whitespace-normal py-2"
                    aria-label="Admin"
                    disabled={pending !== null}
                    onClick={() => void demo("ADMIN")}
                  >
                    <strong>{pending === "ADMIN" ? "Signing in..." : "Admin"}</strong>
                    <small>Store Admin</small>
                    <span className="text-xs font-normal text-muted-foreground">
                      Full access
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="h-auto min-h-16 flex-col gap-1 whitespace-normal py-2"
                    aria-label="Billing"
                    disabled={pending !== null}
                    onClick={() => void demo("BILLING")}
                  >
                    <strong>{pending === "BILLING" ? "Signing in..." : "Billing"}</strong>
                    <small>Counter Cashier</small>
                    <span className="text-xs font-normal text-muted-foreground">
                      Billing only
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="h-auto min-h-16 flex-col gap-1 whitespace-normal py-2"
                    aria-label="Read only"
                    disabled={pending !== null}
                    onClick={() => void demo("READ_ONLY")}
                  >
                    <strong>{pending === "READ_ONLY" ? "Signing in..." : "Read only"}</strong>
                    <small>Account Viewer</small>
                    <span className="text-xs font-normal text-muted-foreground">
                      View access
                    </span>
                  </Button>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Demo credentials: admin, cashier or viewer / demo
                </p>
                <Button
                  variant="link"
                  className="mt-2 h-auto min-h-0 p-0"
                  onClick={() => setResetOpen(true)}
                >
                  Reset Demo Data
                </Button>
              </div>
            )}
            </>
            )}
          </CardContent>
        </Card>
        <p className="mt-5 text-center text-xs text-muted-foreground">
          Single outlet <span className="px-1">&middot;</span> Counter operations
        </p>
      </div>
      {dataMode === "mock" && (
        <ResetDemoDialog
          open={resetOpen}
          onOpenChange={setResetOpen}
          onDone={() => setBanner("Demo data was reset successfully.")}
        />
      )}
    </main>
  );
}
