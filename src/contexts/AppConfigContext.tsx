import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { subscriptionService, SUBSCRIPTION_STORAGE_KEY } from "@/services/subscriptionService";
import { PremiumGateSheet } from "@/components/subscription/PremiumGateSheet";
import { DownloadLimitGateSheet } from "@/components/subscription/DownloadLimitGateSheet";
import AuthSheet from "@/components/AuthSheet";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { PREMIUM_DEV_BYPASS } from "@/config/premium";
import { quotaEvents } from "@/lib/quotaEvents";
import { isGuestUser, getPersistedUserId } from "@/lib/guest-auth";

interface AppConfig {
  premiumEnabled: boolean;
  premiumLoading: boolean;
  daysRemaining?: number;
  expiresAt?: string;
  refreshPremium: () => Promise<void>;
  requirePremium: (action: () => void, subjectName?: string) => void;
  openPremiumGate: (subjectName?: string, onSuccess?: () => void) => void;
  openDownloadLimitGate: (onSuccess?: () => void) => void;
}

const AppConfigContext = createContext<AppConfig>({
  premiumEnabled: false,
  premiumLoading: true,
  refreshPremium: async () => {},
  requirePremium: () => {},
  openPremiumGate: () => {},
  openDownloadLimitGate: () => {},
});

