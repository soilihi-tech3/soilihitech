import React, { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Truck, Store, Banknote, Smartphone, ArrowLeft, Minus, Plus, Trash2, CheckCircle, MapPin, Phone, ShoppingBag, ArrowRight, Lock, AlertCircle, MessageCircle, Upload, Check, Tag, ChevronDown, ChevronUp } from "lucide-react";
import api, { SLUG } from "../../api";
import { useCart } from "../../context/CartContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { processWhatsAppOrder, formatWhatsAppOrderMessage } from "../../utils/whatsappOrder.js";

import { MvolaLogo, WeroLogo, CashLogo } from "../../components/PaymentLogos";
import ReceiptModal from "../../components/ReceiptModal.jsx";

import { formatPrice as fcfa, getActiveCurrency, getProductPricingBreakdown } from "../../utils/currency.js";

const WAVE_LOGO = "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ2HroqloJ8NxLB2bTo1KCfBFIqqlRUfjS7lor42fv8dw&s=10";
const ORANGE_MONEY_LOGO = "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSkuwenMWEMEqLrjTBw59HU3cAqXn5JcznidoH8agbSKg&s=10";

const STEPS = [
  { num: 1, title: "Les articles", shortTitle: "Articles", nextLabel: "Mode de livraison" },
  { num: 2, title: "Mode de livraison", shortTitle: "Livraison", nextLabel: "Mode de paiement" },
  { num: 3, title: "Mode de paiement", shortTitle: "Paiement", nextLabel: "Validation & Récap" },
  { num: 4, title: "Valider & Récapitulatif", shortTitle: "Validation", nextLabel: null }
];

