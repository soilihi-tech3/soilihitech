const express = require("express");
const bcrypt = require("bcryptjs");
const { User } = require("../models");
const { signToken } = require("../utils/jwt");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

const { sendOtpEmail } = require("../services/email.service");

const rateLimit = require("express-rate-limit");
const crypto = require("crypto");
const { envoyerOTP, envoyerResetMotDePasse, envoyerAlerteTentativeConnexion } = require("../services/emailService");
const { getCache, setCache, delCache } = require("../config/cache");
const {
  getLockRemainingMs,
  unlockExpiredTempLockIfNeeded,
  buildBlockedMessage,
  parseDeviceLabel,
  TEMP_LOCK_REASON
} = require("../utils/accountLock");


function publicUser(user) {
  let boutiquesGerees = user.boutiquesGerees;
  if (typeof boutiquesGerees === "string") {
    try { boutiquesGerees = JSON.parse(boutiquesGerees); } catch (e) { boutiquesGerees = []; }
  }
  if (!Array.isArray(boutiquesGerees)) boutiquesGerees = [];

  return {
    id: user.id, nom: user.nom, email: user.email, telephone: user.telephone,
    adresse: user.adresse, role: user.role, boutiqueId: user.boutiqueId, permissions: user.permissions,
    deviseAutorisee: user.deviseAutorisee || "TOUTES",
    peutGererPlusieursBoutiques: Boolean(user.peutGererPlusieursBoutiques),
    boutiquesGerees,
    isEmailVerified: user.isEmailVerified, mustChangePassword: user.mustChangePassword,
  };
}

// Rate limiting pour les inscriptions (max 5 par heure par IP)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { message: "Trop de tentatives d'inscription depuis cette adresse IP. Veuillez réessayer dans une heure." }
});

// Middleware de limitation pour le renvoi d'OTP (max 3 par heure par email/tel)
const resendOtpLimiter = async (req, res, next) => {
  try {
    const identifier = (req.body.email || req.body.telephone || "").toLowerCase().trim();
    if (!identifier) return next();
    const redisKey = `otp_resend_count:${identifier}`;
    const count = (await getCache(redisKey)) || 0;
    if (count >= 3) {
      return res.status(429).json({ message: "Limite atteinte : maximum 3 renvois de code par heure. Veuillez patienter." });
    }
    await setCache(redisKey, Number(count) + 1, 3600);
    next();
  } catch (err) { next(); }
};

function validateBackendPhoneLength(rawPhone) {
  const str = String(rawPhone || "").trim().replace(/\s+/g, "");
  if (!str) return { valid: false, message: "Le numéro de téléphone est requis." };
  const rules = [
    { dial: "+269", name: "Comores", min: 7, max: 7 },
    { dial: "+221", name: "Sénégal", min: 9, max: 9 },
    { dial: "+225", name: "Côte d'Ivoire", min: 10, max: 10 },
    { dial: "+261", name: "Madagascar", min: 9, max: 9 },
    { dial: "+262", name: "Mayotte/Réunion", min: 9, max: 9 },
    { dial: "+33", name: "France", min: 9, max: 9 },
    { dial: "+212", name: "Maroc", min: 9, max: 9 },
    { dial: "+213", name: "Algérie", min: 9, max: 9 },
    { dial: "+216", name: "Tunisie", min: 8, max: 8 },
    { dial: "+237", name: "Cameroun", min: 9, max: 9 },
    { dial: "+223", name: "Mali", min: 8, max: 8 },
    { dial: "+224", name: "Guinée", min: 9, max: 9 },
    { dial: "+226", name: "Burkina Faso", min: 8, max: 8 },
    { dial: "+227", name: "Niger", min: 8, max: 8 },
    { dial: "+228", name: "Togo", min: 8, max: 8 }
  ];
  const matched = rules.find((r) => str.startsWith(r.dial));
  if (matched) {
    const natDigits = str.slice(matched.dial.length).replace(/[^0-9]/g, "");
    if (natDigits.length < matched.min || natDigits.length > matched.max) {
      const lenDesc = matched.min === matched.max ? `exactement ${matched.min} chiffres` : `entre ${matched.min} et ${matched.max} chiffres`;
      return {
        valid: false,
        message: `Pour ${matched.name} (${matched.dial}), le numéro doit contenir ${lenDesc}.`
      };
    }
    return { valid: true, formatted: `${matched.dial}${natDigits}` };
  }
  const totalDigits = str.replace(/[^0-9]/g, "");
  if (totalDigits.length < 7 || totalDigits.length > 15) {
    return { valid: false, message: "Numéro de téléphone invalide." };
  }
  return { valid: true, formatted: str };
}

