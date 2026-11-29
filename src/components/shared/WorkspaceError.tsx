"use client";

export function WorkspaceError() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-6 text-center text-foreground">
      <div role="alert" className="max-w-sm space-y-4">
        <h1 className="text-xl font-bold">Workspace unavailable</h1>
        <p className="text-muted-foreground">Could not connect to the server. Check your connection and try again.</p>
        <button type="button" className="rounded-md bg-[#17552f] px-5 py-2 font-semibold text-white" onClick={() => window.location.reload()}>Try again</button>
      </div>
    </main>
  );
}
