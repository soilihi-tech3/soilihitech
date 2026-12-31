const express = require("express");
const { Op } = require("sequelize");
const { sequelize, Product, Category, Order, OrderItem, Review, User, Notification, Famille, RechargePlan, Marque, Testimonial, PhoneBrand, PhoneModel } = require("../models");
const { authenticate, optionalAuthenticate, requireRole, loadBoutique } = require("../middleware/auth");
const { cacheMiddleware, clearCachePattern } = require("../config/cache");
const { sendOrderConfirmationEmail, sendOrderStatusEmail } = require("../services/email.service");
const { sendReloadlyLowBalanceAlert } = require("../services/emailService");
const { broadcast, addClient, removeClient } = require("../utils/broadcaster");
const { getReloadlyBalance } = require("../services/reloadlyService");

const {
  createWavePayment,
  createOrangePayment,
  createIntlPayment,
  verifyTransaction: verifyUnitechTransaction
} = require("../services/unitechPayService");

function getUnitechApiKey(boutique) {
  const boutiqueKey = (boutique?.unitechApiKey || "").trim();
  if (boutiqueKey) return boutiqueKey;
  // Repli sur la variable globale .env uniquement pour la boutique principale (#1)
  if (!boutique || Number(boutique.id) === 1) {
    return (process.env.UNITECH_API_KEY || "").trim();
  }
  return "";
}

const router = express.Router({ mergeParams: true });

function getStripeSecretKey(boutique) {
  const bKey = boutique?.stripeSecretKey;
  if (bKey && (bKey.startsWith("sk_") || bKey.startsWith("rk_"))) {
    return bKey;
  }
  return process.env.STRIPE_SECRET_KEY;
}

// GET /api/store/:slug/realtime/events - SSE Stream for real-time app updates
router.get("/:slug/realtime/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const keepAlive = setInterval(() => {
    res.write(":\n\n");
  }, 15000);

  addClient(res);

  req.on("close", () => {
    clearInterval(keepAlive);
    removeClient(res);
  });
});

// GET /api/store/:slug/manifest.json -> Dynamic PWA Manifest with custom store name and logo
router.get("/:slug/manifest.json", loadBoutique, (req, res) => {
  const b = req.boutique;
  const name = b.nom || "Boutique";
  const themeColor = b.couleurPrincipale || "#163424";

  let logo = b.logoUrl || "";
  if (logo && logo.startsWith("/")) {
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
    logo = `${proto}://${host}${logo}`;
  }

  if (!logo) {
    const initial = (name[0] || "B").toUpperCase();
    const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" rx="120" fill="${themeColor}"/><text x="50%" y="54%" font-size="240" font-family="system-ui, -apple-system, sans-serif" font-weight="900" fill="#ffffff" text-anchor="middle" dominant-baseline="middle">${initial}</text></svg>`;
    logo = `data:image/svg+xml;utf8,${encodeURIComponent(svgIcon)}`;
  }

  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  res.json({
    short_name: name,
    name: `${name} - Boutique & Vente Directe`,
    icons: [
      { src: logo, sizes: "192x192", type: logo.startsWith("data:image/svg") ? "image/svg+xml" : "image/png", purpose: "any maskable" },
      { src: logo, sizes: "512x512", type: logo.startsWith("data:image/svg") ? "image/svg+xml" : "image/png", purpose: "any maskable" }
    ],
    start_url: "/",
    background_color: themeColor,
    theme_color: themeColor,
    display: "standalone",
    orientation: "portrait-primary",
    description: `Application e-commerce et caisse POS pour ${name}.`
  });
});

// GET /api/store/:slug and /api/store/:slug/boutique -> infos publiques de la boutique (cached 15s)
router.get(["/:slug", "/:slug/boutique"], loadBoutique, cacheMiddleware(15), (req, res) => {
  const b = req.boutique;
  let devisesDisponibles = b.devisesDisponibles;
  if (typeof devisesDisponibles === "string") {
    try { devisesDisponibles = JSON.parse(devisesDisponibles); } catch (e) { devisesDisponibles = null; }
  }
  if (!Array.isArray(devisesDisponibles) || devisesDisponibles.length === 0) {
    const primary = b.devise ? String(b.devise).trim().toUpperCase() : "KMF";
    devisesDisponibles = primary === "KMF" ? ["KMF", "FCFA"] : [primary];
  }
  res.json({
    id: b.id, nom: b.nom, slug: b.slug, logoUrl: b.logoUrl,
    devise: b.devise || devisesDisponibles[0] || "KMF",
    devisesDisponibles,
    couleurPrincipale: b.couleurPrincipale, fraisLivraison: b.fraisLivraison,
    zonesLivraison: b.zonesLivraison, bannerSlides: b.bannerSlides || [],
    sideBanners: b.sideBanners || [],
    telephone: b.telephone,
    telephone2: b.telephone2,
    adresse: b.adresse,
    adresse2: b.adresse2,
    adresseRetrait: b.adresseRetrait || "",
    adressesRetraitParDevise: b.adressesRetraitParDevise || null,
    promoBanner: b.promoBanner || null,
    emailContact: b.emailContact,
    aProposText: b.aProposText,
    aProposImageUrl: b.aProposImageUrl,
    aProposBannerUrl: b.aProposBannerUrl,
    horairesOuverture: b.horairesOuverture || "Tous les jours de 08h30 à 23h00",
    facebookUrl: b.facebookUrl || "",
    instagramUrl: b.instagramUrl || "",
    tiktokUrl: b.tiktokUrl || "",
    whatsappNumber: b.whatsappNumber || "",
    modulesActifs: b.modulesActifs || { vente: true, ventesHistorique: true, achats: true, fournisseurs: true, unites: true, homeBanners: true, sideBanners: true, commandes: true },
    modesPaiement: b.modesPaiement || { especes: true, mvola: true, holam: true, carte: false, wave: true, orange: true }
  });
});