// Inscription client avec génération OTP à 6 chiffres
router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const { nom, email, telephone, motDePasse } = req.body;
    const cleanNom = nom ? String(nom).trim() : "";
    const rawPhone = telephone ? String(telephone).trim() : "";
    const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;

    if (!cleanNom || !rawPhone || !motDePasse) {
      return res.status(400).json({ message: "Le nom, le numéro de téléphone et le mot de passe sont requis." });
    }
    const phoneCheck = validateBackendPhoneLength(rawPhone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ message: phoneCheck.message });
    }
    const cleanPhone = phoneCheck.formatted;

    const targetBoutiqueId = req.boutique?.id ? Number(req.boutique.id) : null;
    const { Op } = require("sequelize");
    const whereCond = [{ telephone: cleanPhone }];
    if (cleanEmail) whereCond.push({ email: cleanEmail });

    const existWhere = targetBoutiqueId
      ? { boutiqueId: targetBoutiqueId, [Op.or]: whereCond }
      : { [Op.or]: whereCond };
    const existUser = await User.findOne({ where: existWhere });

    if (existUser) {
      if (existUser.isEmailVerified) {
        return res.status(409).json({ message: "Un compte vérifié existe déjà avec ce numéro de téléphone ou cet e-mail." });
      }
      
      // Si aucun email fourni, valider automatiquement le compte sans exiger d'OTP
      if (!cleanEmail) {
        existUser.nom = cleanNom;
        existUser.telephone = cleanPhone;
        existUser.boutiqueId = existUser.boutiqueId || targetBoutiqueId;
        existUser.motDePasseHash = await bcrypt.hash(motDePasse, 10);
        existUser.isEmailVerified = true;
        existUser.otpCode = null;
        existUser.otpExpiresAt = null;
        await existUser.save();

        const token = signToken({ id: existUser.id, role: existUser.role });
        return res.status(200).json({
          requireOtp: false,
          token,
          user: publicUser(existUser),
          message: `Connexion réussie ! Bienvenue sur ${req.boutique?.nom || "la boutique"}.`
        });
      }

      // Compte existant non vérifié avec email : envoi OTP
      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
      const motDePasseHash = await bcrypt.hash(motDePasse, 10);

      existUser.nom = cleanNom;
      existUser.email = cleanEmail;
      existUser.telephone = cleanPhone;
      existUser.boutiqueId = existUser.boutiqueId || targetBoutiqueId;
      existUser.motDePasseHash = motDePasseHash;
      existUser.otpCode = otpCode;
      existUser.otpExpiresAt = otpExpiresAt;
      await existUser.save();

      const primaryId = cleanEmail || cleanPhone;
      await setCache(`otp:${primaryId}`, otpCode, 600);
      if (cleanEmail && cleanPhone) await setCache(`otp:${cleanPhone}`, otpCode, 600);

      envoyerOTP(cleanEmail, otpCode, cleanNom).catch(err => console.error("⚠️ OTP email non envoyé:", err.message));

      const token = signToken({ id: existUser.id, role: existUser.role });

      return res.status(200).json({
        requireOtp: true,
        token,
        user: publicUser(existUser),
        email: existUser.email,
        telephone: existUser.telephone,
        message: "Code de vérification à 6 chiffres envoyé pour valider votre compte."
      });
    }

    const motDePasseHash = await bcrypt.hash(motDePasse, 10);

    // Si pas d'email fourni, le compte est validé immédiatement sans OTP
    if (!cleanEmail) {
      const user = await User.create({
        nom: cleanNom,
        email: null,
        telephone: cleanPhone,
        motDePasseHash,
        role: "client",
        boutiqueId: targetBoutiqueId,
        otpCode: null,
        otpExpiresAt: null,
        isEmailVerified: true
      });

      const token = signToken({ id: user.id, role: user.role });
      return res.status(201).json({
        requireOtp: false,
        token,
        user: publicUser(user),
        telephone: user.telephone,
        message: `Compte créé avec succès ! Bienvenue sur ${req.boutique?.nom || "la boutique"}.`
      });
    }

    // Si email fourni, envoyer le code OTP classique
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const user = await User.create({
      nom: cleanNom,
      email: cleanEmail,
      telephone: cleanPhone,
      motDePasseHash,
      role: "client",
      boutiqueId: targetBoutiqueId,
      otpCode,
      otpExpiresAt,
      isEmailVerified: false
    });

    const primaryId = cleanEmail || cleanPhone;
    await setCache(`otp:${primaryId}`, otpCode, 600);
    if (cleanEmail && cleanPhone) await setCache(`otp:${cleanPhone}`, otpCode, 600);

    envoyerOTP(cleanEmail, otpCode, cleanNom).catch(err => console.error("⚠️ OTP email non envoyé:", err.message));

    const token = signToken({ id: user.id, role: user.role });

    res.status(201).json({
      requireOtp: true,
      token,
      user: publicUser(user),
      email: user.email,
      telephone: user.telephone,
      message: "Compte créé avec succès ! Un code de vérification à 6 chiffres a été envoyé par e-mail."
    });
  } catch (err) { next(err); }
});

