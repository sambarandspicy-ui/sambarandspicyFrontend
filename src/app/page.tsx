"use client";
import { WorkspaceError } from "@/components/shared/WorkspaceError";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { WorkspaceLoading } from "@/components/shared/WorkspaceLoading";
export default function Home() {
  const { user, ready, sessionError } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (ready && !sessionError) router.replace(user ? "/billing" : "/login");
  }, [ready, user, sessionError, router]);
  return sessionError ? <WorkspaceError /> : <WorkspaceLoading />;
}
