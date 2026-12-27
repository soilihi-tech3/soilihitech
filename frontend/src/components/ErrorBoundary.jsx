import React from "react";

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught React Error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: "36px 24px",
          textAlign: "center",
          fontFamily: "system-ui, -apple-system, sans-serif",
          maxWidth: "460px",
          margin: "80px auto",
          background: "var(--card, #FFFFFF)",
          color: "var(--ink, #0F172A)",
          borderRadius: "20px",
          boxShadow: "0 12px 32px rgba(15, 23, 42, 0.12)",
          border: "1px solid var(--line, #E2E8F0)"
        }}>
          <div style={{
            width: 52,
            height: 52,
            margin: "0 auto 14px",
            borderRadius: "50%",
            background: "var(--forest-light, #EBF3FE)",
            color: "var(--forest, #1E60D5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 22,
            fontWeight: 800
          }}>
            !
          </div>
          <h2 style={{ color: "var(--ink, #0F172A)", margin: "0 0 8px", fontSize: 20 }}>
            Page momentanément indisponible
          </h2>
          <p style={{ color: "var(--muted, #64748B)", fontSize: "14px", lineHeight: 1.5, margin: "0 0 20px" }}>
            Un léger incident de chargement s'est produit. Appuyez sur le bouton ci-dessous pour actualiser la page.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              onClick={() => window.location.reload()}
              style={{
                background: "var(--forest, #1E60D5)",
                color: "#FFFFFF",
                border: "none",
                padding: "11px 22px",
                borderRadius: "999px",
                fontWeight: 700,
                fontSize: "14px",
                cursor: "pointer"
              }}
            >
              Actualiser la page
            </button>
            <a
              href="/"
              style={{
                background: "var(--paper, #F8FAFC)",
                color: "var(--ink, #0F172A)",
                border: "1px solid var(--line, #E2E8F0)",
                padding: "11px 20px",
                borderRadius: "999px",
                fontWeight: 600,
                fontSize: "14px",
                textDecoration: "none"
              }}
            >
              Accueil
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