// Vérification du code OTP à 6 chiffres
router.post("/verify-otp", async (req, res, next) => {
  try {
    const { email, telephone, otpCode } = req.body;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const cleanPhone = telephone ? String(telephone).trim() : null;
    const cleanOtp = otpCode ? String(otpCode).trim() : null;

    if (!cleanOtp) {
      return res.status(400).json({ message: "Veuillez saisir le code OTP à 6 chiffres." });
    }

    const identifier = cleanEmail || cleanPhone;
    if (!identifier) {
      return res.status(400).json({ message: "Aucun identifiant fourni pour la vérification." });
    }

    // Vérifier le compteur d'échecs (max 5 tentatives)
    const attemptsKey = `otp_attempts:${identifier}`;
    const attempts = (await getCache(attemptsKey)) || 0;
    if (attempts >= 5) {
      return res.status(429).json({ message: "Trop de tentatives échouées. Compte temporairement bloqué pour 15 minutes." });
    }

    const { Op } = require("sequelize");
    const whereConditions = [];
    if (cleanEmail) whereConditions.push({ email: cleanEmail });
    if (cleanPhone) whereConditions.push({ telephone: cleanPhone });

    const user = await User.findOne({ where: { [Op.or]: whereConditions } });
    if (!user) {
      return res.status(404).json({ message: "Compte introuvable." });
    }

    // Comparaison avec Redis puis BDD
    const redisOtp = await getCache(`otp:${identifier}`);
    const isOtpValid = (redisOtp && String(redisOtp) === cleanOtp) || 
                       (user.otpCode === cleanOtp && user.otpExpiresAt && new Date(user.otpExpiresAt) > new Date());

    if (!isOtpValid) {
      const newAttempts = Number(attempts) + 1;
      await setCache(attemptsKey, newAttempts, 900); // 15 min lock
      const remaining = 5 - newAttempts;
      return res.status(400).json({ 
        message: remaining > 0 
          ? `Code OTP incorrect. Il vous reste ${remaining} tentative(s).` 
          : "Nombre maximum de tentatives atteint. Compte temporairement bloqué pour 15 minutes." 
      });
    }

    // Validation réussie
    user.isEmailVerified = true;
    user.otpCode = null;
    user.otpExpiresAt = null;
    await user.save();

    // Nettoyage des compteurs Redis
    await delCache(`otp:${identifier}`);
    if (cleanEmail) await delCache(`otp:${cleanEmail}`);
    if (cleanPhone) await delCache(`otp:${cleanPhone}`);
    await delCache(attemptsKey);

    try {
      const { broadcast } = require("../utils/broadcaster");
      broadcast("user_registered", { userId: user.id, role: user.role, boutiqueId: user.boutiqueId });
    } catch (e) {}

    const token = signToken({ id: user.id, role: user.role });
    res.json({ success: true, message: "Vérification réussie ! Vous êtes connecté.", token, user: publicUser(user) });
  } catch (err) { next(err); }
});