export default function Checkout() {
  const { cart, subtotal, updateQuantite, removeFromCart, clearCart, showToast } = useCart();
  const { boutique, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isWhatsAppFocus = location.search.includes("whatsapp=true");
  const [placedOrder, setPlacedOrder] = useState(null);

  const [activeCurrency, setActiveCurrencyState] = useState(() => getActiveCurrency());
  useEffect(() => {
    const handleCurr = (e) => setActiveCurrencyState(e.detail);
    window.addEventListener("currency_changed", handleCurr);
    return () => window.removeEventListener("currency_changed", handleCurr);
  }, []);

  const [editDraft] = useState(() => {
    if (location.state?.editOrder?.orderId) return location.state.editOrder;
    try {
      const saved = sessionStorage.getItem("checkout_edit_order");
      return saved ? JSON.parse(saved) : null;
    } catch (_) {
      return null;
    }
  });
  const [editingOrderId, setEditingOrderId] = useState(() => editDraft?.orderId || null);

  const [form, setForm] = useState(() => ({
    modeLivraison: editDraft?.modeLivraison || "domicile",
    adresseLivraison: editDraft?.adresseLivraison !== undefined ? editDraft.adresseLivraison : (user?.adresse || ""),
    telephoneClient: editDraft?.telephoneClient || ((user?.telephone && user.telephone !== "non_renseigne") ? user.telephone : ""),
    moyenPaiement: editDraft?.moyenPaiement || "cash"
  }));

  // État d'étape horizontale (1: Articles -> 2: Livraison -> 3: Paiement -> 4: Validation)
  const [currentStep, setCurrentStep] = useState(1);
  const [maxReachedStep, setMaxReachedStep] = useState(() => (editDraft?.orderId ? 4 : 1));
  const [expandedSections, setExpandedSections] = useState({ 1: true, 2: true, 3: true, 4: true });

  function toggleSectionDetails(stepNum) {
    setExpandedSections((prev) => ({ ...prev, [stepNum]: !prev[stepNum] }));
  }

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentModalData, setPaymentModalData] = useState(null);
  const [modalCapture, setModalCapture] = useState(null);
  const [uploadingModalCapture, setUploadingModalCapture] = useState(false);

  const handleModalCaptureChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !paymentModalData?.order?.id) return;
    setUploadingModalCapture(true);
    try {
      const reader = new FileReader();
      const base64Data = await new Promise((resolve, reject) => {
        reader.onload = (event) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            let width = img.width;
            let height = img.height;
            const maxDim = 1200;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL("image/jpeg", 0.8));
          };
          img.onerror = reject;
          img.src = event.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await api.patch(`/store/${SLUG}/orders/${paymentModalData.order.id}/capture`, { captureUrl: base64Data });
      setModalCapture(base64Data);
      showToast("Capture enregistrée avec succès !", "success");
    } catch (err) {
      console.error(err);
      showToast("Erreur lors de l'enregistrement de la capture.", "error");
    } finally {
      setUploadingModalCapture(false);
    }
  };

  const [erreur, setErreur] = useState("");
  const [loading, setLoading] = useState(false);

  // Synchroniser si l'utilisateur arrive depuis "Modifier ma commande"
  useEffect(() => {
    const incoming = location.state?.editOrder;
    if (incoming?.orderId) {
      setEditingOrderId(incoming.orderId);
      setForm({
        modeLivraison: incoming.modeLivraison || "domicile",
        adresseLivraison: incoming.adresseLivraison !== undefined ? incoming.adresseLivraison : (user?.adresse || ""),
        telephoneClient: incoming.telephoneClient || ((user?.telephone && user.telephone !== "non_renseigne") ? user.telephone : ""),
        moyenPaiement: incoming.moyenPaiement || "cash"
      });
      setMaxReachedStep(4);
    }
  }, [location.state?.editOrder?.orderId]);

  function cancelEditingOrder() {
    setEditingOrderId(null);
    try { sessionStorage.removeItem("checkout_edit_order"); } catch (_) {}
    showToast("Modification annulée.", "info");
  }

  // Pré-remplir l'adresse et le téléphone si l'utilisateur est chargé ou mis à jour
  useEffect(() => {
    setForm((f) => ({
      ...f,
      adresseLivraison: f.adresseLivraison || user?.adresse || "",
      telephoneClient: f.telephoneClient || ((user?.telephone && user.telephone !== "non_renseigne") ? user.telephone : "")
    }));
  }, [user]);

  // Résoudre l'adresse de point de retrait selon la devise active (KMF, FCFA, etc.)
  const pickupAddressForCurrency = (() => {
    let pickupMap = boutique?.adressesRetraitParDevise;
    if (typeof pickupMap === "string") {
      try { pickupMap = JSON.parse(pickupMap); } catch (_) { pickupMap = null; }
    }
    if (pickupMap && typeof pickupMap === "object" && pickupMap[activeCurrency] && String(pickupMap[activeCurrency]).trim()) {
      return String(pickupMap[activeCurrency]).trim();
    }
    if (activeCurrency === "FCFA" && boutique?.adresse2 && String(boutique.adresse2).trim()) {
      return String(boutique.adresse2).trim();
    }
    return boutique?.adresseRetrait || boutique?.adresse || "Adresse du point de retrait en boutique non renseignée par l'administrateur.";
  })();

  const defaultModes = { especes: true, mvola: true, holam: false, carte: false, wave: true, orange: true };
  const rawModes = boutique?.modesPaiement || {};
  const modesPaiement = {
    especes: rawModes.especes !== undefined ? !!rawModes.especes : defaultModes.especes,
    mvola: rawModes.mvola !== undefined ? !!rawModes.mvola : defaultModes.mvola,
    holam: rawModes.holam !== undefined ? !!rawModes.holam : defaultModes.holam,
    carte: rawModes.carte !== undefined ? !!rawModes.carte : defaultModes.carte,
    wave: rawModes.wave !== undefined ? !!rawModes.wave : defaultModes.wave,
    orange: rawModes.orange !== undefined ? !!rawModes.orange : defaultModes.orange,
  };
  const isWhatsAppEnabled = boutique?.modulesActifs?.commanderWhatsapp !== false;

  const PAYMENT_OPTIONS = [
    {
      id: "cash", key: "especes", label: "Paiement à la livraison", sub: "Paiement en espèces à la livraison / réception", Icon: Banknote, available: !!modesPaiement.especes,
      renderLogo: () => <CashLogo height={32} />
    },
    {
      id: "mvola", key: "mvola", label: "MVola", sub: "Paiement mobile sécurisé", Icon: Smartphone, available: !!modesPaiement.mvola,
      renderLogo: () => <MvolaLogo height={32} />
    },
    {
      id: "wave", key: "wave", label: "Wave", sub: "Paiement mobile instantané Wave", Icon: Smartphone, available: !!modesPaiement.wave,
      badgeColor: "#0EA5E9",
      renderLogo: () => (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <img src={WAVE_LOGO} alt="Wave" style={{ height: 30, width: 30, objectFit: "contain", borderRadius: "50%", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: "#0284C7" }}>Wave</span>
        </div>
      )
    },
    {
      id: "orange", key: "orange", label: "Orange Money", sub: "Paiement mobile sécurisé Orange Money", Icon: Smartphone, available: !!modesPaiement.orange,
      badgeColor: "#F97316",
      renderLogo: () => (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <img src={ORANGE_MONEY_LOGO} alt="Orange Money" style={{ height: 30, width: 30, objectFit: "contain", borderRadius: "50%", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }} />
          <span style={{ fontSize: 13, fontWeight: 800, color: "#EA580C" }}>Orange Money</span>
        </div>
      )
    },
  ];

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentStep]);

  // Auto-select first available payment option ONLY if boutique loaded and current choice is genuinely unavailable
  useEffect(() => {
    if (!boutique) return;
    const currentOpt = PAYMENT_OPTIONS.find(o => o.id === form.moyenPaiement);
    if (!currentOpt || !currentOpt.available) {
      const firstAvailable = PAYMENT_OPTIONS.find(o => o.available);
      if (firstAvailable) {
        setForm(f => ({ ...f, moyenPaiement: firstAvailable.id }));
      }
    }
  }, [boutique]);

  const tarifLivraisonConfig = boutique?.fraisLivraison || "0";
  const fraisLivraison = form.modeLivraison === "domicile" ? tarifLivraisonConfig : 0;
  const numericFrais = isNaN(Number(fraisLivraison)) ? 0 : Number(fraisLivraison);

  // Frais de paiement & retrait UnitechPay (Wave / Orange Money) supportés par le client
  const isOnlineMobile = form.moyenPaiement === "wave" || form.moyenPaiement === "orange";
  const unitechFeeRate = Number(boutique?.fraisUnitechPourcentage || 2.0) / 100;
  const fraisPaiement = isOnlineMobile ? Math.round((subtotal + numericFrais) * unitechFeeRate) : 0;

  const total = subtotal + numericFrais + fraisPaiement;
  const totalItems = cart.reduce((s, l) => s + l.quantite, 0);

  function handleSelectPayment(m) {
    if (!m.available) {
      showToast(
        `Le paiement par ${m.label} est bientôt disponible sur cette boutique.`,
        "info"
      );
      return;
    }
    setErreur("");
    setForm((f) => ({ ...f, moyenPaiement: m.id }));
  }

  function resolveLinePricing(l) {
    const isSenegal = activeCurrency === "FCFA";
    const pricing = getProductPricingBreakdown(l.product, activeCurrency, l.quantite);
    let prix = pricing.unitPrice;
    if (!pricing.isWholesaleActive) {
      if (isSenegal && l.selectedPriceFCFA && Number(l.selectedPriceFCFA) > 0) {
        prix = Number(l.selectedPriceFCFA);
      } else if (!isSenegal && l.selectedPriceKMF && Number(l.selectedPriceKMF) > 0) {
        prix = Number(l.selectedPriceKMF);
      }
    }
    return { prix, pricing };
  }

  function validateStep(stepNum) {
    setErreur("");
    if (stepNum === 1) {
      if (cart.length === 0) {
        const msg = "Votre panier est vide.";
        setErreur(msg);
        showToast(msg, "error");
        return false;
      }
      return true;
    }
    if (stepNum === 2) {
      if (form.modeLivraison === "domicile" && !form.adresseLivraison.trim()) {
        const msg = "Veuillez indiquer votre adresse de livraison complète.";
        setErreur(msg);
        showToast(msg, "error", "Adresse manquante");
        return false;
      }
      const cleanPhoneDigits = String(form.telephoneClient || "").replace(/[^0-9]/g, "");
      if (cleanPhoneDigits.length < 6) {
        const msg = "Veuillez saisir un numéro de téléphone valide (obligatoire pour la livraison et le suivi).";
        setErreur(msg);
        showToast(msg, "error");
        return false;
      }
      return true;
    }
    if (stepNum === 3) {
      const chosenOption = PAYMENT_OPTIONS.find(p => p.id === form.moyenPaiement);
      if (!chosenOption || !chosenOption.available) {
        const msg = `Le moyen de paiement choisi (${chosenOption?.label || form.moyenPaiement}) est temporairement indisponible.`;
        setErreur(msg);
        showToast(msg, "error");
        return false;
      }
      return true;
    }
    return true;
  }

  function goToNextStep() {
    if (!validateStep(currentStep)) return;
    const next = Math.min(4, currentStep + 1);
    setCurrentStep(next);
    setMaxReachedStep((prev) => Math.max(prev, next));
  }

  function goToPrevStep() {
    setErreur("");
    if (currentStep > 1) {
      setCurrentStep((s) => s - 1);
    } else {
      navigate("/catalogue");
    }
  }

  function handleStepTabClick(targetStep) {
    if (targetStep === currentStep) return;
    // Toujours autoriser à revenir en arrière sans validation bloquante
    if (targetStep < currentStep) {
      setErreur("");
      setCurrentStep(targetStep);
      return;
    }
    // Pour avancer via la barre, valider les étapes intermédiaires
    for (let s = currentStep; s < targetStep; s++) {
      if (!validateStep(s)) {
        setCurrentStep(s);
        return;
      }
    }
    setCurrentStep(targetStep);
    setMaxReachedStep((prev) => Math.max(prev, targetStep));
  }

  async function valider() {
    setErreur("");
    if (!validateStep(2) || !validateStep(3)) return;

    if (form.moyenPaiement === "whatsapp") {
      setLoading(true);
      await processWhatsAppOrder({
        boutique,
        user,
        cart,
        subtotal,
        fraisLivraison,
        total,
        form,
        clearCart,
        showToast,
        navigate
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const items = cart.map((l) => ({
        productId: l.product.id,
        quantite: l.quantite,
        modele: l.selectedModele || null,
        couleur: l.selectedCouleur || null,
        marqueTelephone: l.selectedBrand || null,
        imageUrl: l.selectedImageUrl || l.product?.imageUrl || null
      }));
      const res = editingOrderId
        ? await api.put(`/store/${SLUG}/orders/${editingOrderId}`, { items, devise: activeCurrency, fraisPaiement, ...form })
        : await api.post(`/store/${SLUG}/orders`, { items, devise: activeCurrency, fraisPaiement, ...form });

      try { sessionStorage.removeItem("checkout_edit_order"); } catch (_) {}

      if (form.moyenPaiement === "wero" || form.moyenPaiement === "holam" || form.moyenPaiement === "mvola") {
        setPaymentModalData({
          order: res.data,
          moyenPaiement: form.moyenPaiement
        });
        setShowPaymentModal(true);
        setLoading(false);
        return;
      }

      // Paiement via UnitechPay — Wave ou Orange Money → redirection
      if (form.moyenPaiement === "wave" || form.moyenPaiement === "orange") {
        const sessionRes = await api.post(`/store/${SLUG}/create-checkout-session`, {
          orderId: res.data.id,
          moyenPaiement: form.moyenPaiement,
          customerNumber: form.telephoneClient || ""
        });

        if (sessionRes.data?.url) {
          clearCart();
          window.location.href = sessionRes.data.url;
          return;
        }

        if (sessionRes.data?.clientInitiated) {
          const { endpoint, action, apiKey, payload, orderId } = sessionRes.data;
          try {
            const uRes = await fetch(`${endpoint}?action=${action}`, {
              method: "POST",
              headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
              },
              body: JSON.stringify(payload)
            });
            const uData = await uRes.json().catch(() => ({}));
            if (uData && uData.success && uData.data) {
              const paymentUrl = uData.data.payment_url || uData.data.deep_links?.MAXIT || uData.data.deep_links?.OM;
              const reference = uData.data.reference || `TXN-${orderId}-${Date.now()}`;
              await api.post(`/store/${SLUG}/orders/${orderId}/payment-reference`, { reference }).catch(() => { });
              if (paymentUrl) {
                clearCart();
                window.location.href = paymentUrl;
                return;
              }
            }
            throw new Error(uData?.message || "Échec de génération du lien UnitechPay");
          } catch (uErr) {
            console.error("Client UnitechPay error:", uErr);
            throw new Error("Impossible d'initialiser le paiement sécurisé: " + (uErr.message || "Erreur réseau"));
          }
        }
      }

      clearCart();
      setEditingOrderId(null);
      showToast(editingOrderId ? "Commande modifiée avec succès !" : "Commande validée avec succès !", "success", "Félicitations");
      setPlacedOrder(res.data);
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.message || "Impossible de valider la commande.";
      setErreur(errorMsg);
      showToast(errorMsg, "error", "Erreur");
    } finally {
      setLoading(false);
    }
  }

  if (placedOrder) {
    return (
      <ReceiptModal
        order={placedOrder}
        boutique={boutique}
        onClose={() => navigate(`/confirmation/${placedOrder.id}`)}
        onContinue={() => navigate(`/confirmation/${placedOrder.id}`)}
        autoAnimate={true}
      />
    );
  }

  if (cart.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "60vh", gap: 16 }}>
        <ShoppingBag size={64} color="var(--line)" strokeWidth={1.5} />
        <h2 style={{ color: "var(--forest-dark)", margin: 0 }}>Votre panier est vide</h2>
        <p style={{ color: "var(--muted)", margin: 0 }}>Ajoutez des articles pour passer commande.</p>
        <button className="bs-btn-primary" onClick={() => navigate("/catalogue")} style={{ marginTop: 8, padding: "12px 28px" }}>
          Découvrir le catalogue
        </button>
      </div>
    );
  }

  const activeStepObj = STEPS.find(s => s.num === currentStep) || STEPS[0];
  const selectedPaymentObj = PAYMENT_OPTIONS.find(p => p.id === form.moyenPaiement);

  return (
    <div style={{ minHeight: "calc(100vh - 70px)", background: "var(--paper)", display: "flex", flexDirection: "column" }}>
      {/* TOP BAR */}
      <div style={{ background: "var(--card)", borderBottom: "1px solid var(--line)", padding: "12px 24px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <button onClick={() => navigate("/catalogue")} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "var(--muted)", fontSize: 13, fontWeight: 600 }}>
          <ArrowLeft size={15} /> Continuer les achats
        </button>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)" }}>
          <Lock size={14} /> Paiement sécurisé
        </div>
        <div style={{ background: "var(--forest)", color: "#fff", borderRadius: 20, padding: "4px 12px", fontSize: 13, fontWeight: 700 }}>
          {totalItems} article{totalItems > 1 ? "s" : ""} · {fcfa(total, activeCurrency)}
        </div>
      </div>

      {/* HORIZONTAL 4-STEP CHECKOUT WIZARD */}
      <div className="bs-checkout-wizard">
        <div style={{ marginBottom: 18 }}>
          <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 28, color: "var(--forest-dark)", margin: "0 0 4px" }}>
            {editingOrderId ? `Modifier la commande #${editingOrderId}` : "Finaliser la commande"}
          </h1>
          <p style={{ color: "var(--muted)", fontSize: 13.5, margin: 0 }}>
            Étape {currentStep} sur 4 — {activeStepObj.title}
            {activeStepObj.nextLabel ? ` · Prochaine étape : ${activeStepObj.nextLabel}` : ""}
          </p>
        </div>

        {editingOrderId && (
          <div style={{
            background: "#EFF6FF",
            border: "1.5px solid #BFDBFE",
            borderRadius: 14,
            padding: "12px 16px",
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}>
            <div style={{ fontSize: 13, color: "#1E3A8A", fontWeight: 600 }}>
              Vos options précédentes ({form.modeLivraison === "retrait" ? "Retrait en boutique" : "Livraison à domicile"} · {PAYMENT_OPTIONS.find(p => p.id === form.moyenPaiement)?.label || form.moyenPaiement}) sont déjà sélectionnées. Vous pouvez passer directement à l&apos;étape 4 ou modifier un détail.
            </div>
            <button
              type="button"
              onClick={cancelEditingOrder}
              style={{
                background: "#FFFFFF",
                border: "1px solid #93C5FD",
                color: "#1D4ED8",
                borderRadius: 10,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              Passer en nouvelle commande
            </button>
          </div>
        )}

        {/* BARRE HORIZONTALE DES 4 ÉTAPES */}
        <div className="bs-checkout-stepper" role="tablist" aria-label="Étapes de commande">
          {STEPS.map((st) => {
            const isActive = st.num === currentStep;
            const isDone = st.num < currentStep;
            const canClick = st.num <= maxReachedStep || st.num === currentStep + 1;
            const statusClass = isActive ? "active" : isDone ? "done" : canClick ? "" : "upcoming";

            return (
              <button
                key={st.num}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleStepTabClick(st.num)}
                className={`bs-step-pill ${statusClass}`}
              >
                <div className="bs-step-num">
                  {isDone ? <Check size={15} strokeWidth={3} /> : st.num}
                </div>
                <div className="bs-step-meta">
                  <span className="bs-step-kicker">Étape {st.num}</span>
                  <span className="bs-step-label">{st.shortTitle}</span>
                </div>
              </button>
            );
          })}
        </div>

        {erreur && (
          <div style={{ background: "#FDF2F0", color: "#B4483A", border: "1px solid #F8D7D2", padding: "14px 18px", borderRadius: 12, fontWeight: 600, marginBottom: 18, display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{erreur}</span>
          </div>
        )}

        {/* CONTENU DE L'ÉTAPE ACTIVE */}
        <div className="bs-checkout-card">
          {/* ── ÉTAPE 1 : LES ARTICLES ── */}
          {currentStep === 1 && (
            <div>
              <button
                type="button"
                className="bs-step-section-head"
                onClick={() => toggleSectionDetails(1)}
                style={{ marginBottom: expandedSections[1] ? 16 : 0 }}
                aria-expanded={expandedSections[1]}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 19, color: "var(--ink)" }}>
                    Vos articles ({totalItems})
                  </h2>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--forest-dark)", marginTop: 3 }}>
                    Sous-total : {fcfa(subtotal, activeCurrency)}
                  </div>
                </div>
                <span style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: "1px solid var(--line)", background: "var(--paper)",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  color: "var(--forest-dark)"
                }}>
                  {expandedSections[1] ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>

              {expandedSections[1] && (
                <div style={{ border: "1px solid var(--line)", borderRadius: 16, overflow: "hidden" }}>
                  {cart.map((l, idx) => {
                    const itemKey = l.cartKey || (l.product ? `${l.product.id}_${l.selectedModele || ''}_${l.selectedCouleur || ''}` : String(l.id));
                    const { prix, pricing } = resolveLinePricing(l);

                    return (
                      <div key={itemKey} style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 18px", borderBottom: idx < cart.length - 1 ? "1px solid var(--line)" : "none", flexWrap: "wrap" }}>
                        <img src={l.selectedImageUrl || l.product?.imageUrl || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=80&q=80"} alt={l.product?.nom} style={{ width: 68, height: 68, borderRadius: 12, objectFit: "cover", border: "1px solid var(--line)", flexShrink: 0, background: "#fff" }} />
                        <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 15, color: "var(--ink)", marginBottom: 2 }}>{l.product?.nom}</div>

                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4, marginBottom: 4 }}>
                            {l.selectedModele && (
                              <span style={{ fontSize: 11.5, fontWeight: 700, background: "#EFF6FF", color: "#1D4ED8", padding: "2px 8px", borderRadius: 6, border: "1px solid #BFDBFE" }}>
                                {l.selectedModele}
                              </span>
                            )}
                            {l.selectedCouleur && (
                              <span style={{ fontSize: 11.5, fontWeight: 600, background: "#F3F4F6", color: "#374151", padding: "2px 8px", borderRadius: 6, border: "1px solid #E5E7EB", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                {l.selectedCouleurHex && <span style={{ width: 8, height: 8, borderRadius: "50%", background: l.selectedCouleurHex, border: "1px solid rgba(0,0,0,0.2)" }} />}
                                {l.selectedCouleur}
                              </span>
                            )}
                            {pricing.isWholesaleActive && (
                              <span style={{ fontSize: 11, fontWeight: 800, background: "#F5F3FF", color: "#6D28D9", padding: "2px 8px", borderRadius: 6, border: "1px solid #DDD6FE", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <Tag size={11} /> Tarif Gros activé (≥ {pricing.wholesaleMinQty})
                              </span>
                            )}
                          </div>

                          <div style={{ fontSize: 13, color: "var(--muted)" }}>
                            {fcfa(prix, activeCurrency)} {l.product?.unite ? `/ ${l.product.unite}` : ""}
                            {pricing.isWholesaleActive && pricing.retailEffective > prix && (
                              <span style={{ marginLeft: 8, textDecoration: "line-through", fontSize: 12 }}>
                                {fcfa(pricing.retailEffective, activeCurrency)}
                              </span>
                            )}
                          </div>

                          {pricing.hasWholesale && !pricing.isWholesaleActive && (
                            <div style={{ fontSize: 11.5, color: "#6D28D9", fontWeight: 600, marginTop: 3 }}>
                              Prix gros à {fcfa(pricing.wholesaleEffective, activeCurrency)} dès {pricing.wholesaleMinQty} {l.product?.unite || "pcs"}
                            </div>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%", maxWidth: 230, marginLeft: "auto" }}>
                          <div style={{ fontWeight: 800, fontSize: 16, color: pricing.isWholesaleActive ? "#6D28D9" : "var(--forest-dark)" }}>
                            {fcfa(prix * l.quantite, activeCurrency)}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <div style={{ display: "flex", alignItems: "center", border: "1.5px solid var(--line)", borderRadius: 24, overflow: "hidden", background: "var(--paper)" }}>
                              <button type="button" onClick={() => updateQuantite(itemKey, -1, idx)} style={{ width: 32, height: 32, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink)" }}><Minus size={13} /></button>
                              <span style={{ width: 30, textAlign: "center", fontWeight: 700, fontSize: 14 }}>{l.quantite}</span>
                              <button type="button" onClick={() => updateQuantite(itemKey, 1, idx)} style={{ width: 32, height: 32, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ink)" }}><Plus size={13} /></button>
                            </div>
                            <button type="button" onClick={() => removeFromCart(itemKey, idx)} style={{ width: 32, height: 32, borderRadius: "50%", border: "none", background: "#FEF0EF", color: "#B4483A", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }} title="Retirer"><Trash2 size={13} /></button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── ÉTAPE 2 : MODE DE LIVRAISON ── */}
          {currentStep === 2 && (
            <div>
              <button
                type="button"
                className="bs-step-section-head"
                onClick={() => toggleSectionDetails(2)}
                style={{ marginBottom: expandedSections[2] ? 16 : 0 }}
                aria-expanded={expandedSections[2]}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 19, color: "var(--ink)" }}>Mode de livraison</h2>
                  <div style={{ fontSize: 13, color: "var(--forest-dark)", fontWeight: 600, marginTop: 3 }}>
                    {form.modeLivraison === "retrait" ? "Retrait en boutique (Gratuit)" : "Livraison à domicile"}
                  </div>
                </div>
                <span style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: "1px solid var(--line)", background: "var(--paper)",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  color: "var(--forest-dark)"
                }}>
                  {expandedSections[2] ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>

              {expandedSections[2] && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {[
                    { id: "domicile", label: "Livraison à domicile", sub: "Livré directement chez vous", price: isNaN(Number(tarifLivraisonConfig)) ? tarifLivraisonConfig : `+${fcfa(Number(tarifLivraisonConfig), activeCurrency)}`, Icon: Truck, color: "#2D8653" },
                    { id: "retrait", label: "Retrait en boutique", sub: "Récupérez votre commande en magasin", price: "Gratuit", Icon: Store, color: "#6C47FF" },
                  ].map((opt) => (
                    <div key={opt.id} onClick={() => { setErreur(""); setForm(f => ({ ...f, modeLivraison: opt.id })); }} style={{
                      display: "flex", alignItems: "center", gap: 16, padding: "16px 18px", borderRadius: 14,
                      border: `2px solid ${form.modeLivraison === opt.id ? "var(--forest)" : "var(--line)"}`,
                      background: form.modeLivraison === opt.id ? "var(--forest-light)" : "var(--card)",
                      cursor: "pointer", transition: "all 0.2s"
                    }}>
                      <div style={{ width: 46, height: 46, borderRadius: 12, background: form.modeLivraison === opt.id ? "var(--forest)" : "var(--paper)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all 0.2s" }}>
                        <opt.Icon size={22} color={form.modeLivraison === opt.id ? "#fff" : opt.color} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 15, color: form.modeLivraison === opt.id ? "var(--forest-dark)" : "var(--ink)" }}>{opt.label}</div>
                        <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{opt.sub}</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <span style={{ fontWeight: 700, fontSize: 15, color: opt.id === "retrait" ? "#2D8653" : "var(--ink)" }}>{opt.price}</span>
                        <div style={{
                          width: 22, height: 22, borderRadius: "50%",
                          border: `2.5px solid ${form.modeLivraison === opt.id ? "var(--forest)" : "var(--line)"}`,
                          background: form.modeLivraison === opt.id ? "var(--forest)" : "var(--card)",
                          display: "flex", alignItems: "center", justifyContent: "center"
                        }}>
                          {form.modeLivraison === opt.id && <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#fff" }} />}
                        </div>
                      </div>
                    </div>
                  ))}

                  {form.modeLivraison === "domicile" && (
                    <div style={{ marginTop: 4 }}>
                      <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                        Adresse de livraison complète *
                      </label>
                      <div style={{ position: "relative" }}>
                        <MapPin size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--sage)", pointerEvents: "none" }} />
                        <input
                          className="bs-input"
                          style={{ paddingLeft: 42, borderRadius: 12, fontSize: 14 }}
                          placeholder="Adresse complète (quartier, ville, rue...)"
                          value={form.adresseLivraison}
                          onChange={(e) => setForm(f => ({ ...f, adresseLivraison: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}

                  <div style={{ marginTop: 4 }}>
                    <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
                      Numéro de téléphone *
                    </label>
                    <div style={{ position: "relative" }}>
                      <Phone size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--sage)", pointerEvents: "none" }} />
                      <input
                        type="tel"
                        inputMode="tel"
                        required
                        className="bs-input"
                        style={{ paddingLeft: 42, borderRadius: 12, fontSize: 14 }}
                        placeholder="Ex: +269 332 00 00 ou 77 123 45 67"
                        value={form.telephoneClient || ""}
                        onChange={(e) => setForm(f => ({ ...f, telephoneClient: e.target.value.replace(/[^0-9+\s-]/g, "") }))}
                      />
                    </div>
                  </div>

                  {form.modeLivraison === "retrait" && (
                    <div style={{
                      marginTop: 6,
                      padding: "16px 18px",
                      borderRadius: 14,
                      background: "var(--paper)",
                      border: "1.5px solid var(--forest)",
                      color: "var(--ink)"
                    }}>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6, color: "var(--forest-dark)", display: "inline-flex", alignItems: "center", gap: 8 }}>
                        <MapPin size={18} color="var(--forest)" />
                        <span>Point de retrait ({activeCurrency}) :</span>
                      </div>
                      <div style={{ fontSize: 14, lineHeight: "1.5", color: "var(--forest)", whiteSpace: "pre-wrap", fontWeight: 700 }}>
                        {pickupAddressForCurrency}
                      </div>
                      {boutique?.horairesOuverture && (
                        <div style={{ fontSize: 13, marginTop: 8, color: "var(--sage)", fontWeight: 600 }}>
                          Horaires : {boutique.horairesOuverture}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── ÉTAPE 3 : MODE DE PAIEMENT ── */}
          {currentStep === 3 && (
            <div>
              <button
                type="button"
                className="bs-step-section-head"
                onClick={() => toggleSectionDetails(3)}
                style={{ marginBottom: expandedSections[3] ? 16 : 0 }}
                aria-expanded={expandedSections[3]}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: 19, color: "var(--ink)" }}>Mode de paiement</h2>
                  <div style={{ fontSize: 13, color: "var(--forest-dark)", fontWeight: 600, marginTop: 3 }}>
                    {selectedPaymentObj?.label || form.moyenPaiement}
                  </div>
                </div>
                <span style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: "1px solid var(--line)", background: "var(--paper)",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  color: "var(--forest-dark)"
                }}>
                  {expandedSections[3] ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>

              {expandedSections[3] && (
                <div className="bs-payment-grid">
                  {PAYMENT_OPTIONS.map((m) => {
                    const isSelected = form.moyenPaiement === m.id && m.available;
                    return (
                      <div
                        key={m.id}
                        onClick={() => handleSelectPayment(m)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "16px 18px",
                          borderRadius: 14,
                          border: `2px solid ${isSelected ? "var(--forest)" : "var(--line)"}`,
                          background: isSelected ? "var(--forest-light)" : m.available ? "var(--card)" : "var(--paper)",
                          cursor: m.available ? "pointer" : "not-allowed",
                          opacity: m.available ? 1 : 0.55,
                          transition: "all 0.2s",
                          position: "relative"
                        }}
                      >
                        <div style={{
                          height: 48,
                          padding: "0 10px",
                          borderRadius: 10,
                          background: "#FFFFFF",
                          border: "1px solid var(--line)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0
                        }}>
                          {m.renderLogo ? m.renderLogo() : <m.Icon size={20} color={m.available ? "var(--forest)" : "var(--muted)"} />}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 700, fontSize: 14, color: isSelected ? "var(--forest-dark)" : m.available ? "var(--ink)" : "var(--muted)" }}>
                              {m.label}
                            </span>
                            {!m.available && (
                              <span style={{ fontSize: 10, fontWeight: 700, background: "#F1F5F9", color: "#64748B", padding: "2px 8px", borderRadius: 8, border: "1px solid #CBD5E1" }}>
                                Bientôt disponible
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {m.available ? m.sub : "Ce mode de paiement est temporairement désactivé."}
                          </div>
                        </div>
                        <div style={{
                          marginLeft: "auto",
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          border: `2px solid ${isSelected ? "var(--forest)" : "var(--line)"}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0
                        }}>
                          {isSelected && <div style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--forest)" }} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── ÉTAPE 4 : VALIDATION & RÉCAPITULATIF COMPLET ── */}
          {currentStep === 4 && (
            <div>
              <button
                type="button"
                className="bs-step-section-head"
                onClick={() => toggleSectionDetails(4)}
                style={{ marginBottom: expandedSections[4] ? 18 : 0 }}
                aria-expanded={expandedSections[4]}
              >
                <h2 style={{ margin: 0, fontSize: 20, color: "var(--ink)" }}>Récapitulatif &amp; Validation</h2>
                <span style={{
                  width: 34, height: 34, borderRadius: "50%",
                  border: "1px solid var(--line)", background: "var(--paper)",
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  color: "var(--forest-dark)"
                }}>
                  {expandedSections[4] ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </span>
              </button>

              {expandedSections[4] && (
                <div>
                  {/* Résumé épuré : Mode de livraison, Mode de paiement et Nombre total d'articles */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 18 }}>
                    <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--paper)", border: "1px solid var(--line)" }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", marginBottom: 4 }}>
                        Mode de livraison
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: "var(--ink)" }}>
                        {form.modeLivraison === "retrait" ? "Retrait en boutique" : "Livraison à domicile"}
                      </div>
                    </div>

                    <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--paper)", border: "1px solid var(--line)" }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", marginBottom: 4 }}>
                        Mode de paiement
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 14.5, color: "var(--ink)" }}>
                        {selectedPaymentObj?.label || form.moyenPaiement}
                      </div>
                    </div>

                    <div style={{ padding: "14px 16px", borderRadius: 14, background: "var(--paper)", border: "1px solid var(--line)" }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", marginBottom: 4 }}>
                        Articles commandés
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 15, color: "var(--forest-dark)" }}>
                        {totalItems} article{totalItems > 1 ? "s" : ""}
                      </div>
                    </div>
                  </div>

                  {/* Totaux financiers */}
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, fontSize: 14 }}>
                    <span style={{ color: "var(--muted)" }}>Sous-total</span>
                    <span style={{ fontWeight: 600 }}>{fcfa(subtotal, activeCurrency)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16, fontSize: 14 }}>
                    <span style={{ color: "var(--muted)" }}>Livraison</span>
                    <span style={{ fontWeight: 600, color: (fraisLivraison === 0 || fraisLivraison === "0") ? "#2D8653" : "var(--ink)" }}>
                      {fraisLivraison === 0 || fraisLivraison === "0" ? "Gratuite" : (isNaN(Number(fraisLivraison)) ? fraisLivraison : fcfa(Number(fraisLivraison), activeCurrency))}
                    </span>
                  </div>

                  {isOnlineMobile && fraisPaiement > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, fontSize: 13, background: "#EFF6FF", padding: "10px 14px", borderRadius: 10, border: "1px dashed #93C5FD" }}>
                      <span style={{ color: "#1E40AF", display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                        <img src={form.moyenPaiement === "wave" ? WAVE_LOGO : ORANGE_MONEY_LOGO} alt="" style={{ height: 20, width: 20, objectFit: "contain", borderRadius: "50%", background: "#fff" }} />
                        Frais de transaction ({form.moyenPaiement === "wave" ? "Wave" : "Orange Money"})
                      </span>
                      <span style={{ fontWeight: 800, color: "#1E40AF" }}>
                        +{fcfa(fraisPaiement, activeCurrency)}
                      </span>
                    </div>
                  )}

                  <div style={{ background: "var(--forest-dark)", borderRadius: 14, padding: "18px 20px", marginBottom: 18 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ color: "#DDE8DF", fontSize: 14, fontWeight: 600 }}>Total à payer</span>
                      <span style={{ color: "#fff", fontSize: 24, fontWeight: 900 }}>{fcfa(total, activeCurrency)}</span>
                    </div>
                  </div>

                  <button onClick={valider} disabled={loading} style={{
                    width: "100%", padding: "16px 20px", background: loading ? "var(--sage)" : "var(--forest)",
                    color: "#fff", border: "none", borderRadius: 14, fontWeight: 700, fontSize: 16,
                    cursor: loading ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, transition: "all 0.2s"
                  }}>
                    {loading ? (
                      <><span style={{ width: 18, height: 18, border: "2px solid rgba(255,255,255,0.4)", borderTopColor: "#fff", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} /> Validation...</>
                    ) : (
                      <><CheckCircle size={20} /> Valider la commande <ArrowRight size={18} /></>
                    )}
                  </button>

                  {isWhatsAppEnabled && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        if (!validateStep(2)) return;
                        setLoading(true);
                        await processWhatsAppOrder({
                          boutique,
                          user,
                          cart,
                          subtotal,
                          fraisLivraison,
                          total,
                          form,
                          clearCart,
                          showToast,
                          navigate
                        });
                        setLoading(false);
                      }}
                      style={{
                        width: "100%", marginTop: 12, padding: "15px 20px", fontSize: 15, fontWeight: 800,
                        background: "#25D366", color: "#ffffff", border: "none",
                        borderRadius: 14, cursor: loading ? "not-allowed" : "pointer",
                        display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                        boxShadow: isWhatsAppFocus
                          ? "0 0 0 4px #25D366, 0 6px 20px rgba(37, 211, 102, 0.5)"
                          : "0 4px 14px rgba(37, 211, 102, 0.35)",
                        transform: isWhatsAppFocus ? "scale(1.02)" : "none",
                        transition: "all 0.2s ease"
                      }}
                    >
                      <MessageCircle size={20} fill="#ffffff" color="#25D366" />
                      Envoyer la commande via WhatsApp
                    </button>
                  )}

                  <div style={{ textAlign: "center", marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, color: "var(--muted)" }}>
                    <Lock size={12} /> Paiement 100% sécurisé · Conditions générales de vente
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BARRE DE NAVIGATION RETOUR (GAUCHE) / SUIVANT (DROITE) CÔTE À CÔTE */}
          <div className="bs-checkout-nav">
            <button
              type="button"
              onClick={goToPrevStep}
              style={{
                padding: "12px 20px",
                borderRadius: 12,
                border: "1.5px solid var(--line)",
                background: "var(--paper)",
                color: "var(--ink)",
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8
              }}
            >
              <ArrowLeft size={16} />
              <span>Retour</span>
            </button>

            {currentStep < 4 && (
              <button
                type="button"
                onClick={goToNextStep}
                className="bs-btn-primary"
                style={{
                  padding: "12px 24px",
                  borderRadius: 12,
                  fontWeight: 800,
                  fontSize: 14.5,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  marginLeft: "auto"
                }}
              >
                <span>Suivant</span>
                <ArrowRight size={17} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* MODAL DE PAIEMENT WERO / MVOLA */}
      {showPaymentModal && paymentModalData && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 20 }}>
          <div style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 450, overflow: "hidden", boxShadow: "0 20px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ padding: "24px 24px 16px", textAlign: "center", borderBottom: "1px solid var(--line)" }}>
              <div style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--paper)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
                {(paymentModalData.moyenPaiement === "wero" || paymentModalData.moyenPaiement === "holam") ? (
                  <WeroLogo height={32} />
                ) : (
                  <MvolaLogo height={32} />
                )}
              </div>
              <h2 style={{ margin: 0, fontSize: 20, color: "var(--forest-dark)" }}>
                Paiement {paymentModalData.moyenPaiement === "mvola" ? "MVola" : "Wero"}
              </h2>
            </div>

            <div style={{ padding: 24, fontSize: 15, color: "var(--forest-dark)", lineHeight: 1.5 }}>
              <p style={{ margin: "0 0 16px" }}>
                Veuillez envoyer le montant de <strong>{fcfa(total, activeCurrency)}</strong> au numéro suivant :
              </p>

              <div style={{ background: "var(--paper)", padding: "16px", borderRadius: 12, textAlign: "center", marginBottom: 20, border: "1px dashed var(--muted)" }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: "var(--forest-dark)", letterSpacing: 1 }}>
                  {(paymentModalData.moyenPaiement === "wero" || paymentModalData.moyenPaiement === "holam") ? "+337 74 85 43 18" : "+269 442 04 39"}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: 14, color: "var(--muted)" }}>
                Une fois le transfert effectué, veuillez nous envoyer la <strong>capture d'écran</strong> de la transaction via WhatsApp pour validation.
              </p>
            </div>

            <div style={{ padding: 24, background: "var(--paper)", display: "flex", flexDirection: "column", gap: 12 }}>
              <label style={{
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                padding: "11px 14px", background: modalCapture ? "#EBF7F0" : "#fff",
                border: modalCapture ? "1.5px solid #2D8653" : "1.5px dashed var(--muted)",
                borderRadius: 8, cursor: uploadingModalCapture ? "wait" : "pointer",
                fontSize: 13, fontWeight: 700, color: modalCapture ? "#2D8653" : "var(--forest-dark)",
                textAlign: "center"
              }}>
                {modalCapture ? <CheckCircle size={16} /> : <Upload size={16} />}
                {uploadingModalCapture ? "Enregistrement..." : modalCapture ? "Capture jointe avec succès" : "Joindre la capture maintenant (optionnel)"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingModalCapture}
                  onChange={handleModalCaptureChange}
                  style={{ display: "none" }}
                />
              </label>

              <button
                onClick={() => {
                  const waNum = boutique?.whatsappNumber || boutique?.telephone;
                  const cleanWaNum = waNum ? waNum.replace(/[^0-9]/g, "") : "";
                  if (!cleanWaNum) {
                    showToast("Numéro WhatsApp de la boutique non configuré.", "error");
                    clearCart();
                    navigate(`/confirmation/${paymentModalData.order.id}`);
                    return;
                  }

                  const orderNumber = "COM-B" + String(paymentModalData.order.id).padStart(3, "0");
                  const message = formatWhatsAppOrderMessage({
                    boutique, user, cart, subtotal, fraisLivraison, total, orderNumber, form: { ...form, moyenPaiement: paymentModalData.moyenPaiement }
                  });

                  window.open(`https://wa.me/${cleanWaNum}?text=${encodeURIComponent(message)}`, "_blank");
                  clearCart();
                  navigate(`/confirmation/${paymentModalData.order.id}`);
                }}
                style={{ width: "100%", padding: 14, background: "#25D366", color: "#fff", border: "none", borderRadius: 8, fontWeight: 700, fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                <MessageCircle size={18} /> Envoyer la capture sur WhatsApp
              </button>

              <button
                onClick={() => {
                  clearCart();
                  navigate(`/confirmation/${paymentModalData.order.id}`);
                }}
                style={{ width: "100%", padding: 14, background: "transparent", color: "var(--muted)", border: "1px solid var(--line)", borderRadius: 8, fontWeight: 600, fontSize: 14, cursor: "pointer" }}
              >
                Je le ferai plus tard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
