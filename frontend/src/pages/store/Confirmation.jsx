import React, { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import { useParams, useNavigate } from "react-router-dom";
import { CheckCircle, ShoppingBag, ArrowRight, Package, Truck, MapPin, Store, Printer } from "lucide-react";
import api, { SLUG } from "../../api";
import { useAuth } from "../../context/AuthContext.jsx";
import ReceiptModal from "../../components/ReceiptModal.jsx";

import { formatPrice as fcfa } from "../../utils/currency.js";

const WAVE_LOGO = "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ2HroqloJ8NxLB2bTo1KCfBFIqqlRUfjS7lor42fv8dw&s=10";
const ORANGE_MONEY_LOGO = "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSkuwenMWEMEqLrjTBw59HU3cAqXn5JcznidoH8agbSKg&s=10";

export default function Confirmation() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { boutique } = useAuth();
  const [order, setOrder] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    
    const params = new URLSearchParams(window.location.search);
    const isCanceledParam = params.get("canceled") === "true";

    // Vérifier et valider le paiement uniquement si ce n'est pas un retour d'annulation
    const runVerification = async () => {
      if (!isCanceledParam) {
        try {
          await api.post(`/store/${SLUG}/orders/${id}/verify-payment`);
        } catch (e) {}
      } else {
        toast.error("Le paiement a été annulé. Vous pouvez réessayer depuis Mes Commandes.");
      }

      try {
        const res = await api.get(`/store/${SLUG}/orders/mine`);
        const found = res.data.find(o => String(o.id) === String(id));
        setOrder(found || null);
      } catch (e) {}
    };

    runVerification();
  }, [id]);

  const isPendingOnlinePayment = order && order.statut === "en_attente_paiement";
  const isPaidOnline = order && order.statutPaiement === "paye" && (order.moyenPaiement === "wave" || order.moyenPaiement === "orange");

  return (
    <div style={{ maxWidth: 640, margin: "40px auto", padding: "0 16px 60px", textAlign: "center", minHeight: "75vh" }}>
      {/* SUCCESS / PENDING ICON */}
      <div style={{
        width: 90, height: 90, borderRadius: "50%",
        background: isPendingOnlinePayment
          ? "linear-gradient(135deg, #F59E0B, #D97706)"
          : "linear-gradient(135deg, var(--forest), #3D8C5D)",
        display: "flex", alignItems: "center", justifyContent: "center",
        margin: "0 auto 24px",
        boxShadow: isPendingOnlinePayment
          ? "0 8px 24px rgba(217,119,6,0.25)"
          : "0 8px 24px rgba(34,75,53,0.25)",
        animation: "popIn 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)"
      }}>
        <CheckCircle size={44} color="#fff" strokeWidth={2.5} />
      </div>

      <h1 style={{ fontFamily: "var(--font-heading)", fontSize: 32, color: "var(--forest-dark)", margin: "0 0 10px" }}>
        {isPendingOnlinePayment ? "Paiement en attente de confirmation" : "Commande confirmée !"}
      </h1>

      {isPendingOnlinePayment && (
        <div style={{
          background: "#FFFBEB", border: "1.5px solid #FCD34D", color: "#92400E",
          padding: "12px 18px", borderRadius: 16, marginBottom: 18, fontSize: 13.5, fontWeight: 600
        }}>
          Si vous venez de finaliser votre paiement Wave / Orange Money, la confirmation arrive sous quelques secondes. Vous pouvez vérifier ou reprendre le paiement depuis <strong>Mes commandes</strong>.
        </div>
      )}

      {isPaidOnline && (
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 10,
          background: "#F0FDF4", border: "1.5px solid #86EFAC",
          padding: "8px 18px", borderRadius: 30, marginBottom: 18,
          boxShadow: "0 2px 8px rgba(34,197,94,0.12)"
        }}>
          <img
            src={order.moyenPaiement === "orange" ? ORANGE_MONEY_LOGO : WAVE_LOGO}
            alt={order.moyenPaiement}
            style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "contain", background: "#fff" }}
          />
          <span style={{ fontSize: 13.5, fontWeight: 800, color: "#15803D" }}>
            Paiement reçu avec succès par {order.moyenPaiement === "orange" ? "Orange Money" : "Wave"}
          </span>
        </div>
      )}

      {order && (
        <div style={{ marginBottom: 22 }}>
          <button
            type="button"
            onClick={() => setShowReceipt(true)}
            style={{
              background: "linear-gradient(135deg, #18181B, #27272A)",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.15)",
              borderRadius: 14,
              padding: "10px 22px",
              fontWeight: 800,
              fontSize: 13.5,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(0,0,0,0.25)"
            }}
          >
            <Printer size={16} /> Voir mon ticket de caisse imprimé
          </button>
        </div>
      )}
      {/* BARRE DE PROGRESSION DU PROCESSUS DE COMMANDE */}
      <div style={{ background: "#fff", border: "1px solid var(--line)", borderRadius: 20, padding: "20px 24px", marginBottom: 28, boxShadow: "0 2px 12px rgba(34,75,53,0.06)", textAlign: "left" }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: "var(--forest-dark)", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
          <Truck size={18} color="var(--forest)" />
          <span>Processus & Suivi de votre commande</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", position: "relative" }}>
          {(order?.modeLivraison === "domicile" ? [
            { step: 1, label: "Reçue", active: true },
            { step: 2, label: "Validée", active: ["validee", "en_livraison", "livree"].includes(order?.statut) },
            { step: 3, label: "En livraison", active: ["en_livraison", "livree"].includes(order?.statut) },
            { step: 4, label: "Livrée", active: order?.statut === "livree" }
          ] : [
            { step: 1, label: "Reçue", active: true },
            { step: 2, label: "Validée", active: ["validee", "pret_retrait", "recuperee"].includes(order?.statut) },
            { step: 3, label: "Prête à récupérer", active: ["pret_retrait", "recuperee"].includes(order?.statut) },
            { step: 4, label: "Récupérée", active: order?.statut === "recuperee" }
          ]).map((st, idx, arr) => (
            <div key={st.step} style={{ display: "flex", flexDirection: "column", alignItems: "center", flex: 1, position: "relative", zIndex: 1 }}>
              {idx > 0 && (
                <div style={{
                  position: "absolute", left: "-50%", top: 15, width: "100%", height: 3,
                  background: st.active ? "var(--forest)" : "var(--line)", zIndex: -1
                }} />
              )}
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                background: st.active ? "var(--forest)" : "#fff",
                border: st.active ? "2px solid var(--forest)" : "2px solid var(--line)",
                color: st.active ? "#fff" : "var(--muted)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 800, fontSize: 13, boxShadow: st.active ? "0 2px 8px rgba(34,75,53,0.2)" : "none"
              }}>
                {st.active ? <CheckCircle size={16} /> : st.step}
              </div>
              <span style={{ fontSize: 11, fontWeight: st.active ? 700 : 500, color: st.active ? "var(--forest-dark)" : "var(--muted)", marginTop: 6, textAlign: "center" }}>
                {st.label}
              </span>
            </div>
          ))}
        </div>
      </div>


      {/* ORDER SUMMARY */}

      {order && (
        <div style={{ background: "#fff", border: "1px solid var(--line)", borderRadius: 20, overflow: "hidden", marginBottom: 24, boxShadow: "var(--shadow-md)", textAlign: "left" }}>
          <div style={{ padding: "16px 20px", background: "var(--paper)", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 10 }}>
            <ShoppingBag size={16} color="var(--forest)" />
            <span style={{ fontWeight: 700, fontSize: 14, color: "var(--forest-dark)" }}>Récapitulatif de la commande</span>
          </div>

          {order.items?.map(it => (
            <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 20px", borderBottom: "1px solid var(--line)" }}>
              <img src={it.product?.imageUrl || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=80&q=80"} alt="" style={{ width: 46, height: 46, borderRadius: 8, objectFit: "cover", border: "1px solid var(--line)" }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{it.product?.nom}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>× {it.quantite} · {fcfa(it.prixUnitaire)} / unité</div>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{fcfa(it.prixUnitaire * it.quantite)}</div>
            </div>
          ))}

          <div style={{ padding: "14px 20px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>Sous-total</span>
              <span style={{ fontWeight: 600 }}>{fcfa(order.sousTotal)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 13, color: "var(--muted)" }}>Livraison</span>
              <span style={{ fontWeight: 600, color: order.fraisLivraison === 0 ? "var(--forest)" : "var(--ink)" }}>
                {order.fraisLivraison === 0 ? "Gratuite" : fcfa(order.fraisLivraison)}
              </span>
            </div>
            {Number(order.fraisPaiement) > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: "var(--muted)" }}>Frais de transaction ({order.moyenPaiement === "wave" ? "Wave" : "Orange Money"})</span>
                <span style={{ fontWeight: 600, color: "#1D4ED8" }}>+{fcfa(order.fraisPaiement, order.devise)}</span>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", background: "var(--forest-light)", borderRadius: 10, padding: "12px 14px" }}>
              <span style={{ fontWeight: 700, color: "var(--forest-dark)" }}>Total</span>
              <span style={{ fontWeight: 900, fontSize: 18, color: "var(--forest-dark)" }}>{fcfa(order.total)}</span>
            </div>
          </div>

          <div style={{ padding: "14px 20px", borderTop: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 10, background: "var(--paper)" }}>
            {order.modeLivraison === "domicile" ? <Truck size={16} color="var(--forest)" /> : <Store size={16} color="var(--forest)" />}
            <span style={{ fontSize: 13, color: "var(--muted)" }}>
              {order.modeLivraison === "domicile"
                ? `Livraison à : ${order.adresseLivraison || "Adresse non spécifiée"}`
                : `Retrait en boutique (Point de retrait : ${boutique?.adresse || "Adresse principale de la boutique"})`}
            </span>
          </div>
        </div>
      )}

      {/* NEXT STEP */}
      <div style={{ background: "var(--forest-light)", borderRadius: 16, padding: "18px 20px", marginBottom: 24, textAlign: "left", display: "flex", gap: 14, alignItems: "flex-start" }}>
        <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--forest)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 2 }}>
          <CheckCircle size={18} color="#fff" />
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, color: "var(--forest-dark)", marginBottom: 4 }}>Prochaine étape</div>
          <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
            Votre commande est en cours de traitement. Vous pouvez suivre son évolution en temps réel depuis la page "Mes commandes".
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 12 }}>
        <button onClick={() => navigate("/catalogue")} style={{ flex: 1, padding: "12px 20px", borderRadius: 14, border: "1.5px solid var(--line)", background: "#fff", fontWeight: 600, fontSize: 14, cursor: "pointer", color: "var(--ink)" }}>
          Continuer mes achats
        </button>
        <button className="bs-btn-primary" style={{ flex: 1, padding: "12px 20px", borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }} onClick={() => navigate("/mes-commandes")}>
          Suivre ma commande <ArrowRight size={16} />
        </button>
      </div>

      {showReceipt && order && (
        <ReceiptModal
          order={order}
          boutique={boutique}
          onClose={() => setShowReceipt(false)}
          autoAnimate={true}
        />
      )}
    </div>
  );
}