// Renvoi du code OTP par email / notification
router.post("/resend-otp", resendOtpLimiter, async (req, res, next) => {
  try {
    const { email, telephone } = req.body;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const cleanPhone = telephone ? String(telephone).trim() : null;

    const { Op } = require("sequelize");
    const whereConditions = [];
    if (cleanEmail) whereConditions.push({ email: cleanEmail });
    if (cleanPhone) whereConditions.push({ telephone: cleanPhone });

    if (whereConditions.length === 0) {
      return res.status(400).json({ message: "Identifiant requis." });
    }

    const user = await User.findOne({ where: { [Op.or]: whereConditions } });
    if (!user) return res.status(404).json({ message: "Compte introuvable." });

    const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
    user.otpCode = newOtp;
    user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const primaryId = cleanEmail || cleanPhone;
    await setCache(`otp:${primaryId}`, newOtp, 600);
    if (cleanEmail && cleanPhone) await setCache(`otp:${cleanPhone}`, newOtp, 600);

    if (user.email) {
      envoyerOTP(user.email, newOtp, user.nom).catch(err => console.error("⚠️ Renvoi OTP email non envoyé:", err.message));
    }

    res.json({ message: "Un nouveau code OTP a été envoyé à votre e-mail." });
  } catch (err) { next(err); }
});

// Demande de réinitialisation de mot de passe (Envoi d'e-mail avec lien)
// Stockage mémoire de secours pour les liens de réinitialisation de mot de passe (valables 30 min)
const resetTokensMemory = new Map();

router.post("/forgot-password", async (req, res, next) => {

  try {
    const { email } = req.body;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    if (!cleanEmail) {
      return res.status(400).json({ message: "Veuillez saisir votre adresse e-mail." });
    }

    const user = await User.findOne({ where: { email: cleanEmail } });
    if (!user) {
      // Pour des raisons de sécurité, on retourne un message générique sans exposer si l'email existe
      return res.json({ message: "Si cette adresse e-mail est associée à un compte, un lien de réinitialisation vous a été envoyé." });
    }

    if (user.statut === "suspendu") {
      await unlockExpiredTempLockIfNeeded(user).catch(() => {});
    }
    if (user.statut === "suspendu" && user.lockReason !== TEMP_LOCK_REASON) {
      const remMs = getLockRemainingMs(user);
      return res.status(403).json({
        message: buildBlockedMessage(user, remMs)
      });
    }

    // Génération d'un token aléatoire de 64 caractères
    const resetToken = crypto.randomBytes(32).toString("hex");

    // Stockage dans Redis + mémoire locale (TTL 30 minutes = 1800s)
    await setCache(`reset_token:${resetToken}`, user.id, 1800).catch(() => {});
    resetTokensMemory.set(resetToken, { userId: user.id, expiresAt: Date.now() + 30 * 60 * 1000 });

    const reqOrigin = req.headers.origin && !req.headers.origin.includes("localhost") && !req.headers.origin.includes("127.0.0.1")
      ? req.headers.origin.replace(/\/+$/, "")
      : null;
    const envUrl = process.env.FRONTEND_URL && !process.env.FRONTEND_URL.includes("localhost") && !process.env.FRONTEND_URL.includes("electro.vercel.app")
      ? process.env.FRONTEND_URL.replace(/\/+$/, "")
      : null;
    const baseUrl = reqOrigin || envUrl || "https://economestore.com";
    const resetUrl = `${baseUrl}/connexion?resetToken=${resetToken}`;

    const sent = await envoyerResetMotDePasse(user.email, resetUrl, user.nom);
    if (!sent) {
      return res.status(500).json({ message: "Impossible d'envoyer l'e-mail de réinitialisation pour le moment. Veuillez réessayer." });
    }

    res.json({ message: "Un e-mail contenant le lien de réinitialisation de votre mot de passe vous a été envoyé ! Cliquez sur le lien reçu dans votre boîte mail." });
  } catch (err) { next(err); }
});

