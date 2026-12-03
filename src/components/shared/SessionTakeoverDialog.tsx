"use client";
import { AlertTriangle, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function SessionTakeoverDialog({
  open,
  deviceLabel,
  requestedIp,
  secondsLeft,
  totalSeconds,
  busy,
  error,
  onCancel,
  onApprove,
}: {
  open: boolean;
  deviceLabel?: string | null;
  requestedIp?: string | null;
  secondsLeft: number;
  totalSeconds: number;
  busy: "cancel" | "approve" | null;
  error?: string;
  onCancel: () => void;
  onApprove: () => void;
}) {
  const safeTotal = Math.max(1, totalSeconds);
  const clamped = Math.max(0, Math.min(safeTotal, secondsLeft));
  const percent = Math.round((clamped / safeTotal) * 100);
  const deviceDetail = [deviceLabel?.trim() || "Another device", requestedIp?.trim()]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog open={open}>
      <DialogContent
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
              <AlertTriangle size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold">
                New login detected on another device
              </DialogTitle>
              <DialogDescription className="mt-1 text-sm text-muted-foreground">
                {deviceDetail} is trying to sign in to your account. If you do not
                cancel, you will be automatically logged out.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
              <span>Automatic logout countdown</span>
              <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-950 dark:bg-amber-900 dark:text-amber-100">
                {clamped}s remaining
              </span>
            </div>
            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-950"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={safeTotal}
              aria-valuenow={clamped}
            >
              <div
                className="h-full rounded-full bg-amber-600 transition-all duration-300 dark:bg-amber-400"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              If this wasn&apos;t you or you want to keep working here, click{" "}
              <strong className="text-foreground">Cancel new login</strong>.
            </p>
          </div>

          {error && (
            <p className="text-sm font-medium text-destructive" role="alert">
              {error}
            </p>
          )}
        </DialogBody>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            loading={busy === "approve"}
            disabled={busy !== null}
            leftIcon={<LogOut size={15} aria-hidden="true" />}
            onClick={onApprove}
          >
            {busy === "approve" ? "Logging out..." : "Logout now"}
          </Button>
          <Button
            type="button"
            variant="default"
            loading={busy === "cancel"}
            disabled={busy !== null}
            leftIcon={<ShieldCheck size={16} aria-hidden="true" />}
            onClick={onCancel}
          >
            {busy === "cancel" ? "Cancelling..." : "Cancel new login"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
