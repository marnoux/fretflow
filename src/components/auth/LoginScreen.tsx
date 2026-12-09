import { AlertCircle, Cloud, Loader2 } from "lucide-react";

interface LoginScreenProps {
  isSigningIn: boolean;
  error: string | null;
  onSignInWithGoogle: () => void;
}

export function LoginScreen({
  isSigningIn,
  error,
  onSignInWithGoogle,
}: LoginScreenProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-4 py-10 text-zinc-100">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-7 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 p-2 shadow-inner">
            <img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />
          </div>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-zinc-100">
            Welcome to FretFlow
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            Sign in with Google to sync your projects, practice logs, recorded
            riffs, scale player, and ear training progress across devices.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 text-xs leading-relaxed text-amber-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        <button
          id="btn-google-signin"
          type="button"
          onClick={onSignInWithGoogle}
          disabled={isSigningIn}
          className="mt-6 flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-zinc-700/80 bg-zinc-100 px-4 py-3 text-sm font-semibold text-zinc-950 shadow-sm transition-all hover:bg-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70 touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          {isSigningIn ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-zinc-700" />
              <span>Signing in…</span>
            </>
          ) : (
            <>
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.96-1.07 7.94-2.92l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.29 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.28a12 12 0 0 0 0 10.76l4.01-3.1z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.28 6.62l4.01 3.1C6.23 6.88 8.88 4.77 12 4.77z"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
          <Cloud className="h-3.5 w-3.5 text-teal-400/80" aria-hidden="true" />
          <span>Backed by PocketBase</span>
        </div>
      </div>
    </main>
  );
}
