import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Phone, Mail, Store, Facebook, Instagram, MessageCircle, Info, Package, Grid, Home as HomeIcon, Clock, ShieldCheck, Truck, CreditCard, RotateCcw, Plus, Minus, FileText } from "lucide-react";
import api, { SLUG } from "../api";

import { useAuth } from "../context/AuthContext.jsx";
import { MvolaLogo, WeroLogo, VisaLogo, MastercardLogo, PaypalLogo, VirementLogo, CashLogo } from "./PaymentLogos";

export default function Footer() {
  const { boutique: boutiqueContext } = useAuth();
  const [boutiqueLocal, setBoutiqueLocal] = useState(null);
  const [categories, setCategories] = useState([]);
  const [openFaqIdx, setOpenFaqIdx] = useState(null);

  const boutique = boutiqueContext || boutiqueLocal;

  useEffect(() => {
    if (!boutiqueContext) {
      api.get(`/store/${SLUG}`).then(res => setBoutiqueLocal(res.data)).catch(() => { });
    }
    api.get(`/store/${SLUG}/categories`).then(res => setCategories(res.data || [])).catch(() => { });
  }, [boutiqueContext]);

  const rawWaNum = boutique?.whatsappNumber || boutique?.telephone || "";
  const cleanWaNum = rawWaNum.replace(/[^0-9]/g, "");
  const storeName = boutique?.nom || "la boutique";
  const defaultHelpMsg = `Bonjour ${storeName}, je vous contacte pour...`;
  const whatsappUrl = cleanWaNum ? `https://wa.me/${cleanWaNum}?text=${encodeURIComponent(defaultHelpMsg)}` : null;
  const facebookUrl = boutique?.facebookUrl || "https://facebook.com";
  const instagramUrl = boutique?.instagramUrl || "https://instagram.com";
  const tiktokUrl = boutique?.tiktokUrl || "https://tiktok.com";
  const horaires = boutique?.horairesOuverture || "Tous les jours de 08h30 à 23h00";
  const faqItems = [
    {
      icon: Truck,
      iconBg: "#EFF6FF",
      iconColor: "#1D4ED8",
      q: "Livrez-vous partout au Sénégal et aux Comores ?",
      a: `Oui, nous livrons à domicile ainsi qu'en point de retrait selon votre zone. Vous pouvez choisir votre mode de réception et consulter les tarifs exacts directement lors de la validation de votre commande.`
    },
    {
      icon: CreditCard,
      iconBg: "#ECFDF5",
      iconColor: "#059669",
      q: "Puis-je payer à la livraison ou en ligne ?",
      a: `Oui ! Vous pouvez régler en espèces à la livraison (ou au retrait en boutique), ou payer en ligne en toute sécurité via MVola, Wave ou Orange Money avec reçu officiel immédiat.`
    },
    {
      icon: ShieldCheck,
      iconBg: "#EEF2FF",
      iconColor: "#4F46E5",
      q: "Les produits sont-ils garantis et authentiques ?",
      a: `Tous nos articles sont 100% neufs, authentiques et rigoureusement contrôlés avant l'expédition afin de vous garantir une qualité irréprochable.`
    },
    {
      icon: Clock,
      iconBg: "#FFF7ED",
      iconColor: "#EA580C",
      q: "Combien de temps prend la livraison ?",
      a: `Les commandes validées sont préparées rapidement et livrées généralement sous 24h à 48h selon votre quartier ou ville, avec suivi en temps réel par notification et e-mail.`
    },
    {
      icon: RotateCcw,
      iconBg: "#F0FDF4",
      iconColor: "#15803D",
      q: "Puis-je retourner ou échanger un produit ?",
      a: `Oui, en cas de défaut constaté ou d'erreur sur votre commande à la réception, contactez notre service client dès que possible avec votre reçu pour un échange ou une solution rapide.`
    },
    {
      icon: Phone,
      iconBg: "#F5F3FF",
      iconColor: "#7C3AED",
      q: "Comment vous contacter rapidement ?",
      a: `Notre équipe est disponible ${horaires} par téléphone au ${boutique?.telephone || "+269 388 79 99"}${boutique?.telephone2 ? ` / ${boutique.telephone2}` : ""}${boutique?.emailContact ? `, par e-mail à ${boutique.emailContact}` : ""} ou directement via le bouton WhatsApp en bas à droite.`
    }
  ];

  return (
    <>
      {/* ── SECTION QUESTIONS FRÉQUENTES (FAQ SANS EMOJIS, VRAIES ICÔNES) ── */}
      <section className="bs-faq-section" aria-label="Questions fréquentes">
        <div className="bs-faq-inner">
          <div className="bs-faq-header">
            <h2>Tout ce que vous devez savoir</h2>
            <p>Livraison · Paiement · Garantie · Retours</p>
          </div>

          <div className="bs-faq-list">
            {faqItems.map((item, idx) => {
              const IconComp = item.icon;
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={idx}
                  className={`bs-faq-item ${isOpen ? "is-open" : ""}`}
                >
                  <button
                    type="button"
                    className="bs-faq-trigger"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                  >
                    <span className="bs-faq-left">
                      <span
                        className="bs-faq-icon"
                        style={{ background: item.iconBg, color: item.iconColor }}
                      >
                        <IconComp size={18} strokeWidth={2.2} />
                      </span>
                      <span className="bs-faq-question">{item.q}</span>
                    </span>
                    <span className="bs-faq-toggle" aria-hidden="true">
                      {isOpen ? <Minus size={16} strokeWidth={2.6} /> : <Plus size={16} strokeWidth={2.6} />}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="bs-faq-answer">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <footer style={{ background: "var(--forest-dark)", color: "#F0F3EC", padding: "28px 24px 16px", marginTop: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 24, marginBottom: 20 }}>

          {/* COLONNE 1: À PROPOS & LOGO (SLIM) */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
              {boutique?.logoUrl ? (
                <img src={boutique.logoUrl} alt={boutique.nom} style={{ height: 34, borderRadius: 6, objectFit: "contain", background: "#fff", padding: 2 }} />
              ) : (
                <Store size={22} color="#A8BEB1" />
              )}
              <span style={{ fontSize: 18, fontWeight: 800, color: "#fff" }}>{boutique?.nom || ""}</span>
            </div>
            <p style={{
              color: "#A8BEB1",
              lineHeight: 1.5,
              fontSize: 12.5,
              margin: 0,
              maxWidth: 320,
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden"
            }}>
              {boutique?.aProposText || "Soilihitech — Votre référence pour les accessoires téléphoniques : chargeurs rapides GaN, câbles renforcés, glaces trempées 9D, coques antichoc et audio haute fidélité."}
            </p>
          </div>

          {/* COLONNE 2: NAVIGATION */}
          <div>
            <h4 style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 12, color: "#fff", fontWeight: 800 }}>Navigation</h4>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              <li><Link to="/" style={{ color: "#A8BEB1", textDecoration: "none", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}><HomeIcon size={14} /> Accueil</Link></li>
              <li><Link to="/catalogue" style={{ color: "#A8BEB1", textDecoration: "none", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}><Grid size={14} /> Tous nos produits</Link></li>
              <li><Link to="/demande-sur-mesure" style={{ color: "#A8BEB1", textDecoration: "none", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}><FileText size={14} /> Demande sur-mesure</Link></li>
              <li><Link to="/mes-commandes" style={{ color: "#A8BEB1", textDecoration: "none", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}><Package size={14} /> Suivi de mes commandes</Link></li>
            </ul>
          </div>

          {/* COLONNE 3: NOS BOUTIQUES & HORAIRES */}
          <div>
            <h4 style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 12, color: "#fff", fontWeight: 800 }}>Boutiques & Horaires</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8, color: "#A8BEB1", fontSize: 12.5 }}>
                <Clock size={16} style={{ color: "#A7F3D0", flexShrink: 0, marginTop: 1 }} />
                <div>
                  <div style={{ fontWeight: 700, color: "#fff", fontSize: 12 }}>Horaires d'ouverture :</div>
                  <div>{horaires}</div>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "flex-start", gap: 8, color: "#A8BEB1", fontSize: 12.5 }}>
                <MapPin size={16} style={{ color: "#A7F3D0", flexShrink: 0, marginTop: 1 }} />
                <div>
                  <div style={{ fontWeight: 700, color: "#fff", fontSize: 12 }}>Adresse principale :</div>
                  <div>{boutique?.adresse || "Adresse non renseignée"}</div>
                </div>
              </div>

              {boutique?.adresse2 && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8, color: "#A8BEB1", fontSize: 12.5 }}>
                  <MapPin size={16} style={{ color: "#A7F3D0", flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: "#fff", fontSize: 12 }}>Seconde adresse :</div>
                    <div>{boutique.adresse2}</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* COLONNE 4: NOUS CONTACTER & RÉSEAUX SOCIAUX */}
          <div>
            <h4 style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 12, color: "#fff", fontWeight: 800 }}>Nous Contacter</h4>
            <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px 0", display: "flex", flexDirection: "column", gap: 8 }}>
              <li style={{ display: "flex", alignItems: "center", gap: 8, color: "#A8BEB1", fontSize: 12.5 }}>
                <Phone size={15} style={{ color: "#A7F3D0", flexShrink: 0 }} />
                <div>
                  <span style={{ fontWeight: 700, color: "#fff" }}>Tél : {boutique?.telephone || "+33 1 23 45 67 89"}</span>
                  {boutique?.telephone2 && (
                    <span style={{ fontWeight: 700, color: "#fff", marginLeft: 8 }}>| {boutique.telephone2}</span>
                  )}
                </div>
              </li>
              {boutique?.emailContact && (
                <li style={{ display: "flex", alignItems: "center", gap: 8, color: "#A8BEB1", fontSize: 12.5 }}>
                  <Mail size={15} style={{ color: "#A7F3D0", flexShrink: 0 }} />
                  <span>{boutique.emailContact}</span>
                </li>
              )}
            </ul>

            {/* ICÔNES DE RÉSEAUX SOCIAUX DÉPLACÉES ICI */}
            <div>
              <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8, color: "#A8BEB1", fontWeight: 700, marginBottom: 8 }}>
                Suivez-nous :
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Facebook"
                  style={{ width: 32, height: 32, borderRadius: "50%", background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", transition: "all 0.2s" }}
                  onMouseEnter={e => e.currentTarget.style.background = "#1877F2"}
                  onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.1)"}
                >
                  <Facebook size={16} />
                </a>
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Instagram"
                  style={{ width: 32, height: 32, borderRadius: "50%", background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", transition: "all 0.2s" }}
                  onMouseEnter={e => e.currentTarget.style.background = "#E4405F"}
                  onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.1)"}
                >
                  <Instagram size={16} />
                </a>
                <a
                  href={tiktokUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="TikTok"
                  style={{ width: 32, height: 32, borderRadius: "50%", background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", transition: "all 0.2s" }}
                  onMouseEnter={e => e.currentTarget.style.background = "#000000"}
                  onMouseLeave={e => e.currentTarget.style.background = "rgba(255,255,255,0.1)"}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 1 1-5.2-1.74 2.89 2.89 0 0 1 2.31-1.42V8.9a6.34 6.34 0 0 0-5.46 6.31 6.34 6.34 0 1 0 11.8-3.41V9.5a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.0-0.93z" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* MOYENS DE PAIEMENT ACCEPTÉS (SLIM) */}
        <div style={{ maxWidth: 1280, margin: "0 auto 14px", borderTop: "1px solid rgba(255,255,255,0.1)", paddingTop: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: 0.8, color: "#7B9686", fontWeight: 800 }}>
              Paiement 100% Sécurisé & Modes de règlement acceptés :
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {/* MVola */}
              <div style={{ background: "#fff", padding: "4px 10px", borderRadius: 8, height: 34, display: "flex", alignItems: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }}>
                <MvolaLogo height={24} />
              </div>

              {/* Wave */}
              <div style={{ background: "#fff", padding: "4px 10px", borderRadius: 8, height: 34, display: "flex", alignItems: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }}>
                <img
                  src="https://c76c7bbc41.mjedge.net/wp-content/uploads/tc/2021/09/wave-senegal-mobile-money.png"
                  alt="Wave"
                  style={{ height: 26, width: "auto", objectFit: "contain", display: "block" }}
                />
              </div>

              {/* Orange Money */}
              <div style={{ background: "#fff", padding: "4px 10px", borderRadius: 8, height: 34, display: "flex", alignItems: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.12)" }}>
                <img
                  src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQkrAicxIR9LLsgx5rRy73wVReJI2YM3jWG49Kb-m3SyQ&s=10"
                  alt="Orange Money"
                  style={{ height: 26, width: "auto", objectFit: "contain", display: "block" }}
                />
              </div>

              {/* Visa / Cartes bancaires (désactivé temporairement — à réactiver plus tard)
              <div style={{ background: "#fff", padding: "3px 6px", borderRadius: 6, display: "flex", alignItems: "center", gap: 6, boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }}>
                <VisaLogo height={16} />
                <MastercardLogo height={16} />
              </div>
              */}
            </div>
          </div>
        </div>

        {/* BOTTOM BAR */}
        <div style={{ maxWidth: 1280, margin: "0 auto", borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 12, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", color: "#7B9686", fontSize: 12, gap: 10 }}>
          <div>© 2026 {boutique?.nom || "Marché Vert"}. Tous droits réservés.</div>
          <div style={{ display: "flex", gap: 16 }}>
            <span>Qualité & Authenticité Garanties</span>
          </div>
        </div>
      </footer>

      {/* ── BOUTON FLOTTANT WHATSAPP STYLE ASSISTANT IA QUI GLISSE ── */}
      {whatsappUrl && (
        <aside
          aria-label="Assistant WhatsApp"
          className="bs-wa-float-widget"
        >
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="bs-wa-pill-link"
            title="Discutez en direct avec nous sur WhatsApp"
          >
            <span className="bs-wa-status-dot"></span>
            <span className="bs-wa-label">
              <strong>Besoin d'aide ?</strong> Écrivez-nous
            </span>
            <div className="bs-wa-avatar-btn">
              <MessageCircle size={21} fill="#ffffff" color="#25D366" />
              <span className="bs-wa-pulse-ring"></span>
            </div>
          </a>
        </aside>
      )}
    </>
  );
}
