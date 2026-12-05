import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  Check,
  Crown,
  Download,
  Key,
  Lock,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import TaskBar from "@/components/TaskBar";
import { RedeemCodeSheet } from "@/components/subscription/RedeemCodeSheet";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePremium } from "@/contexts/AppConfigContext";
import { useCodePricing } from "@/hooks/useCodePricing";
import { formatCodePrice, pricingTiers } from "@/lib/code-pricing";
import { FREE_SUBJECT_LIMIT } from "@/lib/premium-constants";
import { APP_FEATURES } from "@/config/app-features";
import { quotaEvents } from "@/lib/quotaEvents";

const WHATSAPP_NUMBER = "22890676722";

function CompareRow({
  label,
  free,
  premium,
  freeLocked = false,
}: {
  label: string;
  free: string;
  premium: string;
  freeLocked?: boolean;
}) {
  return (
    <div className="col-span-3 grid grid-cols-[1.3fr_1fr_1fr] items-center gap-2 border-t border-border/60 py-2 first:border-t-0 first:pt-0">
      <span className="text-xs font-bold text-foreground">{label}</span>
      <span className="flex items-center justify-center gap-1 text-center text-xs font-semibold text-muted-foreground">
        {freeLocked && <Lock className="h-3 w-3 shrink-0" />}
        {free}
      </span>
      <span className="flex items-center justify-center gap-1 text-center text-xs font-black text-premium">
        <Check className="h-3 w-3 shrink-0" />
        {premium}
      </span>
    </div>
  );
}