// Validation et modification du mot de passe via token
router.post("/reset-password", async (req, res, next) => {
  try {
    const { token, nouveauMotDePasse } = req.body;
    const cleanToken = token ? String(token).trim() : null;
    const cleanPass = nouveauMotDePasse ? String(nouveauMotDePasse).trim() : null;

    if (!cleanToken || !cleanPass) {
      return res.status(400).json({ message: "Token invalide ou nouveau mot de passe manquant." });
    }

    if (cleanPass.length < 6) {
      return res.status(400).json({ message: "Le mot de passe doit contenir au moins 6 caractères." });
    }

    let userId = await getCache(`reset_token:${cleanToken}`).catch(() => null);
    if (!userId && resetTokensMemory.has(cleanToken)) {
      const memEntry = resetTokensMemory.get(cleanToken);
      if (memEntry && memEntry.expiresAt > Date.now()) {
        userId = memEntry.userId;
      } else {
        resetTokensMemory.delete(cleanToken);
      }
    }

    if (!userId) {
      return res.status(400).json({ message: "Le lien de réinitialisation est invalide ou a expiré (validité : 30 minutes)." });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: "Utilisateur introuvable." });
    }

    const wasTempLocked = user.statut === "suspendu" && user.lockReason === TEMP_LOCK_REASON;
    user.motDePasseHash = await bcrypt.hash(cleanPass, 10);
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockedAt = null;
    user.lockReason = null;
    if (wasTempLocked) {
      user.statut = "actif";
    }
    await user.save();

    // Suppression du token après utilisation unique
    await delCache(`reset_token:${cleanToken}`).catch(() => {});
    resetTokensMemory.delete(cleanToken);

    res.json({ success: true, message: "Votre mot de passe a été réinitialisé avec succès ! Vous pouvez maintenant vous connecter." });
  } catch (err) { next(err); }
});



