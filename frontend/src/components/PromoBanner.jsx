import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

export const PROMO_THEMES = {
  orange: {
    label: "Orange Promo",
    bg: "linear-gradient(90deg, #FF5500 0%, #FF6B00 50%, #EA580C 100%)",
    shadow: "0 8px 22px -6px rgba(234, 88, 12, 0.45)"
  },
  blue: {
    label: "Bleu Économe",
    bg: "linear-gradient(90deg, #1D4ED8 0%, #2563EB 50%, #1E40AF 100%)",
    shadow: "0 8px 22px -6px rgba(37, 99, 235, 0.45)"
  },
  red: {
    label: "Rouge Flash",
    bg: "linear-gradient(90deg, #DC2626 0%, #EF4444 50%, #B91C1C 100%)",
    shadow: "0 8px 22px -6px rgba(220, 38, 38, 0.45)"
  },
  dark: {
    label: "Black Friday",
    bg: "linear-gradient(90deg, #0F172A 0%, #1E293B 55%, #090D16 100%)",
    shadow: "0 8px 22px -6px rgba(15, 23, 42, 0.5)"
  },
  green: {
    label: "Vert Offre",
    bg: "linear-gradient(90deg, #059669 0%, #10B981 50%, #047857 100%)",
    shadow: "0 8px 22px -6px rgba(5, 150, 105, 0.45)"
  }
};

export function parsePromoBanner(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof raw === "object" ? raw : null;
}

function getTimeParts(endDateMs, nowMs) {
  const diff = Math.max(0, endDateMs - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    expired: diff <= 0,
    days: String(days).padStart(2, "0"),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0")
  };
}

export default function PromoBanner({ promoBanner, previewMode = false }) {
  const promo = parsePromoBanner(promoBanner);
  const [now, setNow] = useState(() => Date.now());

  const endMs = promo?.dateFin ? new Date(promo.dateFin).getTime() : null;
  const startMs = promo?.dateDebut ? new Date(promo.dateDebut).getTime() : null;
  const hasValidEnd = Number.isFinite(endMs);
  const hasValidStart = Number.isFinite(startMs);

  useEffect(() => {
    if (!hasValidEnd) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasValidEnd]);

  if (!promo) return null;

  if (!previewMode) {
    if (!promo.actif) return null;
    if (hasValidStart && now < startMs) return null;
    if (hasValidEnd && now >= endMs) return null;
  }

  const theme = PROMO_THEMES[promo.couleur] || PROMO_THEMES.orange;
  const time = hasValidEnd ? getTimeParts(endMs, now) : null;
  const message = promo.message?.trim() || "🎉 Offres spéciales en cours sur notre boutique !";
  const ctaText = promo.boutonTexte?.trim() || "EN SAVOIR PLUS";
  const ctaLink = promo.boutonLien?.trim() || "/catalogue";
  const isExternal = /^https?:\/\//i.test(ctaLink);

  const ctaElement = previewMode ? (
    <span className="bs-promo-cta">
      <span>{ctaText}</span>
      <ArrowRight size={14} strokeWidth={2.6} />
    </span>
  ) : isExternal ? (
    <a href={ctaLink} target="_blank" rel="noopener noreferrer" className="bs-promo-cta">
      <span>{ctaText}</span>
      <ArrowRight size={14} strokeWidth={2.6} />
    </a>
  ) : (
    <Link to={ctaLink} className="bs-promo-cta">
      <span>{ctaText}</span>
      <ArrowRight size={14} strokeWidth={2.6} />
    </Link>
  );

  return (
    <div
      className="bs-promo-banner"
      style={{
        background: theme.bg,
        boxShadow: theme.shadow
      }}
    >
      {time && (
        <div className="bs-promo-timer" aria-label="Temps restant">
          <span><strong>{time.days}</strong><small>j</small></span>
          <span><strong>{time.hours}</strong><small>h</small></span>
          <span><strong>{time.minutes}</strong><small>mn</small></span>
          <span><strong>{time.seconds}</strong><small>s</small></span>
        </div>
      )}

      <div className="bs-promo-msg">{message}</div>

      {ctaText && ctaElement}
    </div>
  );
}