export default function Premium() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const { isPremium, loading, daysRemaining, expiresAt, refresh } = usePremium();
  const { pricing } = useCodePricing();
  const [showRedeem, setShowRedeem] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(72);

  const priceTiers = pricingTiers(pricing);
  const freeDownloads = String(APP_FEATURES.FREE_DOWNLOAD_LIMIT);

  useEffect(() => {
    if (!headerRef.current) return;
    const ro = new ResizeObserver(() => {
      setHeaderHeight(headerRef.current?.getBoundingClientRect().height ?? 0);
    });
    ro.observe(headerRef.current);
    return () => ro.disconnect();
  }, []);

  const expiresLabel = (() => {
    if (!expiresAt) return null;
    const date = new Date(expiresAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString(language === "fr" ? "fr-FR" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  })();

  const handleWhatsApp = () => {
    const message = encodeURIComponent(
      "Hello! I would like a Go Study! premium access code.",
    );
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${message}`, "_blank");
  };

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col pb-20">
      <div
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-10 bg-background/80 backdrop-blur-lg border-b border-border safe-area-top py-3"
      >
        <div className="header-inner flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-premium/15 border-2 border-premium/40 shrink-0">
            <Crown className="h-5 w-5 text-premium" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-black text-primary leading-tight">
              {t("premiumHubTitle")}
            </h1>
            <p className="text-[11px] font-semibold text-muted-foreground leading-snug truncate">
              {t("premiumHubSubtitle")}
            </p>
          </div>
        </div>
      </div>

      <div
        className="content-col flex flex-col gap-5 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        style={{ paddingTop: headerHeight + 24 }}
      >
        {/* Current plan */}
        <div
          className={`rounded-2xl border-2 p-5 flex flex-col gap-3 ${
            isPremium ? "bg-premium/10 border-premium/40" : "bg-card border-border"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 ${
                  isPremium
                    ? "bg-premium text-premium-foreground border-premium"
                    : "bg-muted border-border"
                }`}
              >
                <Crown
                  className={`h-5 w-5 ${isPremium ? "text-premium-foreground" : "text-muted-foreground"}`}
                />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wide text-muted-foreground">
                  {t("premiumYourPlan")}
                </p>
                <p className="text-lg font-black text-foreground leading-tight">
                  {isPremium
                    ? t("premiumPlanPremium")
                    : loading
                      ? "…"
                      : t("premiumPlanFree")}
                </p>
              </div>
            </div>
            {isPremium && (
              <span className="inline-flex items-center gap-1 rounded-full bg-premium/20 border border-premium/40 px-2 py-1 text-[10px] font-black text-premium">
                <Sparkles className="h-3 w-3" />
                {t("premiumCurrentPlan")}
              </span>
            )}
          </div>

          {isPremium ? (
            <div className="flex flex-col gap-1">
              {daysRemaining != null && daysRemaining > 0 && (
                <p className="text-sm font-black text-foreground">
                  {t("premiumDaysRemaining").replace("{n}", String(daysRemaining))}
                </p>
              )}
              {expiresLabel && (
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("premiumExpiresOn").replace("{date}", expiresLabel)}
                </p>
              )}
              <p className="text-xs font-semibold text-muted-foreground">
                {t("premiumActiveNow")}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Download className="h-4 w-4 text-muted-foreground shrink-0" />
                {t("premiumFreeDownloadLimit").replace("{n}", freeDownloads)}
              </div>
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
                {t("premiumFreeSubjectLimit").replace("{n}", String(FREE_SUBJECT_LIMIT))}
              </div>
            </div>
          )}
        </div>

        {/* Free vs Premium */}
        <div className="rounded-2xl bg-card border-2 border-border p-4 flex flex-col gap-2">
          <h3 className="text-sm font-black text-foreground">
            {t("premiumCompareTitle")}
          </h3>
          <div className="grid grid-cols-[1.3fr_1fr_1fr] items-center gap-2 pb-1">
            <span />
            <span className="text-center text-[10px] font-black uppercase text-muted-foreground">
              {t("premiumPlanFree")}
            </span>
            <span className="text-center text-[10px] font-black uppercase text-premium">
              {t("premiumPlanPremium")}
            </span>
          </div>
          <CompareRow
            label={t("downloads")}
            free={`${freeDownloads}${t("premiumPerMonthShort")}`}
            premium={t("premiumUnlimitedShort")}
          />
          <CompareRow
            label={t("premiumSubjectsLabel")}
            free={`${FREE_SUBJECT_LIMIT}`}
            premium={t("premiumAllSubjects")}
          />
          <CompareRow
            label={t("premiumPastSemesters")}
            free={t("premiumFeatureLocked")}
            premium={t("premiumFeatureUnlocked")}
            freeLocked
          />
        </div>

        {/* Pricing */}
        <div className="rounded-2xl bg-premium/10 border-2 border-premium/40 p-5 flex flex-col gap-3">
          <h3 className="text-sm font-black text-foreground">
            {t("premiumPricingTitle")}
          </h3>
          <ul className="flex flex-col gap-2">
            {priceTiers.map(({ months, price }) => (
              <li
                key={months}
                className="flex items-center justify-between rounded-xl bg-background/70 border border-premium/20 px-3 py-2.5"
              >
                <span className="text-sm font-black text-foreground">
                  {months === 1
                    ? t("premiumMonthsOne")
                    : t("premiumMonthsMany").replace("{n}", String(months))}
                </span>
                <span className="text-sm font-black text-premium">
                  {formatCodePrice(price, pricing.currency, language)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs font-semibold text-muted-foreground leading-relaxed border-t border-premium/20 pt-3">
            {t("premiumPricingHint")}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setShowRedeem(true)}
            className="w-full rounded-2xl bg-primary py-4 font-black text-primary-foreground active:scale-[0.98] transition-transform flex items-center justify-center gap-2 text-base border-2 border-foreground card-shadow"
          >
            <Key className="h-5 w-5" />
            {t("iHaveACode")}
          </button>
          <button
            type="button"
            onClick={() => navigate("/premium/how-to-get-code")}
            className="w-full rounded-2xl bg-secondary py-4 font-black text-foreground active:scale-[0.98] transition-transform flex items-center justify-center gap-2 text-base border-2 border-foreground card-shadow"
          >
            <Crown className="h-5 w-5" />
            {t("howToGetCode")}
          </button>
          <button
            type="button"
            onClick={handleWhatsApp}
            className="w-full rounded-2xl bg-[#25D366] py-3.5 font-black text-white active:scale-[0.98] transition-transform flex items-center justify-center gap-2 text-sm border-2 border-foreground/20"
          >
            <MessageCircle className="h-5 w-5" />
            {t("needACodeWhatsApp")}
          </button>
        </div>
      </div>

      <TaskBar showBack />

      <RedeemCodeSheet
        open={showRedeem}
        onClose={() => setShowRedeem(false)}
        onSuccess={() => {
          void refresh();
          quotaEvents.emit();
          setShowRedeem(false);
        }}
      />
    </div>
  );
}