// Connexion (par téléphone ou e-mail + mot de passe)
router.post("/login", async (req, res, next) => {
  try {
    const { identifiant, email, telephone, motDePasse } = req.body;
    const inputVal = (identifiant || email || telephone || "").trim();

    if (!inputVal || !motDePasse) {
      return res.status(400).json({ message: "Veuillez saisir votre numéro de téléphone ou email et votre mot de passe." });
    }

    const { Op, Sequelize } = require("sequelize");
    const isEmailInput = inputVal.includes("@");
    const cleanDigits = inputVal.replace(/[^0-9]/g, "");

    let whereQuery;
    if (isEmailInput) {
      whereQuery = { email: inputVal.toLowerCase() };
    } else {
      const phoneOr = [{ telephone: inputVal }];
      if (cleanDigits.length >= 6) {
        phoneOr.push({ telephone: { [Op.like]: `%${cleanDigits}` } });
        if (cleanDigits.length >= 7) {
          phoneOr.push({ telephone: { [Op.like]: `%${cleanDigits.slice(-7)}` } });
        }
        phoneOr.push(Sequelize.where(
          Sequelize.fn("REPLACE", Sequelize.fn("REPLACE", Sequelize.col("telephone"), " ", ""), "+", ""),
          cleanDigits
        ));
      }
      whereQuery = { [Op.or]: phoneOr };
    }

    const candidates = await User.findAll({ where: whereQuery, order: [["id", "ASC"]] });
    let user = null;
    if (candidates.length === 1) {
      user = candidates[0];
    } else if (candidates.length > 1) {
      const reqBoutiqueId = req.boutique?.id ? Number(req.boutique.id) : null;
      user = (reqBoutiqueId && candidates.find((c) => Number(c.boutiqueId) === reqBoutiqueId))
        || candidates.find((c) => c.role === "super_admin")
        || candidates[0];
    }

    if (!user) return res.status(401).json({ message: "Identifiants ou mot de passe incorrects." });

    // Si le compte était bloqué temporairement pour 5 min et que les 5 min sont écoulées → débloquer automatiquement
    if (user.statut === "suspendu") {
      await unlockExpiredTempLockIfNeeded(user);
    }

    // Si le compte est toujours suspendu / désactivé
    if (user.statut === "suspendu" || user.isActive === false) {
      const remainingMs = getLockRemainingMs(user);
      const isTemp = user.lockReason === TEMP_LOCK_REASON;
      return res.status(403).json({
        message: buildBlockedMessage(user, remainingMs),
        lockedByAttempts: isTemp,
        remainingSeconds: remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0,
        role: user.role
      });
    }

    const ok = await bcrypt.compare(motDePasse, user.motDePasseHash);
    if (!ok) {
      // Compteur d'échecs de mot de passe (max 5 tentatives pour admin, employé, client, livreur)
      if (user.role !== "super_admin") {
        const attempts = Number(user.failedLoginAttempts || 0) + 1;
        user.failedLoginAttempts = attempts;

        // 4ème tentative : envoyer immédiatement un e-mail d'alerte sécurité avec détails de l'appareil
        if (attempts === 4 && user.email && String(user.email).includes("@") && !String(user.email).endsWith(".local")) {
          const reqOrigin = req.headers.origin && !req.headers.origin.includes("localhost")
            ? req.headers.origin.replace(/\/+$/, "")
            : (req.boutique?.customDomain ? `https://${req.boutique.customDomain}` : "");
          const rawIp = (req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim() || "Inconnue";
          const appareil = parseDeviceLabel(req.headers["user-agent"] || "");
          envoyerAlerteTentativeConnexion(user.email, user.nom, {
            boutiqueNom: req.boutique?.nom || "ECONOME STORE",
            boutiqueUrl: reqOrigin,
            ip: rawIp,
            appareil,
            dateHeure: new Date().toLocaleString("fr-FR"),
            attempts: 4
          }).catch((err) => console.error("⚠️ Erreur email alerte 4e tentative:", err.message));
        }

        if (attempts >= 5) {
          user.statut = "suspendu";
          user.lockedAt = new Date();
          user.lockReason = TEMP_LOCK_REASON;
          await user.save();

          try {
            const { broadcast } = require("../utils/broadcaster");
            broadcast("user_locked", {
              userId: user.id,
              nom: user.nom,
              role: user.role,
              boutiqueId: user.boutiqueId
            });
          } catch (e) {}

          const remainingMs = getLockRemainingMs(user);
          return res.status(403).json({
            message: buildBlockedMessage(user, remainingMs),
            lockedByAttempts: true,
            remainingSeconds: Math.ceil(remainingMs / 1000),
            attemptsRemaining: 0,
            role: user.role
          });
        }

        await user.save();
        const remaining = 5 - attempts;
        const alertNote = attempts === 4 && user.email
          ? " Un e-mail d'alerte de sécurité vient de vous être envoyé."
          : "";
        return res.status(401).json({
          message: `Mot de passe incorrect.${alertNote} Attention : il vous reste ${remaining} tentative(s) sur 5 avant la désactivation temporaire de votre compte (5 min).`,
          attemptsRemaining: remaining
        });
      }

      return res.status(401).json({ message: "Identifiants ou mot de passe incorrects." });
    }

    // Connexion réussie : réinitialiser le compteur d'échecs s'il y en avait
    if (user.failedLoginAttempts > 0 || user.lockReason || user.lockedAt) {
      user.failedLoginAttempts = 0;
      user.lockedAt = null;
      user.lockReason = null;
      await user.save();
    }

    const token = signToken({ id: user.id, role: user.role });
    res.json({ token, user: publicUser(user) });
  } catch (err) { next(err); }
});

// Connexion / Inscription directe via Google Identity Services (ID Token)
router.post("/google", async (req, res, next) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({ message: "Jeton Google manquant." });
    }

    const expectedClientId = (
      process.env.GOOGLE_CLIENT_ID ||
      "496829118154-ifg5amooc56vptf4oorlfs3u77t51rem.apps.googleusercontent.com"
    ).trim();

    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    const payload = await verifyRes.json().catch(() => ({}));

    if (!verifyRes.ok || !payload.email) {
      return res.status(401).json({ message: "Jeton Google invalide ou expiré. Veuillez réessayer." });
    }

    if (payload.aud !== expectedClientId) {
      return res.status(401).json({ message: "Client ID Google non autorisé." });
    }

    if (payload.email_verified !== "true" && payload.email_verified !== true) {
      return res.status(401).json({ message: "Votre adresse e-mail Google n'est pas vérifiée." });
    }

    const cleanEmail = String(payload.email).trim().toLowerCase();
    const googleName = String(payload.name || payload.given_name || cleanEmail.split("@")[0]).trim();

    const targetBoutiqueId = req.boutique?.id ? Number(req.boutique.id) : null;
    const { Op } = require("sequelize");
    const emailCandidates = await User.findAll({ where: { email: cleanEmail }, order: [["id", "ASC"]] });
    let user = (targetBoutiqueId && emailCandidates.find((u) => Number(u.boutiqueId) === targetBoutiqueId))
      || emailCandidates.find((u) => ["super_admin", "admin", "employe"].includes(u.role) && (!u.boutiqueId || !targetBoutiqueId || Number(u.boutiqueId) === targetBoutiqueId))
      || (!targetBoutiqueId ? emailCandidates[0] : null);

    if (!user) {
      const randomPassHash = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
      user = await User.create({
        nom: googleName,
        email: cleanEmail,
        telephone: "",
        motDePasseHash: randomPassHash,
        role: "client",
        boutiqueId: req.boutique?.id || null,
        isEmailVerified: true,
        isActive: true
      });
    } else {
      if (user.statut === "suspendu" || user.isActive === false) {
        return res.status(403).json({ message: "Votre compte a été désactivé. Veuillez contacter le Super Administrateur pour le réactiver." });
      }
      if (!user.isEmailVerified) {
        user.isEmailVerified = true;
      }
      if (user.failedLoginAttempts > 0 || user.lockReason || user.lockedAt) {
        user.failedLoginAttempts = 0;
        user.lockedAt = null;
        user.lockReason = null;
      }
      await user.save();
    }

    const token = signToken({ id: user.id, role: user.role });
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error("❌ [GOOGLE AUTH ERROR]:", err.message);
    next(err);
  }
});