export function AppConfigProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [premiumLoading, setPremiumLoading] = useState(true);
  const [premiumEnabled, setPremiumEnabled] = useState(PREMIUM_DEV_BYPASS);
  const [daysRemaining, setDaysRemaining] = useState<number | undefined>();
  const [expiresAt, setExpiresAt] = useState<string | undefined>();
  const [gateOpen, setGateOpen] = useState(false);
  const [gateSubject, setGateSubject] = useState<string | undefined>();
  const [downloadLimitGateOpen, setDownloadLimitGateOpen] = useState(false);
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const pendingGateRef = useRef<"premium" | "download" | null>(null);
  const pendingOpenAfterAuthRef = useRef<"premium" | "download" | null>(null);
  const pendingSuccessCallbackRef = useRef<(() => void) | null>(null);
  const premiumRef = useRef(PREMIUM_DEV_BYPASS);

  /** Single place that mirrors a subscription status into React state. */
  const applyStatus = useCallback((status: {
    hasPremiumAccess: boolean;
    daysRemaining?: number;
    expires?: string;
  }) => {
    const active = status.hasPremiumAccess;
    const wasActive = premiumRef.current;
    premiumRef.current = active;
    setPremiumEnabled(active);
    setDaysRemaining(status.daysRemaining);
    setExpiresAt(status.expires);
    // Only announce the free -> premium transition, otherwise every quota
    // refresh would re-emit and loop through the listener below.
    if (active && !wasActive) {
      quotaEvents.emit();
    }
  }, []);

  const refreshPremium = useCallback(async () => {
    if (PREMIUM_DEV_BYPASS) {
      applyStatus({ hasPremiumAccess: true });
      setPremiumLoading(false);
      return;
    }
    setPremiumLoading(true);
    try {
      await subscriptionService.initialize(user?.id ?? getPersistedUserId());
      applyStatus(await subscriptionService.getStatus());
    } catch {
      try {
        applyStatus(await subscriptionService.getStatus());
      } catch {
        applyStatus({ hasPremiumAccess: false });
      }
    } finally {
      setPremiumLoading(false);
    }
  }, [user?.id, applyStatus]);

  /** Local-only refresh: reads what any window already wrote, never hits the network. */
  const refreshPremiumLocal = useCallback(async () => {
    if (PREMIUM_DEV_BYPASS) {
      applyStatus({ hasPremiumAccess: true });
      setPremiumLoading(false);
      return;
    }
    const stored = subscriptionService.refreshFromStorage();
    if (!stored) return;
    try {
      applyStatus(await subscriptionService.getStatus());
    } catch {
      /* keep the current state */
    }
  }, [applyStatus]);

  useEffect(() => { void refreshPremium(); }, [refreshPremium]);

  // A code redeemed anywhere must unlock every open window/tab immediately.
  useEffect(() => {
    const unsubscribeQuota = quotaEvents.subscribe(() => { void refreshPremiumLocal(); });

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === SUBSCRIPTION_STORAGE_KEY) {
        void refreshPremiumLocal();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refreshPremium();
    };

    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      unsubscribeQuota();
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshPremium, refreshPremiumLocal]);

  /**
   * Live check before showing a gate. A stale `premiumEnabled` must never make
   * a paying user type a second code.
   */
  const ensurePremiumNow = useCallback(async (): Promise<boolean> => {
    if (PREMIUM_DEV_BYPASS) return true;
    try {
      subscriptionService.refreshFromStorage();
      const status = await subscriptionService.getStatus();
      applyStatus(status);
      return status.hasPremiumAccess;
    } catch {
      return premiumRef.current;
    }
  }, [applyStatus]);

  const runPendingSuccess = useCallback(() => {
    const cb = pendingSuccessCallbackRef.current;
    pendingSuccessCallbackRef.current = null;
    if (!cb) return;
    try {
      cb();
    } catch (err) {
      console.warn("Post-code success callback failed:", err);
    }
  }, []);

  const openPremiumGate = useCallback(async (subjectName?: string, onSuccess?: () => void) => {
    pendingSuccessCallbackRef.current = onSuccess ?? null;
    setGateSubject(subjectName);

    if (await ensurePremiumNow()) {
      runPendingSuccess();
      return;
    }

    if (isGuestUser(user)) {
      pendingGateRef.current = "premium";
      setAuthGateOpen(true);
      return;
    }
    setGateOpen(true);
  }, [user, ensurePremiumNow, runPendingSuccess]);

  const openDownloadLimitGate = useCallback(async (onSuccess?: () => void) => {
    pendingSuccessCallbackRef.current = onSuccess ?? null;

    if (await ensurePremiumNow()) {
      runPendingSuccess();
      return;
    }

    if (isGuestUser(user)) {
      pendingGateRef.current = "download";
      setAuthGateOpen(true);
      return;
    }
    setDownloadLimitGateOpen(true);
  }, [user, ensurePremiumNow, runPendingSuccess]);

  const handleAuthGateClose = useCallback((signedIn?: boolean) => {
    setAuthGateOpen(false);
    if (!signedIn) {
      pendingGateRef.current = null;
      pendingOpenAfterAuthRef.current = null;
      pendingSuccessCallbackRef.current = null;
      return;
    }
    pendingOpenAfterAuthRef.current = pendingGateRef.current;
    pendingGateRef.current = null;
  }, []);

  const handleGateSuccess = useCallback(() => {
    void refreshPremium();
    quotaEvents.emit();
    runPendingSuccess();
  }, [refreshPremium, runPendingSuccess]);

  useEffect(() => {
    if (!pendingOpenAfterAuthRef.current) return;
    if (isGuestUser(user)) return;

    const kind = pendingOpenAfterAuthRef.current;
    pendingOpenAfterAuthRef.current = null;
    if (kind === "premium") {
      setGateOpen(true);
    } else if (kind === "download") {
      setDownloadLimitGateOpen(true);
    }
  }, [user]);

  const requirePremium = useCallback((action: () => void, subjectName?: string) => {
    if (premiumRef.current) { action(); return; }
    void openPremiumGate(subjectName, action);
  }, [openPremiumGate]);

  const value = useMemo(() => ({
    premiumEnabled, premiumLoading, daysRemaining, expiresAt, refreshPremium, requirePremium, openPremiumGate, openDownloadLimitGate,
  }), [premiumEnabled, premiumLoading, daysRemaining, expiresAt, refreshPremium, requirePremium, openPremiumGate, openDownloadLimitGate]);

  return (
    <AppConfigContext.Provider value={value}>
      {children}
      <AuthSheet
        open={authGateOpen}
        onClose={handleAuthGateClose}
        message={t("premiumSignInRequired")}
      />
      <PremiumGateSheet
        open={gateOpen}
        onClose={() => { setGateOpen(false); pendingSuccessCallbackRef.current = null; }}
        onSuccess={handleGateSuccess}
        subjectName={gateSubject}
      />
      <DownloadLimitGateSheet
        open={downloadLimitGateOpen}
        onClose={() => { setDownloadLimitGateOpen(false); pendingSuccessCallbackRef.current = null; }}
        onSuccess={handleGateSuccess}
      />
    </AppConfigContext.Provider>
  );
}

export const useAppConfig = () => useContext(AppConfigContext);
export const usePremium = () => {
  const c = useAppConfig();
  return {
    isPremium: c.premiumEnabled,
    loading: c.premiumLoading,
    daysRemaining: c.daysRemaining,
    expiresAt: c.expiresAt,
    refresh: c.refreshPremium,
    requirePremium: c.requirePremium,
    openPremiumGate: c.openPremiumGate,
    openDownloadLimitGate: c.openDownloadLimitGate,
  };
};