// GET /api/store/:slug/familles (cached 10 min)
router.get("/:slug/familles", loadBoutique, cacheMiddleware(600), async (req, res, next) => {
  try {
    const where = { boutiqueId: req.boutique.id };
    if (req.query.categoryId) where.categoryId = req.query.categoryId;
    const list = await Famille.findAll({ where });
    if (list.length === 0 && !req.query.categoryId) {
      const defaults = [
        { nom: "Chargeurs & Blocs Rapides", boutiqueId: req.boutique.id },
        { nom: "Câbles & Connectique", boutiqueId: req.boutique.id },
        { nom: "Coques & Protections Écran", boutiqueId: req.boutique.id },
        { nom: "Écouteurs, Casques & Audio", boutiqueId: req.boutique.id },
        { nom: "Powerbanks & Batteries", boutiqueId: req.boutique.id }
      ];
      await Famille.bulkCreate(defaults);
      return res.json(await Famille.findAll({ where: { boutiqueId: req.boutique.id } }));
    }
    res.json(list);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/categories (cached 10 min)
router.get("/:slug/categories", loadBoutique, cacheMiddleware(600), async (req, res, next) => {
  try {
    const categories = await Category.findAll({ 
      where: { boutiqueId: req.boutique.id },
      include: [{ model: Famille, as: "sousCategories" }]
    });
    res.json(categories);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/marques (cached 5 min)
router.get("/:slug/marques", loadBoutique, cacheMiddleware(300), async (req, res, next) => {
  try {
    const marques = await Marque.findAll({ 
      where: { boutiqueId: req.boutique.id },
      order: [["nom", "ASC"]]
    });
    res.json(marques);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/phones (cached 5 min)
router.get("/:slug/phones", loadBoutique, cacheMiddleware(300), async (req, res, next) => {
  try {
    const brands = await PhoneBrand.findAll({
      where: { boutiqueId: req.boutique.id },
      include: [
        {
          model: PhoneModel,
          as: "modeles",
          order: [["ordre", "ASC"], ["nom", "ASC"]]
        }
      ],
      order: [["ordre", "ASC"], ["nom", "ASC"]]
    });
    res.json(brands);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/testimonials (cached 2 min)
router.get("/:slug/testimonials", loadBoutique, cacheMiddleware(120), async (req, res, next) => {
  try {
    const where = { boutiqueId: req.boutique.id, actif: true };
    if (req.query.genre && req.query.genre !== "tous") {
      where.genre = { [Op.in]: [req.query.genre, "tous"] };
    }
    const testimonials = await Testimonial.findAll({
      where,
      order: [["ordre", "ASC"], ["createdAt", "DESC"]]
    });
    res.json(testimonials);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/products?categoryId=&famille=&search=&promo=true&genre=&etat=&marqueId= (cached 2 min)
router.get("/:slug/products", loadBoutique, cacheMiddleware(120), async (req, res, next) => {
  try {
    const where = {
      boutiqueId: req.boutique.id,
      masquerSurSite: { [Op.ne]: true }
    };
    if (req.query.categoryId) where.categoryId = req.query.categoryId;
    if (req.query.genre) where.genre = req.query.genre; // 'femme' | 'homme' | 'mixte'
    if (req.query.etat) where.etat = req.query.etat; // 'neuf' | 'occasion'
    if (req.query.marqueId) where.marqueId = req.query.marqueId;

    const stripAccents = (str) => (str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

    if (req.query.famille) {
      const famRaw = req.query.famille.trim();
      const famClean = stripAccents(famRaw);
      const searchConditions = [
        { famille: { [Op.like]: `%${famRaw}%` } },
        { famille: { [Op.like]: `%${famClean}%` } },
        { nom: { [Op.like]: `%${famRaw}%` } },
        { nom: { [Op.like]: `%${famClean}%` } }
      ];
      if (where[Op.or]) {
        where[Op.and] = [{ [Op.or]: searchConditions }];
      } else {
        where[Op.or] = searchConditions;
      }
    }

    if (req.query.search) {
      const qRaw = req.query.search.trim();
      const qClean = stripAccents(qRaw);
      const searchConditions = [
        { nom: { [Op.like]: `%${qRaw}%` } },
        { nom: { [Op.like]: `%${qClean}%` } },
        { famille: { [Op.like]: `%${qRaw}%` } },
        { famille: { [Op.like]: `%${qClean}%` } },
        { '$Category.nom$': { [Op.like]: `%${qRaw}%` } },
        { '$Category.nom$': { [Op.like]: `%${qClean}%` } },
        { '$Category.famille$': { [Op.like]: `%${qRaw}%` } },
        { '$Category.famille$': { [Op.like]: `%${qClean}%` } },
        { '$marque.nom$': { [Op.like]: `%${qRaw}%` } },
        { '$marque.nom$': { [Op.like]: `%${qClean}%` } }
      ];
      if (where[Op.or]) {
        where[Op.and] = [{ [Op.or]: searchConditions }];
      } else {
        where[Op.or] = searchConditions;
      }
    }

    if (req.query.promo === "true") where.prixPromo = { [Op.ne]: null };

    const page = req.query.page ? Math.max(1, parseInt(req.query.page) || 1) : null;
    const limit = req.query.limit ? Math.min(100, Math.max(1, parseInt(req.query.limit) || 20)) : null;

    const findOptions = {
      where,
      include: [
        { model: Category }, 
        { model: Marque, as: "marque", attributes: ["id", "nom", "logoUrl"], required: false },
        { model: Review, as: "avis", where: { statut: "publie" }, required: false }
      ],
      order: [["createdAt", "DESC"]]
    };

    if (page && limit) {
      findOptions.limit = limit;
      findOptions.offset = (page - 1) * limit;
      const { count, rows } = await Product.findAndCountAll(findOptions);
      return res.json({
        items: rows,
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
        hasMore: (page * limit) < count
      });
    }

    const products = await Product.findAll(findOptions);
    res.json(products);
  } catch (err) { next(err); }
});

// GET /api/store/:slug/products/:id
router.get("/:slug/products/:id", loadBoutique, cacheMiddleware(120), async (req, res, next) => {
  try {
    const product = await Product.findOne({
      where: {
        id: req.params.id,
        boutiqueId: req.boutique.id,
        masquerSurSite: { [Op.ne]: true }
      },
      include: [
        { model: Category },
        { model: Marque, as: "marque", attributes: ["id", "nom", "logoUrl", "description"], required: false },
        { model: Review, as: "avis", where: { statut: "publie" }, required: false, include: [{ model: User, as: "auteur", attributes: ["nom"] }] },
      ],
    });
    if (!product) return res.status(404).json({ message: "Produit introuvable." });
    res.json(product);
  } catch (err) { next(err); }
});

// POST /api/store/:slug/products/:id/reviews  (client connecté — commande récupérée/livrée requise)
router.post("/:slug/products/:id/reviews", loadBoutique, authenticate, requireRole("client"), async (req, res, next) => {
  try {
    const { note, commentaire, orderId } = req.body;
    if (!note || note < 1 || note > 5) return res.status(400).json({ message: "La note doit être comprise entre 1 et 5." });

    const product = await Product.findOne({ where: { id: req.params.id, boutiqueId: req.boutique.id } });
    if (!product) return res.status(404).json({ message: "Produit introuvable." });

    // Vérifier que le client a une commande contenant ce produit avec le statut 'recuperee' ou 'livree'
    const orderWhere = {
      clientId: req.user.id,
      boutiqueId: req.boutique.id,
      statut: { [Op.in]: ["recuperee", "livree"] }
    };
    if (orderId) {
      orderWhere.id = orderId;
    }

    const eligibleOrder = await Order.findOne({
      where: orderWhere,
      include: [{
        model: OrderItem,
        as: "items",
        where: { productId: product.id },
        required: true
      }]
    });

    if (!eligibleOrder) {
      return res.status(403).json({
        message: "Vous ne pouvez laisser un avis que pour les produits d'une commande récupérée ou livrée."
      });
    }

    // Vérifier si un avis existe déjà pour cet utilisateur et ce produit
    const existingReview = await Review.findOne({
      where: { productId: product.id, userId: req.user.id }
    });

    let review;
    if (existingReview) {
      await existingReview.update({ note, commentaire, statut: "publie" });
      review = existingReview;
    } else {
      review = await Review.create({ productId: product.id, userId: req.user.id, note, commentaire });
    }

    broadcast("product_updated", { productId: product.id });
    res.status(201).json(review);
  } catch (err) { next(err); }
});

// Helper partagé pour valider, tarifer et préparer les lignes d'une commande (création ou modification)
async function prepareValidatedOrder({ items, modeLivraison, adresseLivraison, telephoneClient, moyenPaiement, devise, boutique, user, transaction }) {
  const cleanOrderPhone = telephoneClient ? String(telephoneClient).trim() : (user.telephone ? String(user.telephone).trim() : "");
  if (!cleanOrderPhone || cleanOrderPhone.replace(/[^0-9]/g, "").length < 6) {
    return { errorStatus: 400, errorMessage: "Veuillez renseigner un numéro de téléphone valide pour la livraison / le suivi." };
  }
  if (!user.telephone || !String(user.telephone).trim()) {
    await User.update({ telephone: cleanOrderPhone }, { where: { id: user.id }, transaction }).catch(() => {});
  }
  if (!items || !items.length) {
    return { errorStatus: 400, errorMessage: "Le panier est vide." };
  }
  if (modeLivraison === "domicile" && !adresseLivraison) {
    return { errorStatus: 400, errorMessage: "Une adresse de livraison est requise." };
  }

  let sousTotal = 0;
  const lignesAvecPrix = [];
  for (const item of items) {
    const product = await Product.findOne({ where: { id: item.productId, boutiqueId: boutique.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!product) return { errorStatus: 404, errorMessage: `Produit ${item.productId} introuvable.` };
    if (product.masquerSurSite) return { errorStatus: 400, errorMessage: `Le produit "${product.nom}" n'est pas disponible pour la commande en ligne.` };
    if (product.stock < item.quantite) return { errorStatus: 409, errorMessage: `Stock insuffisant pour ${product.nom}.` };

    const normDev = String(devise || boutique?.devise || "KMF").trim().toUpperCase();
    const activeDev = normDev === "XOF" ? "FCFA" : normDev;
    const parseMap = (v) => {
      if (!v) return {};
      if (typeof v === "object") return v;
      try { return JSON.parse(v) || {}; } catch (e) { return {}; }
    };
    const pMap = parseMap(product.prixParDevise);
    const pPromoMap = parseMap(product.prixPromoParDevise);
    const gMap = parseMap(product.prixGrosParDevise);
    const gPromoMap = parseMap(product.prixPromoGrosParDevise);

    let prixUnitaire;
    if (activeDev === "FCFA") {
      prixUnitaire = (product.enPromo && product.prixPromoSenegal && Number(product.prixPromoSenegal) > 0)
        ? Number(product.prixPromoSenegal)
        : (product.enPromo && Number(pPromoMap.FCFA) > 0
          ? Number(pPromoMap.FCFA)
          : (product.prixSenegal && Number(product.prixSenegal) > 0
            ? Number(product.prixSenegal)
            : (Number(pMap.FCFA) > 0 ? Number(pMap.FCFA) : Number((product.enPromo && product.prixPromo) ? product.prixPromo : product.prix))));
    } else if (activeDev === "KMF") {
      prixUnitaire = Number((product.enPromo && product.prixPromo) ? product.prixPromo : product.prix);
    } else {
      prixUnitaire = (product.enPromo && Number(pPromoMap[activeDev]) > 0)
        ? Number(pPromoMap[activeDev])
        : (Number(pMap[activeDev]) > 0 ? Number(pMap[activeDev]) : Number((product.enPromo && product.prixPromo) ? product.prixPromo : product.prix));
    }

    const productCouleurs = typeof product.couleurs === "string" ? JSON.parse(product.couleurs || "[]") : (product.couleurs || []);
    const productModeles = typeof product.modelesCompatibles === "string" ? JSON.parse(product.modelesCompatibles || "[]") : (product.modelesCompatibles || []);

    if (item.couleur && Array.isArray(productCouleurs)) {
      const cMatch = productCouleurs.find(c => c.nom === item.couleur);
      if (cMatch) {
        if (activeDev === "FCFA" && cMatch.prixFCFA && Number(cMatch.prixFCFA) > 0) {
          prixUnitaire = Number(cMatch.prixFCFA);
        } else if (cMatch.prixKMF && Number(cMatch.prixKMF) > 0) {
          prixUnitaire = Number(cMatch.prixKMF);
        }
      }
    }

    if (item.modele && Array.isArray(productModeles)) {
      const mMatch = productModeles.find(m => m.nom === item.modele || m.nomComplet === item.modele || `${m.brandNom} ${m.nom}` === item.modele);
      if (mMatch) {
        if (activeDev === "FCFA" && mMatch.prixFCFA && Number(mMatch.prixFCFA) > 0) {
          prixUnitaire = Number(mMatch.prixFCFA);
        } else if (mMatch.prixKMF && Number(mMatch.prixKMF) > 0) {
          prixUnitaire = Number(mMatch.prixKMF);
        }
      }
    }

    const minGros = Number(product.quantiteMinGros || 0);
    if (minGros > 0 && Number(item.quantite || 0) >= minGros) {
      let grosNormal = 0;
      let grosPromo = 0;
      if (activeDev === "FCFA") {
        grosNormal = Number(product.prixGrosSenegal) > 0 ? Number(product.prixGrosSenegal) : (Number(gMap.FCFA) > 0 ? Number(gMap.FCFA) : 0);
        grosPromo = Number(product.prixPromoGrosSenegal) > 0 ? Number(product.prixPromoGrosSenegal) : (Number(gPromoMap.FCFA) > 0 ? Number(gPromoMap.FCFA) : 0);
      } else if (activeDev === "KMF") {
        grosNormal = Number(product.prixGros) > 0 ? Number(product.prixGros) : (Number(gMap.KMF) > 0 ? Number(gMap.KMF) : 0);
        grosPromo = Number(product.prixPromoGros) > 0 ? Number(product.prixPromoGros) : (Number(gPromoMap.KMF) > 0 ? Number(gPromoMap.KMF) : 0);
      } else {
        grosNormal = Number(gMap[activeDev]) > 0 ? Number(gMap[activeDev]) : (Number(product.prixGros) > 0 ? Number(product.prixGros) : 0);
        grosPromo = Number(gPromoMap[activeDev]) > 0 ? Number(gPromoMap[activeDev]) : (Number(product.prixPromoGros) > 0 ? Number(product.prixPromoGros) : 0);
      }
      if (product.enPromo && grosPromo > 0) {
        prixUnitaire = grosPromo;
      } else if (grosNormal > 0) {
        prixUnitaire = grosNormal;
      }
    }

    sousTotal += prixUnitaire * item.quantite;
    lignesAvecPrix.push({
      product,
      quantite: item.quantite,
      prixUnitaire,
      marqueTelephone: item.marqueTelephone || item.marque || null,
      modele: item.modele || null,
      couleur: item.couleur || null,
      imageUrl: item.imageUrl || null
    });
  }

  const fraisLivraison = modeLivraison === "domicile" ? Number(boutique.fraisLivraison) : 0;
  const statutInit = (moyenPaiement === "carte" || moyenPaiement === "wave" || moyenPaiement === "orange" || moyenPaiement === "paytech" || moyenPaiement === "unitechpay")
    ? "en_attente_paiement"
    : "en_attente";

  const isOnlineMobile = (moyenPaiement === "wave" || moyenPaiement === "orange" || moyenPaiement === "unitechpay");
  const unitechFeeRate = Number(boutique.fraisUnitechPourcentage || 2.0) / 100;
  const fraisPaiement = isOnlineMobile ? Math.round((sousTotal + fraisLivraison) * unitechFeeRate) : 0;
  const totalOrder = sousTotal + fraisLivraison + fraisPaiement;

  const boutiqueModes = boutique.modesPaiement || {};
  if (moyenPaiement === "wave" && boutiqueModes.wave === false) {
    return { errorStatus: 400, errorMessage: "Le paiement par Wave est temporairement désactivé pour cette boutique." };
  }
  if (moyenPaiement === "orange" && boutiqueModes.orange === false) {
    return { errorStatus: 400, errorMessage: "Le paiement par Orange Money est temporairement désactivé pour cette boutique." };
  }
  if (moyenPaiement === "carte" && boutiqueModes.carte === false) {
    return { errorStatus: 400, errorMessage: "Le paiement par Carte bancaire est temporairement désactivé pour cette boutique." };
  }
  if (moyenPaiement === "especes" && boutiqueModes.especes === false) {
    return { errorStatus: 400, errorMessage: "Le paiement en espèces est temporairement désactivé pour cette boutique." };
  }
  if (moyenPaiement === "mvola" && boutiqueModes.mvola === false) {
    return { errorStatus: 400, errorMessage: "Le paiement par MVola est temporairement désactivé pour cette boutique." };
  }
  if ((moyenPaiement === "wero" || moyenPaiement === "holam") && boutiqueModes.holam === false) {
    return { errorStatus: 400, errorMessage: "Le paiement par Wero est temporairement désactivé pour cette boutique." };
  }

  if (moyenPaiement === "carte") {
    const stripeSecretKey = getStripeSecretKey(boutique);
    if (!stripeSecretKey || (!stripeSecretKey.startsWith("sk_") && !stripeSecretKey.startsWith("rk_"))) {
      return { errorStatus: 400, errorMessage: "Ce mode de paiement n'est pas encore configuré par la boutique. Veuillez en choisir un autre." };
    }
  }

  const notes = cleanOrderPhone && user.telephone && cleanOrderPhone !== String(user.telephone).trim()
    ? `Téléphone de réception : ${cleanOrderPhone}`
    : null;

  return { sousTotal, lignesAvecPrix, fraisLivraison, fraisPaiement, totalOrder, statutInit, notes };
}

// POST /api/store/:slug/orders  (client connecté) — création de commande
router.post("/:slug/orders", loadBoutique, authenticate, requireRole("client"), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const { items, modeLivraison, adresseLivraison, telephoneClient, moyenPaiement, devise, captureUrl } = req.body;
    const prepared = await prepareValidatedOrder({
      items, modeLivraison, adresseLivraison, telephoneClient, moyenPaiement, devise,
      boutique: req.boutique, user: req.user, transaction: t
    });
    if (prepared.errorStatus) {
      await t.rollback();
      return res.status(prepared.errorStatus).json({ message: prepared.errorMessage });
    }
    const { sousTotal, lignesAvecPrix, fraisLivraison, fraisPaiement, totalOrder, statutInit, notes } = prepared;

    const order = await Order.create({
      boutiqueId: req.boutique.id, clientId: req.user.id, statut: statutInit,
      modeLivraison, adresseLivraison, moyenPaiement, sousTotal, fraisLivraison,
      fraisPaiement,
      total: totalOrder,
      statutPaiement: "non_paye",
      montantPaye: 0,
      montantRestant: totalOrder,
      devise: devise || "KMF",
      captureUrl: captureUrl || null,
      notes,
    }, { transaction: t });

    for (const ligne of lignesAvecPrix) {
      await OrderItem.create({
        orderId: order.id,
        productId: ligne.product.id,
        quantite: ligne.quantite,
        prixUnitaire: ligne.prixUnitaire,
        marqueTelephone: ligne.marqueTelephone,
        modele: ligne.modele,
        couleur: ligne.couleur,
        imageUrl: ligne.imageUrl
      }, { transaction: t });
      await ligne.product.update({ stock: ligne.product.stock - ligne.quantite, ventesCount: ligne.product.ventesCount + ligne.quantite }, { transaction: t });
    }

    await t.commit();
    const complete = await Order.findByPk(order.id, {
      include: [
        { model: User, as: "client", attributes: ["id", "nom", "email", "telephone"] },
        { model: OrderItem, as: "items", include: [{ model: Product, as: "product" }] }
      ]
    });
    
    // Notifications automatiques (seulement si la commande n'est pas en attente de paiement en ligne)
    if (statutInit !== "en_attente_paiement") {
      const cmdNum = "COM-B" + String(order.id).padStart(3, "0");
      const orderDevise = order.devise || devise || "KMF";
      const totalFormate = `${Math.round(Number(totalOrder || 0)).toLocaleString("fr-FR")} ${orderDevise}`;
      Notification.create({
        userId: req.user.id, boutiqueId: req.boutique.id, orderId: order.id,
        title: "Commande enregistrée",
        message: `Votre commande #${cmdNum} (${totalFormate}) a été enregistrée avec succès.`,
        type: "order"
      }).catch(() => {});

      Notification.create({
        userId: null, boutiqueId: req.boutique.id, orderId: order.id,
        title: "Nouvelle commande reçue !",
        message: `Nouvelle commande #${cmdNum} reçue de ${req.user.nom} (${totalFormate}).`,
        type: "order"
      }).catch(() => {});
    }

    const { envoyerNotificationAdminNouvelleCommande, envoyerConfirmationCommande } = require("../services/emailService");
    const originUrl = req.headers.origin || process.env.FRONTEND_URL || "https://economestore.com";

    if (statutInit !== "en_attente_paiement") {
      // 1. Notification e-mail transactionnelle au client
      if (req.user.email && String(req.user.email).includes("@") && !String(req.user.email).endsWith(".local")) {
        envoyerConfirmationCommande(req.user.email, complete, req.boutique.nom)
          .catch((err) => console.error("⚠️ Email confirmation client non envoyé:", err.message));
      }

      // 2. Notification e-mail transactionnelle à TOUS les administrateurs de la boutique
      (async () => {
        try {
          const adminRecipients = new Set();
          const adminUsers = await User.findAll({
            where: { boutiqueId: req.boutique.id, role: "admin" },
            attributes: ["email"]
          });
          for (const au of adminUsers) {
            if (au.email && String(au.email).includes("@") && !String(au.email).endsWith(".local")) {
              adminRecipients.add(String(au.email).trim().toLowerCase());
            }
          }
          if (req.boutique.emailContact && String(req.boutique.emailContact).includes("@")) {
            adminRecipients.add(String(req.boutique.emailContact).trim().toLowerCase());
          }
          if (adminRecipients.size === 0 && process.env.BREVO_SENDER_EMAIL) {
            adminRecipients.add(String(process.env.BREVO_SENDER_EMAIL).trim().toLowerCase());
          }

          for (const destEmail of adminRecipients) {
            await envoyerNotificationAdminNouvelleCommande(destEmail, complete, req.boutique.nom, originUrl)
              .catch((err) => console.error(`⚠️ Email notification admin (${destEmail}) non envoyé:`, err.message));
          }
        } catch (err) {
          console.error("⚠️ Erreur résolution emails admin:", err.message);
        }
      })();
    }

    clearCachePattern("/api/store").catch(() => {});
    broadcast("order_created", { orderId: order.id, clientId: req.user.id, boutiqueId: req.boutique.id });
    broadcast("product_updated", { boutiqueId: req.boutique.id });

    res.status(201).json(complete);
  } catch (err) {
    if (t && !t.finished) {
      await t.rollback();
    }
    next(err);
  }
});

// PUT /api/store/:slug/orders/:id — modifier une commande en attente en conservant/ajustant ses articles et options
router.put("/:slug/orders/:id", loadBoutique, authenticate, requireRole("client"), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, boutiqueId: req.boutique.id, clientId: req.user.id },
      transaction: t,
      lock: t.LOCK.UPDATE
    });
    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: "Commande introuvable." });
    }
    if (!["en_attente", "en_attente_paiement"].includes(order.statut) || order.statutPaiement === "paye") {
      await t.rollback();
      return res.status(400).json({ message: "Cette commande ne peut plus être modifiée." });
    }

    // Restituer d'abord le stock des anciens articles avant de revalider le nouveau panier
    const oldItems = await OrderItem.findAll({ where: { orderId: order.id }, transaction: t });
    for (const oldIt of oldItems) {
      const prod = await Product.findOne({ where: { id: oldIt.productId, boutiqueId: req.boutique.id }, transaction: t, lock: t.LOCK.UPDATE });
      if (prod) {
        await prod.update({
          stock: Number(prod.stock || 0) + Number(oldIt.quantite || 0),
          ventesCount: Math.max(0, Number(prod.ventesCount || 0) - Number(oldIt.quantite || 0))
        }, { transaction: t });
      }
    }
    await OrderItem.destroy({ where: { orderId: order.id }, transaction: t });

    const { items, modeLivraison, adresseLivraison, telephoneClient, moyenPaiement, devise, captureUrl } = req.body;
    const prepared = await prepareValidatedOrder({
      items, modeLivraison, adresseLivraison, telephoneClient, moyenPaiement, devise,
      boutique: req.boutique, user: req.user, transaction: t
    });
    if (prepared.errorStatus) {
      await t.rollback();
      return res.status(prepared.errorStatus).json({ message: prepared.errorMessage });
    }
    const { sousTotal, lignesAvecPrix, fraisLivraison, fraisPaiement, totalOrder, statutInit, notes } = prepared;

    await order.update({
      statut: statutInit,
      modeLivraison,
      adresseLivraison,
      moyenPaiement,
      sousTotal,
      fraisLivraison,
      fraisPaiement,
      total: totalOrder,
      montantPaye: 0,
      montantRestant: totalOrder,
      devise: devise || order.devise || "KMF",
      ...(captureUrl !== undefined && { captureUrl: captureUrl || null }),
      notes
    }, { transaction: t });

    for (const ligne of lignesAvecPrix) {
      await OrderItem.create({
        orderId: order.id,
        productId: ligne.product.id,
        quantite: ligne.quantite,
        prixUnitaire: ligne.prixUnitaire,
        marqueTelephone: ligne.marqueTelephone,
        modele: ligne.modele,
        couleur: ligne.couleur,
        imageUrl: ligne.imageUrl
      }, { transaction: t });
      await ligne.product.update({ stock: ligne.product.stock - ligne.quantite, ventesCount: ligne.product.ventesCount + ligne.quantite }, { transaction: t });
    }

    await t.commit();
    const complete = await Order.findByPk(order.id, {
      include: [
        { model: User, as: "client", attributes: ["id", "nom", "email", "telephone"] },
        { model: OrderItem, as: "items", include: [{ model: Product, as: "product" }] }
      ]
    });

    clearCachePattern("/api/store").catch(() => {});
    broadcast("order_updated", { orderId: order.id, clientId: req.user.id, boutiqueId: req.boutique.id });
    broadcast("product_updated", { boutiqueId: req.boutique.id });

    res.json(complete);
  } catch (err) {
    if (t && !t.finished) {
      await t.rollback();
    }
    next(err);
  }
});

// POST /api/store/:slug/orders/:id/payment-reference (Associer la référence UnitechPay à la commande)
router.post("/:slug/orders/:id/payment-reference", loadBoutique, authenticate, async (req, res, next) => {
  try {
    const { reference } = req.body;
    if (!reference) return res.status(400).json({ message: "Référence requise" });
    const order = await Order.findOne({
      where: { id: req.params.id, boutiqueId: req.boutique.id }
    });
    if (!order) return res.status(404).json({ message: "Commande introuvable" });
    await order.update({ stripeSessionId: reference });
    return res.json({ success: true, orderId: order.id, reference });
  } catch (err) { next(err); }
});

// POST /api/store/:slug/orders/:id/verify-payment (Vérifier le paiement Stripe côté serveur si le webhook est en retard)
router.post("/:slug/orders/:id/verify-payment", loadBoutique, authenticate, async (req, res, next) => {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, boutiqueId: req.boutique.id, clientId: req.user.id },
      include: [{ model: OrderItem, as: "items", include: [{ model: Product, as: "product" }] }]
    });

    if (!order) return res.status(404).json({ message: "Commande introuvable" });

    // Si la commande est déjà validée (ex: par le webhook), on ne fait rien.
    if (order.statut !== "en_attente_paiement" && order.statutPaiement === "paye") {
      return res.json({ verified: true, order });
    }

    const isRecharge = order.typeVente === "recharge_mobile";
    const nextStatut = isRecharge ? "recuperee" : "en_attente";
    let receiptUrl = order.receiptUrl || null;
    let isPaymentValid = false;

    // CAS 1: STRIPE (CARTE BANCAIRE)
    if (order.moyenPaiement === "carte") {
      if (!order.stripeSessionId) {
        return res.status(400).json({ message: "Pas de session Stripe associée" });
      }

      const stripeSecretKey = getStripeSecretKey(req.boutique);
      if (!stripeSecretKey) {
        return res.status(400).json({ message: "Clé Stripe non configurée" });
      }

      const stripe = require("stripe")(stripeSecretKey);
      const session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);

      if (session && session.payment_status === "paid") {
        isPaymentValid = true;
        try {
          if (session.payment_intent) {
            const pi = await stripe.paymentIntents.retrieve(session.payment_intent, { expand: ["latest_charge"] });
            if (pi.latest_charge && pi.latest_charge.receipt_url) {
              receiptUrl = pi.latest_charge.receipt_url;
            }
          }
        } catch (e) {}
      }
    } 
    // CAS 2: UNITECHPAY (WAVE & ORANGE MONEY)
    else if (order.moyenPaiement === "wave" || order.moyenPaiement === "orange" || order.moyenPaiement === "unitechpay" || order.moyenPaiement === "paytech") {
      // Vérification réelle auprès de l'API UnitechPay avec la clé de CETTE boutique
      // (si le webhook a déjà validé la commande, la route a déjà renvoyé verified: true plus haut)
      const apiKey = getUnitechApiKey(req.boutique);
      if (apiKey && order.stripeSessionId) {
        const txCheck = await verifyUnitechTransaction({
          reference: order.stripeSessionId,
          apiKey
        }).catch(() => ({ paid: false }));
        if (txCheck && txCheck.paid) {
          isPaymentValid = true;
        }
      }
    }

    if (isPaymentValid) {
      await order.update({ 
        statut: nextStatut, 
        statutPaiement: "paye",
        montantPaye: order.total,
        montantRestant: 0,
        receiptUrl: receiptUrl
      });

      const cmdNum = "COM-B" + String(order.id).padStart(3, "0");
      
      if (isRecharge) {
        // Déclencher l'envoi automatique de crédit télécom Reloadly (Comores Telecom / Telma)
        const { dispatchRechargeIfEligible } = require("../services/reloadlyService");
        dispatchRechargeIfEligible(order, req.boutique).catch((err) => console.error("⚠️ [Reloadly Verify Error]:", err.message));

        Notification.create({
          userId: order.clientId, boutiqueId: order.boutiqueId, orderId: order.id,
          title: "Recharge crédit envoyée ! 📲",
          message: `Votre paiement a été validé et la recharge #${cmdNum} est confirmée.`,
          type: "order"
        }).catch(() => {});
        Notification.create({
          userId: null, boutiqueId: order.boutiqueId, orderId: order.id,
          title: "Nouvelle Recharge Crédit Mobile",
          message: `Le paiement pour la recharge #${cmdNum} a été confirmé via ${order.moyenPaiement}.`,
          type: "order"
        }).catch(() => {});
        
        // Notification email pour l'admin
        const { envoyerNotificationAdminNouvelleCommande, envoyerConfirmationCommande } = require("../services/emailService");
        const adminEmail = req.boutique.emailContact || process.env.BREVO_SENDER_EMAIL;
        if (adminEmail) {
          const originUrl = req.headers.origin || process.env.FRONTEND_URL || "http://localhost:5173";
          envoyerNotificationAdminNouvelleCommande(adminEmail, order, req.boutique.nom, originUrl).catch((err) => console.error("⚠️ Email notification admin non envoyé (verify-payment):", err.message));
        }

        // Notification email pour le client
        if (req.user && req.user.email) {
           envoyerConfirmationCommande(req.user.email, order, req.boutique.nom).catch((err) => console.error("⚠️ Email confirmation client non envoyé:", err.message));
        }
      } else {
        Notification.create({
          userId: order.clientId, boutiqueId: order.boutiqueId, orderId: order.id,
          title: "Paiement validé",
          message: `Le paiement de votre commande #${cmdNum} a été validé avec succès.`,
          type: "order"
        }).catch(() => {});

        Notification.create({
          userId: null, boutiqueId: order.boutiqueId, orderId: order.id,
          title: "Paiement en ligne reçu",
          message: `Le paiement pour la commande #${cmdNum} a été confirmé via ${order.moyenPaiement}.`,
          type: "order"
        }).catch(() => {});
        
        // Notification email pour l'admin
        const { envoyerNotificationAdminNouvelleCommande, envoyerConfirmationCommande } = require("../services/emailService");
        const adminEmail = req.boutique.emailContact || process.env.BREVO_SENDER_EMAIL;
        const originUrl = req.headers.origin || process.env.FRONTEND_URL || "http://localhost:5173";
        if (adminEmail) {
          envoyerNotificationAdminNouvelleCommande(adminEmail, order, req.boutique.nom, originUrl).catch((err) => console.error("⚠️ Email notification admin non envoyé (verify-payment):", err.message));
        }

        // Notification email pour le client
        if (req.user && req.user.email) {
           envoyerConfirmationCommande(req.user.email, order, req.boutique.nom).catch((err) => console.error("⚠️ Email confirmation client non envoyé:", err.message));
        }
      }

      clearCachePattern("/api/store").catch(() => {});
      broadcast("order_created", { orderId: order.id, statut: nextStatut, clientId: order.clientId, boutiqueId: order.boutiqueId });
      broadcast("order_updated", { orderId: order.id, statut: nextStatut, clientId: order.clientId, boutiqueId: order.boutiqueId });
    }

    return res.json({ verified: isPaymentValid, order });
  } catch (err) {
    console.error("Erreur verify-payment:", err);
    res.status(500).json({ message: "Erreur serveur" });
  }
});

// PATCH /api/store/:slug/orders/:id/switch-to-cash (Passer une commande en attente de paiement au cash)
router.patch("/:slug/orders/:id/switch-to-cash", loadBoutique, authenticate, async (req, res, next) => {
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, boutiqueId: req.boutique.id, clientId: req.user.id }
    });

    if (!order) return res.status(404).json({ message: "Commande introuvable" });
    if (order.statut !== "en_attente_paiement") {
      return res.status(400).json({ message: "Le paiement de cette commande ne peut plus être modifié." });
    }

    const sousTotalNum = Number(order.sousTotal || 0);
    const fraisLivNum = isNaN(Number(order.fraisLivraison)) ? 0 : Number(order.fraisLivraison);
    const nouveauTotal = sousTotalNum + fraisLivNum;

    await order.update({
      moyenPaiement: "cash",
      statut: "en_attente",
      statutPaiement: "non_paye",
      fraisPaiement: 0,
      total: nouveauTotal,
      montantPaye: 0,
      montantRestant: nouveauTotal
    });

    const cmdNum = "COM-B" + String(order.id).padStart(3, "0");
    
    Notification.create({
      userId: order.clientId, boutiqueId: order.boutiqueId, orderId: order.id,
      title: "Mode de paiement modifié",
      message: `Votre commande #${cmdNum} a été modifiée en paiement à la livraison (${nouveauTotal} ${order.devise}).`,
      type: "order"
    }).catch(() => {});

    Notification.create({
      userId: null, boutiqueId: order.boutiqueId, orderId: order.id,
      title: "Nouvelle commande à la livraison",
      message: `La commande #${cmdNum} est passée en paiement à la livraison (${nouveauTotal} ${order.devise}).`,
      type: "order"
    }).catch(() => {});

    clearCachePattern("/api/store").catch(() => {});
    broadcast("order_created", { orderId: order.id, clientId: order.clientId, boutiqueId: order.boutiqueId });
    broadcast("order_updated", { orderId: order.id, clientId: order.clientId, boutiqueId: order.boutiqueId });

    res.json(order);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/store/:slug/orders/:id/capture (upload / enregistrement de la capture de paiement)
router.patch("/:slug/orders/:id/capture", loadBoutique, authenticate, async (req, res, next) => {
  try {
    const { captureUrl } = req.body;
    if (!captureUrl) return res.status(400).json({ message: "Capture de paiement manquante." });

    const order = await Order.findOne({
      where: { id: req.params.id, boutiqueId: req.boutique.id, clientId: req.user.id }
    });

    if (!order) return res.status(404).json({ message: "Commande introuvable" });

    await order.update({ captureUrl });

    const cmdNum = "COM-B" + String(order.id).padStart(3, "0");
    Notification.create({
      userId: null, boutiqueId: order.boutiqueId, orderId: order.id,
      title: "Capture de paiement reçue",
      message: `Une capture de paiement a été transmise pour la commande #${cmdNum}.`,
      type: "order"
    }).catch(() => {});

    clearCachePattern("/api/store").catch(() => {});
    broadcast("order_updated", { orderId: order.id, clientId: order.clientId, boutiqueId: order.boutiqueId });

    res.json({ success: true, captureUrl: order.captureUrl });
  } catch (err) {
    next(err);
  }
});

// POST /api/store/:slug/create-checkout-session (Stripe pour Carte/Wero + PayTech pour Wave/Orange Money)
router.post("/:slug/create-checkout-session", loadBoutique, authenticate, async (req, res, next) => {
  try {
    // moyenPaiement peut être passé depuis le frontend pour forcer le routage PayTech
    const { orderId, moyenPaiement: moyenPaiementOverride } = req.body;
    if (!orderId) return res.status(400).json({ message: "L'ID de la commande est requis." });

    const order = await Order.findOne({
      where: { id: orderId, boutiqueId: req.boutique.id, clientId: req.user.id, statut: "en_attente_paiement" },
      include: [
        { model: User, as: "client", attributes: ["email", "nom"] },
        { model: OrderItem, as: "items", include: [{ model: Product, as: "product" }] }
      ]
    });

    if (!order) return res.status(404).json({ message: "Commande introuvable ou déjà payée." });

    const userEmail = order.client?.email || req.user?.email || undefined;
    const originUrl = req.headers.origin || process.env.FRONTEND_URL || "http://localhost:5173";

    // Utiliser le moyenPaiement envoyé depuis le frontend en priorité, sinon celui de la commande
    const effectiveMoyen = moyenPaiementOverride || order.moyenPaiement;

    // Si moyenPaiement a changé (ex: le client a choisi wave au checkout), mettre à jour la commande
    if (moyenPaiementOverride && moyenPaiementOverride !== order.moyenPaiement) {
      await order.update({ moyenPaiement: moyenPaiementOverride });
      order.moyenPaiement = moyenPaiementOverride;
    }

    // Utiliser l'origine réelle du site en production pour éviter de rediriger vers un vieux domaine .env
    const envFront = (process.env.FRONTEND_URL || "").trim();
    const frontUrl = (originUrl && !originUrl.includes("localhost") && !originUrl.includes("127.0.0.1"))
      ? originUrl
      : (envFront || originUrl);

    async function rollbackPendingOrder() {
      if (!order || order.statut !== "en_attente_paiement") return;
      const rt = await sequelize.transaction();
      try {
        const itemsToRestore = await OrderItem.findAll({ where: { orderId: order.id }, transaction: rt });
        for (const it of itemsToRestore) {
          const prod = await Product.findByPk(it.productId, { transaction: rt, lock: rt.LOCK.UPDATE });
          if (prod) {
            await prod.update({
              stock: Number(prod.stock || 0) + Number(it.quantite || 0),
              ventesCount: Math.max(0, Number(prod.ventesCount || 0) - Number(it.quantite || 0))
            }, { transaction: rt });
          }
        }
        await OrderItem.destroy({ where: { orderId: order.id }, transaction: rt });
        await Order.destroy({ where: { id: order.id }, transaction: rt });
        await rt.commit();
      } catch (rbErr) {
        await rt.rollback().catch(() => {});
        console.error("⚠️ Rollback commande échouée:", rbErr.message);
      }
    }

    // ── UnitechPay : Wave & Orange Money (Sénégal) ─────────────────────────
    if (effectiveMoyen === "wave" || effectiveMoyen === "orange" || effectiveMoyen === "unitechpay" || effectiveMoyen === "paytech") {
      try {
        const boutiqueModes = req.boutique.modesPaiement || {};
        if (effectiveMoyen === "wave" && boutiqueModes.wave === false) {
          await rollbackPendingOrder();
          return res.status(400).json({ message: "Le paiement par Wave est actuellement désactivé pour cette boutique." });
        }
        if (effectiveMoyen === "orange" && boutiqueModes.orange === false) {
          await rollbackPendingOrder();
          return res.status(400).json({ message: "Le paiement par Orange Money est actuellement désactivé pour cette boutique." });
        }

        const apiKey = getUnitechApiKey(req.boutique);
        if (!apiKey) {
          await rollbackPendingOrder();
          return res.status(400).json({ message: "La clé UnitechPay (UNITECH_API_KEY) n'est pas configurée. Veuillez contacter l'administrateur." });
        }

        const successUrl = `${frontUrl}/confirmation/${order.id}?success=true`;
        const cancelUrl = `${frontUrl}/confirmation/${order.id}?canceled=true`;
        const customerNumber = req.user?.telephone || req.body?.phone || req.body?.customerNumber || "770000000";
        const description = `Commande #${order.id} - ${req.boutique.nom}`;
        const amount = Math.round(Number(order.total));

        let result = null;
        try {
          if (effectiveMoyen === "orange") {
            result = await createOrangePayment({
              amount,
              customerNumber,
              description,
              successUrl,
              cancelUrl,
              apiKey
            });
          } else {
            // Wave par défaut
            result = await createWavePayment({
              amount,
              customerNumber,
              description,
              successUrl,
              cancelUrl,
              apiKey
            });
          }

          if (result && result.success && result.data) {
            const paymentUrl = result.data.payment_url || result.data.deep_links?.MAXIT || result.data.deep_links?.OM;
            const reference = result.data.reference || `TXN-${order.id}-${Date.now()}`;

            if (!paymentUrl) {
              await rollbackPendingOrder();
              return res.status(400).json({ message: "UnitechPay n'a retourné aucun lien de paiement." });
            }

            // Sauvegarde de la référence unique UnitechPay pour réconciliation webhook
            await order.update({ stripeSessionId: reference });
            return res.json({ url: paymentUrl, reference });
          }
        } catch (serverErr) {
          console.error("❌ UnitechPay server error:", serverErr.status, serverErr.message, serverErr.details);
          await rollbackPendingOrder();

          if (serverErr.status === 401) {
            return res.status(400).json({
              code: "UNITECH_UNAUTHORIZED",
              message: "Paiement Wave / Orange Money indisponible : la clé API UnitechPay est expirée ou invalide. L'administrateur doit la renouveler dans Paramètres > Modes de Paiement."
            });
          }
          if (serverErr.status === 403) {
            return res.status(502).json({
              code: "UNITECH_BLOCKED",
              message: "La passerelle Wave / Orange Money a bloqué la requête temporairement (HTTP 403). Veuillez réessayer ou choisir un autre mode de paiement."
            });
          }
          return res.status(400).json({
            message: `Erreur UnitechPay : ${serverErr.message || "Impossible d'initialiser le paiement Wave / Orange Money."}`
          });
        }

        // Si le résultat n'est pas un succès
        console.error("❌ UnitechPay API Error:", result);
        await rollbackPendingOrder();
        return res.status(400).json({ message: "Erreur UnitechPay: " + (result?.message || "Impossible de générer le lien de paiement.") });
      } catch (err) {
        console.error("❌ UnitechPay Exception:", err);
        await rollbackPendingOrder();
        return res.status(500).json({ message: "Erreur lors de la création du paiement UnitechPay: " + err.message });
      }
    }

    const stripeSecretKey = getStripeSecretKey(req.boutique);
    if (!stripeSecretKey || (!stripeSecretKey.startsWith("sk_") && !stripeSecretKey.startsWith("rk_"))) {
      return res.status(400).json({ message: "La boutique n'a pas configuré ses paiements par carte/wero." });
    }

    const stripe = require("stripe")(stripeSecretKey);

    let line_items = [];
    if (order.typeVente === "recharge_mobile") {
      line_items = [{
        price_data: {
          currency: "eur",
          product_data: { name: order.notes || "Recharge Crédit Mobile" },
          unit_amount: Math.round(Number(order.total) * 100),
        },
        quantity: 1
      }];
    } else {
      line_items = order.items.map(item => {
        const img = item.product?.imageUrl;
        const validImage = (img && typeof img === "string" && img.startsWith("http") && img.length <= 2048) ? [img] : [];
        return {
          price_data: {
            currency: "eur", // Wero / Stripe nécessite obligatoirement de l'Euro
            product_data: {
              name: item.product.nom,
              images: validImage,
            },
            unit_amount: Math.round(Number(item.prixUnitaire) * 100),
          },
          quantity: item.quantite,
        };
      });
    }

    if (Number(order.fraisLivraison) > 0) {
      line_items.push({
        price_data: {
          currency: "eur",
          product_data: { name: "Frais de livraison" },
          unit_amount: Math.round(Number(order.fraisLivraison) * 100),
        },
        quantity: 1,
      });
    }

    // Paramètres Stripe Connect si un Account ID est défini
    const stripeConfig = {};
    if (req.boutique.stripeAccountId && !req.boutique.stripeSecretKey) {
      stripeConfig.stripeAccount = req.boutique.stripeAccountId;
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      customer_email: userEmail,
      line_items,
      mode: "payment",
      success_url: `${originUrl}/confirmation/${order.id}?success=true`,
      cancel_url: `${originUrl}/confirmation/${order.id}?canceled=true`,
      metadata: { boutiqueId: req.boutique.id, userId: req.user.id, orderId: order.id }
    }, stripeConfig);

    // Mettre à jour l'ID de session dans la base
    await order.update({ stripeSessionId: session.id });

    res.json({ url: session.url });
  } catch (err) { next(err); }
});

// POST /api/store/:slug/create-recharge-session (Paiement direct carte Stripe pour Recharge Crédit Mobile - Authentifié)
router.post("/:slug/create-recharge-session", loadBoutique, authenticate, async (req, res, next) => {
  try {
    const { operatorName, phone, amountEur, moyenPaiement = "carte" } = req.body;
    if (!phone || !amountEur) {
      return res.status(400).json({ message: "Numéro de téléphone et montant requis." });
    }

    const cleanPhone = String(phone).replace(/\D/g, "");
    if (cleanPhone.length !== 10 || !cleanPhone.startsWith("269")) {
      return res.status(400).json({ message: "Numéro invalide. Format attendu: 7 chiffres aux Comores (ex: +2693326532)." });
    }

    // Vérifier si le module rechargeCredit est activé
    if (req.boutique.modulesActifs && req.boutique.modulesActifs.rechargeCredit === false) {
      return res.status(403).json({ message: "Le service de recharge de crédit mobile est actuellement désactivé pour cette boutique." });
    }

    // Vérifier la disponibilité du mode de paiement sélectionné
    const boutiqueModes = req.boutique.modesPaiement || {};
    if (moyenPaiement === "wave" && boutiqueModes.wave === false) {
      return res.status(400).json({ message: "Le paiement par Wave est temporairement indisponible." });
    }
    if (moyenPaiement === "orange" && boutiqueModes.orange === false) {
      return res.status(400).json({ message: "Le paiement par Orange Money est temporairement indisponible." });
    }
    if (moyenPaiement === "carte" && boutiqueModes.carte === false) {
      return res.status(400).json({ message: "Le paiement par Carte bancaire est temporairement indisponible." });
    }

    // ── Vérification préalable du solde Reloadly pour NE PAS débiter le client si le solde est épuisé ──
    const reloadlyId = (req.boutique.reloadlyClientId || process.env.RELOADLY_CLIENT_ID || "").trim();
    const reloadlySecret = (req.boutique.reloadlyClientSecret || process.env.RELOADLY_CLIENT_SECRET || "").trim();
    const isSandbox = (process.env.RELOADLY_SANDBOX === "true" || req.boutique.reloadlySandbox === true);

    if (reloadlyId && reloadlySecret && !isSandbox) {
      try {
        const balanceInfo = await getReloadlyBalance(reloadlyId, reloadlySecret, isSandbox);
        if (balanceInfo.success && balanceInfo.balance <= 0.10) {
          console.warn(`🚨 [Solde Reloadly Épuisé] Solde actuel: ${balanceInfo.balance} ${balanceInfo.currencyCode}. Annulation de la session pour protéger le client.`);

          // Alerter immédiatement l'administrateur par email
          const adminEmail = req.boutique.emailContact || process.env.BREVO_SENDER_EMAIL || "soilihiabdou99@gmail.com";
          sendReloadlyLowBalanceAlert({
            adminEmail,
            balance: balanceInfo.balance,
            currency: balanceInfo.currencyCode,
            attemptedPhone: `+${cleanPhone}`,
            amountKmf: operatorName || "",
            boutiqueNom: req.boutique.nom || "EasyMarket"
          }).catch(() => {});

          return res.status(503).json({
            code: "RECHARGE_MAINTENANCE",
            message: "Le service de recharge est momentanément en maintenance. Veuillez réessayer dans quelques minutes."
          });
        }
      } catch (checkErr) {
        console.warn("⚠️ Impossible de vérifier le solde Reloadly en direct:", checkErr.message);
      }
    }

    const originUrl = req.headers.origin || process.env.FRONTEND_URL || "http://localhost:5173";

    const order = await Order.create({
      boutiqueId: req.boutique.id,
      clientId: req.user.id,
      statut: "en_attente_paiement",
      typeVente: "recharge_mobile",
      moyenPaiement: moyenPaiement,
      total: amountEur,
      sousTotal: amountEur,
      fraisLivraison: 0,
      notes: `Recharge Crédit Mobile ${operatorName} pour le numéro +${cleanPhone}`
    });

    if (moyenPaiement === "wero" || moyenPaiement === "holam") {
      return res.json({ orderId: order.id, order });
    }

    // ── UnitechPay : Wave & Orange Money (Recharge Mobile) ─────────────────
    if (moyenPaiement === "wave" || moyenPaiement === "orange" || moyenPaiement === "unitechpay" || moyenPaiement === "paytech") {
      try {
        const apiKey = getUnitechApiKey(req.boutique);
        if (!apiKey) {
          return res.status(400).json({ message: "La clé UnitechPay (UNITECH_API_KEY) n'est pas configurée. Veuillez contacter l'administrateur." });
        }

        const envFront = (process.env.FRONTEND_URL || "").trim();
        const frontUrl = (originUrl && !originUrl.includes("localhost") && !originUrl.includes("127.0.0.1"))
          ? originUrl
          : (envFront || originUrl);
        const successUrl = `${frontUrl}/recharge-mobile?status=success&phone=${encodeURIComponent(cleanPhone.replace(/^269/, ""))}&order_id=${order.id}`;
        const cancelUrl = `${frontUrl}/recharge-mobile?status=canceled`;
        const description = `Recharge Crédit Mobile ${operatorName || "Comores"} (+${cleanPhone})`;
        const amountXof = Math.round(Number(amountEur) * 655);

        let result = null;
        try {
          if (moyenPaiement === "orange") {
            result = await createOrangePayment({
              amount: amountXof,
              customerNumber: cleanPhone,
              description,
              successUrl,
              cancelUrl,
              apiKey
            });
          } else {
            result = await createWavePayment({
              amount: amountXof,
              customerNumber: cleanPhone,
              description,
              successUrl,
              cancelUrl,
              apiKey
            });
          }

          if (result && result.success && result.data) {
            const paymentUrl = result.data.payment_url || result.data.deep_links?.MAXIT || result.data.deep_links?.OM;
            const reference = result.data.reference || `RECHARGE-${order.id}-${Date.now()}`;

            await order.update({ stripeSessionId: reference });
            return res.json({ url: paymentUrl, reference, orderId: order.id });
          }
        } catch (serverErr) {
          console.error("❌ UnitechPay Recharge server error:", serverErr.status, serverErr.message, serverErr.details);
          if (serverErr.status === 401) {
            return res.status(400).json({
              message: "Paiement Wave / Orange Money indisponible : la clé API UnitechPay est expirée ou invalide."
            });
          }
          return res.status(400).json({
            message: `Erreur UnitechPay : ${serverErr.message || "Impossible d'initialiser le paiement."}`
          });
        }

        // Si le résultat n'est pas un succès
        console.error("❌ UnitechPay Recharge API Error:", result);
        return res.status(400).json({ message: "Erreur UnitechPay: " + (result?.message || "Impossible de générer le lien de recharge.") });
      } catch (err) {
        console.error("❌ UnitechPay Recharge Exception:", err);
        return res.status(500).json({ message: "Erreur lors de la création du lien de paiement UnitechPay: " + err.message });
      }
    }

    const stripeSecretKey = getStripeSecretKey(req.boutique);
    if (!stripeSecretKey || (!stripeSecretKey.startsWith("sk_") && !stripeSecretKey.startsWith("rk_"))) {
      return res.status(400).json({ message: "La boutique n'a pas configuré son paiement Stripe." });
    }
    const stripe = require("stripe")(stripeSecretKey);

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      customer_email: req.user?.email || undefined,
      line_items: [
        {
          price_data: {
            currency: "eur",
            product_data: {
              name: `Recharge Crédit Mobile - ${operatorName || 'Comores'} (+${cleanPhone})`,
              description: `Envoi direct de crédit mobile à destination EXCLUSIVE du numéro +${cleanPhone}.`,
            },
            unit_amount: Math.round(Number(amountEur) * 100),
          },
          quantity: 1,
        }
      ],
      mode: "payment",
      success_url: `${originUrl}/recharge-mobile?status=success&phone=${encodeURIComponent(cleanPhone.replace(/^269/, ''))}&order_id=${order.id}`,
      cancel_url: `${originUrl}/recharge-mobile?status=canceled`,
      metadata: { 
        boutiqueId: req.boutique.id, 
        userId: req.user ? req.user.id : null,
        type: "recharge_mobile", 
        phone: `+${cleanPhone}`, 
        operatorName,
        orderId: order.id
      }
    });

    await order.update({ stripeSessionId: session.id });

    res.json({ url: session.url });
  } catch (err) { next(err); }
});