router.get("/me", authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Mettre à jour son profil (nom, email, téléphone, adresse, mot de passe)
router.put("/me", authenticate, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    const { nom, email, telephone, adresse, nouveauMotDePasse, ancienMotDePasse } = req.body;

    if (nom) user.nom = nom;
    if (email !== undefined) {
      const cleanEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;
      if (cleanEmail && cleanEmail !== user.email) {
        const existing = await User.findOne({ where: { email: cleanEmail } });
        if (existing && existing.id !== user.id) {
          return res.status(409).json({ message: "Cette adresse e-mail est déjà utilisée par un autre compte." });
        }
        user.email = cleanEmail;
      } else if (!cleanEmail) {
        user.email = null;
      }
    }
    if (telephone !== undefined && String(telephone).trim()) {
      const phoneCheck = validateBackendPhoneLength(telephone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ message: phoneCheck.message });
      }
      user.telephone = phoneCheck.formatted;
    } else if (telephone !== undefined) {
      user.telephone = "";
    }
    if (adresse !== undefined) user.adresse = adresse;

    if (nouveauMotDePasse && nouveauMotDePasse.trim()) {
      if (user.mustChangePassword) {
        // First login password change doesn't strictly require old password if provided or skipped
      } else if (ancienMotDePasse) {
        const ok = await bcrypt.compare(ancienMotDePasse, user.motDePasseHash);
        if (!ok) return res.status(400).json({ message: "L'ancien mot de passe est incorrect." });
      }
      user.motDePasseHash = await bcrypt.hash(nouveauMotDePasse.trim(), 10);
      user.mustChangePassword = false;
    }

    await user.save();
    res.json({ message: "Profil mis à jour avec succès", user: publicUser(user) });
  } catch (err) { next(err); }
});

module.exports = router;
