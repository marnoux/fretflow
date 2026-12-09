import { Download, Share, Smartphone, X } from "lucide-react";

interface InstallPromptBannerProps {
  canPromptInstall: boolean;
  showIosTip: boolean;
  isDismissed: boolean;
  onPromptInstall: () => void;
  onDismiss: () => void;
}

/**
 * Calm, non-blocking, dismissible install strip for Android/Desktop (beforeinstallprompt)
 * and iOS Safari (Add to Home Screen guidance). Never renders as a blocking modal.
 */
export function InstallPromptBanner({
  canPromptInstall,
  showIosTip,
  isDismissed,
  onPromptInstall,
  onDismiss,
}: InstallPromptBannerProps) {
  if (isDismissed || (!canPromptInstall && !showIosTip)) {
    return null;
  }

  return (
    <aside
      aria-label="Install app for offline use"
      className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 text-xs text-zinc-300"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {canPromptInstall ? (
          <Smartphone
            className="h-4 w-4 shrink-0 text-teal-400"
            aria-hidden="true"
          />
        ) : (
          <Share
            className="h-4 w-4 shrink-0 text-teal-400"
            aria-hidden="true"
          />
        )}
        <p className="leading-snug text-zinc-300">
          {canPromptInstall ? (
            "Install FretFlow for full-screen, offline practice."
          ) : (
            <>
              Tap <span className="font-medium text-zinc-100">Share</span> →{" "}
              <span className="font-medium text-zinc-100">
                Add to Home Screen
              </span>{" "}
              for full-screen offline use.
            </>
          )}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {canPromptInstall && (
          <button
            id="btn-banner-install"
            type="button"
            onClick={onPromptInstall}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white touch-manipulation"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Install
          </button>
        )}
        <button
          id="btn-banner-dismiss-install"
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss install tip"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