// GET /api/store/:slug/orders/mine  (client connecté)
router.get("/:slug/orders/mine", loadBoutique, authenticate, requireRole("client"), async (req, res, next) => {
  try {
    const orders = await Order.findAll({
      where: { boutiqueId: req.boutique.id, clientId: req.user.id },
      include: [{ model: OrderItem, as: "items", include: [{ model: Product, as: "product" }] }],
      order: [["createdAt", "DESC"]],
    });
    res.json(orders);
  } catch (err) { next(err); }
});

// PATCH /api/store/:slug/orders/:id/cancel (client connecté — annuler commande si non livrée)
router.patch("/:slug/orders/:id/cancel", loadBoutique, authenticate, requireRole("client"), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const order = await Order.findOne({
      where: { id: req.params.id, clientId: req.user.id, boutiqueId: req.boutique.id },
      include: [{ model: OrderItem, as: "items" }],
      transaction: t,
      lock: t.LOCK.UPDATE
    });

    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: "Commande introuvable." });
    }

    if (["livree", "recuperee", "en_livraison", "annulee"].includes(order.statut)) {
      await t.rollback();
      return res.status(400).json({
        message: "Impossible d'annuler cette commande car elle est déjà en cours de livraison, livrée ou déjà annulée."
      });
    }

    await order.update({ statut: "annulee" }, { transaction: t });

    // Restituer le stock pour chaque article
    if (order.items && order.items.length > 0) {
      for (const item of order.items) {
        const prod = await Product.findByPk(item.productId, { transaction: t, lock: t.LOCK.UPDATE });
        if (prod) {
          await prod.update({
            stock: (prod.stock || 0) + item.quantite,
            ventesCount: Math.max(0, (prod.ventesCount || 0) - item.quantite)
          }, { transaction: t });
        }
      }
    }

    await t.commit();

    if (req.user.email) {
      sendOrderStatusEmail(req.user.email, req.user.nom, order, "annulee", req.boutique.nom).catch(() => {});
    }

    clearCachePattern("/api/store").catch(() => {});
    broadcast("order_updated", { orderId: order.id, statut: "annulee", clientId: req.user.id, boutiqueId: req.boutique.id });
    broadcast("product_updated", { boutiqueId: req.boutique.id });

    res.json({ message: "Votre commande a été annulée avec succès.", order });
  } catch (err) {
    await t.rollback();
    next(err);
  }
});

