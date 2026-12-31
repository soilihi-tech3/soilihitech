const TEMP_LOCK_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const TEMP_LOCK_REASON = "5_tentatives_mdp";

function isTempLock(user) {
  return Boolean(user && user.statut === "suspendu" && user.lockReason === TEMP_LOCK_REASON && user.lockedAt);
}

function getLockRemainingMs(user) {
  if (!isTempLock(user)) return 0;
  const elapsed = Date.now() - new Date(user.lockedAt).getTime();
  if (isNaN(elapsed)) return 0;
  return Math.max(0, TEMP_LOCK_DURATION_MS - elapsed);
}

function formatRemainingTime(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0 && secs > 0) return `${mins} min ${secs} s`;
  if (mins > 0) return `${mins} min`;
  return `${secs} s`;
}

/**
 * Si le compte était bloqué temporairement (5 tentatives MDP) et que les 5 minutes sont écoulées,
 * le débloque automatiquement en base et retourne true.
 */
async function unlockExpiredTempLockIfNeeded(user) {
  if (!isTempLock(user)) return false;
  const elapsed = Date.now() - new Date(user.lockedAt).getTime();
  if (elapsed >= TEMP_LOCK_DURATION_MS) {
    user.statut = "actif";
    user.failedLoginAttempts = 0;
    user.lockedAt = null;
    user.lockReason = null;
    await user.save();
    return true;
  }
  return false;
}

/**
 * Construit le message d'erreur adapté au rôle (admin, employe, client) et au type de blocage.
 */
function buildBlockedMessage(user, remainingMs = 0) {
  const isTemp = user?.lockReason === TEMP_LOCK_REASON;
  const timeLabel = remainingMs > 0 ? formatRemainingTime(remainingMs) : "5 min";

  if (isTemp) {
    if (user.role === "admin") {
      return `Votre compte a été désactivé temporairement pendant 5 minutes après 5 tentatives incorrectes (temps restant : ${timeLabel}). Patientez ${timeLabel} ou contactez le Super Administrateur pour le réactiver immédiatement.`;
    }
    if (user.role === "employe") {
      return `Votre compte a été désactivé temporairement pendant 5 minutes après 5 tentatives incorrectes (temps restant : ${timeLabel}). Patientez ${timeLabel} ou contactez l'Administrateur de votre boutique pour le réactiver immédiatement.`;
    }
    return `Votre compte a été temporairement désactivé pendant 5 minutes après 5 tentatives de mot de passe incorrectes. Veuillez patienter ${timeLabel} avant de réessayer.`;
  }

  if (user?.role === "admin") {
    return "Votre compte Administrateur est désactivé. Veuillez contacter le Super Administrateur pour le réactiver.";
  }
  if (user?.role === "employe") {
    return "Votre compte Employé est désactivé. Veuillez contacter l'Administrateur de votre boutique pour le réactiver.";
  }
  return "Votre compte est actuellement suspendu. Veuillez contacter l'équipe de la boutique.";
}

function parseDeviceLabel(userAgent = "") {
  const ua = String(userAgent || "").trim();
  if (!ua) return "Appareil inconnu";

  let os = "Appareil";
  if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Macintosh|Mac OS/i.test(ua)) os = "Mac";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  let browser = "Navigateur";
  if (/Edg/i.test(ua)) browser = "Edge";
  else if (/Chrome|CriOS/i.test(ua)) browser = "Chrome";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/Safari/i.test(ua)) browser = "Safari";

  return `${os} (${browser})`;
}

module.exports = {
  TEMP_LOCK_DURATION_MS,
  TEMP_LOCK_REASON,
  isTempLock,
  getLockRemainingMs,
  formatRemainingTime,
  unlockExpiredTempLockIfNeeded,
  buildBlockedMessage,
  parseDeviceLabel
};
