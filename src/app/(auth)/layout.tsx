import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (viewer) redirect("/");
  return (
    <div className="min-h-dvh">
      <div className="grain" />
      <header className="border-b border-line bg-ink/90 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-lg px-4 py-3">
          <div className="font-display text-[1.75rem] tracking-wide text-paper">SKATESPOTTER</div>
          <div className="mt-0.5 text-[11px] tracking-wide text-mute">Skate it - Log it - Share it</div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg p-4">{children}</main>
    </div>
  );
}