// --- RECHARGE PLANS & STATUS ROUTES ---

// GET /api/store/:slug/recharge-status (Vérifie si le service est actif et si le solde est suffisant)
router.get("/:slug/recharge-status", loadBoutique, async (req, res) => {
  try {
    const isModuleActive = req.boutique.modulesActifs?.rechargeCredit !== false;
    if (!isModuleActive) {
      return res.json({ available: false, inMaintenance: true, message: "Le service de recharge est momentanément désactivé." });
    }

    const reloadlyId = (req.boutique.reloadlyClientId || process.env.RELOADLY_CLIENT_ID || "").trim();
    const reloadlySecret = (req.boutique.reloadlyClientSecret || process.env.RELOADLY_CLIENT_SECRET || "").trim();
    const isSandbox = (process.env.RELOADLY_SANDBOX === "true" || req.boutique.reloadlySandbox === true);

    if (reloadlyId && reloadlySecret && !isSandbox) {
      const balanceInfo = await getReloadlyBalance(reloadlyId, reloadlySecret, isSandbox);
      if (balanceInfo.success && balanceInfo.balance <= 0.10) {
        return res.json({
          available: false,
          inMaintenance: true,
          balance: balanceInfo.balance,
          currency: balanceInfo.currencyCode,
          message: "Le service de recharge est momentanément en maintenance. Veuillez réessayer dans quelques minutes."
        });
      }
    }

    return res.json({ available: true, inMaintenance: false });
  } catch (err) {
    return res.json({ available: true, inMaintenance: false });
  }
});

// GET /api/store/:slug/recharge-plans
router.get("/:slug/recharge-plans", loadBoutique, async (req, res, next) => {
  try {
    const plans = await RechargePlan.findAll({
      where: { boutiqueId: req.boutique.id, active: true },
      order: [["orderIndex", "ASC"], ["eur", "ASC"]]
    });
    res.json(plans);
  } catch (error) {
    next(error);
  }
});

// GET /api/store/:slug/admin/recharge-plans
router.get("/:slug/admin/recharge-plans", loadBoutique, authenticate, requireRole("super_admin", "admin", "employe"), async (req, res, next) => {
  try {
    const plans = await RechargePlan.findAll({
      where: { boutiqueId: req.boutique.id },
      order: [["orderIndex", "ASC"], ["eur", "ASC"]]
    });
    res.json(plans);
  } catch (error) {
    next(error);
  }
});

// POST /api/store/:slug/admin/recharge-plans
router.post("/:slug/admin/recharge-plans", loadBoutique, authenticate, requireRole("super_admin", "admin", "employe"), async (req, res, next) => {
  try {
    const plan = await RechargePlan.create({
      ...req.body,
      boutiqueId: req.boutique.id
    });
    res.status(201).json(plan);
  } catch (error) {
    next(error);
  }
});

// PUT /api/store/:slug/admin/recharge-plans/:id
router.put("/:slug/admin/recharge-plans/:id", loadBoutique, authenticate, requireRole("super_admin", "admin", "employe"), async (req, res, next) => {
  try {
    const plan = await RechargePlan.findOne({ where: { id: req.params.id, boutiqueId: req.boutique.id } });
    if (!plan) return res.status(404).json({ message: "Plan non trouvé" });
    await plan.update(req.body);
    res.json(plan);
  } catch (error) {
    next(error);
  }
});

// DELETE /api/store/:slug/admin/recharge-plans/:id
router.delete("/:slug/admin/recharge-plans/:id", loadBoutique, authenticate, requireRole("super_admin", "admin", "employe"), async (req, res, next) => {
  try {
    const plan = await RechargePlan.findOne({ where: { id: req.params.id, boutiqueId: req.boutique.id } });
    if (!plan) return res.status(404).json({ message: "Plan non trouvé" });
    await plan.destroy();
    res.json({ message: "Plan supprimé" });
  } catch (error) {
    next(error);
  }
});

// --- ROUTES DEMANDES SUR-MESURE / COMMANDES SPÉCIALES ---
const {
  createCustomRequest,
  getCustomRequestByCode,
  respondCustomRequest,
  listClientCustomRequests
} = require("../controllers/customOrder.controller");

router.post("/:slug/custom-requests", createCustomRequest);
router.get("/:slug/custom-requests/mine", optionalAuthenticate, listClientCustomRequests);
router.get("/:slug/custom-requests/:code", getCustomRequestByCode);
router.patch("/:slug/custom-requests/:code/decision", respondCustomRequest);

module.exports = router;
