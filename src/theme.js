/* ─── Magic UI Inspired Theme ─── */
export const theme = {
  bg: "#030014",
  bgGrad: "linear-gradient(135deg, #030014 0%, #0a0520 50%, #0f0a2e 100%)",
  card: "rgba(15,10,40,0.6)",
  cardGlass: "rgba(255,255,255,0.03)",
  cardBorder: "rgba(139,92,246,0.15)",
  cardHover: "rgba(139,92,246,0.08)",
  accent: "#8b5cf6",
  accentLight: "#a78bfa",
  accentGlow: "rgba(139,92,246,0.3)",
  accentGrad: "linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)",
  red: "#ef4444",
  green: "#22c55e",
  gold: "#f59e0b",
  blue: "#3b82f6",
  cyan: "#06b6d4",
  text: "#e2e8f0",
  textDim: "#64748b",
  textMuted: "#475569",
  danger: "#dc2626",
  surface: "rgba(15,10,40,0.8)",
  border: "rgba(139,92,246,0.1)",
};

export const css = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Noto+Sans+KR:wght@400;500;700;900&display=swap');
  * { margin:0; padding:0; box-sizing:border-box; }
  body { background:${theme.bg}; color:${theme.text}; font-family:'Inter','Noto Sans KR',sans-serif; min-height:100vh; overflow-x:hidden; }
  body::before { content:''; position:fixed; inset:0; background:
    radial-gradient(ellipse 80% 50% at 50% -20%, rgba(139,92,246,0.15), transparent),
    radial-gradient(ellipse 60% 40% at 80% 50%, rgba(59,130,246,0.06), transparent),
    radial-gradient(ellipse 60% 40% at 20% 80%, rgba(139,92,246,0.08), transparent);
    pointer-events:none; z-index:0; }
  #root { position:relative; z-index:1; }
  ::-webkit-scrollbar { width:5px; }
  ::-webkit-scrollbar-track { background:transparent; }
  ::-webkit-scrollbar-thumb { background:rgba(139,92,246,0.3); border-radius:3px; }
  @keyframes fadeIn { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
  @keyframes float { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }
  @keyframes shake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-4px)} 75%{transform:translateX(4px)} }
  @keyframes slideIn { from{transform:translateX(100%);opacity:0} to{transform:translateX(0);opacity:1} }
  @keyframes glow { 0%,100%{box-shadow:0 0 8px ${theme.accentGlow}} 50%{box-shadow:0 0 24px ${theme.accentGlow},0 0 48px rgba(139,92,246,0.15)} }
  @keyframes camPulse { 0%,100%{box-shadow:0 0 4px rgba(34,197,94,0.4)} 50%{box-shadow:0 0 14px rgba(34,197,94,0.7)} }
  @keyframes borderGlow {
    0%,100% { border-color: rgba(139,92,246,0.2); }
    50% { border-color: rgba(139,92,246,0.5); }
  }
  @keyframes shimmer {
    0% { background-position: -200% center; }
    100% { background-position: 200% center; }
  }
  @keyframes gradientShift {
    0% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
    100% { background-position: 0% 50%; }
  }
  .fade-in { animation: fadeIn 0.4s ease; }
  .float { animation: float 3s ease-in-out infinite; }
  .glow { animation: glow 2s ease-in-out infinite; }
  .shake { animation: shake 0.3s ease; }
  .cam-active { animation: camPulse 2s ease-in-out infinite; }
  .shimmer-text {
    background: linear-gradient(90deg, ${theme.text} 40%, ${theme.accentLight} 50%, ${theme.text} 60%);
    background-size: 200% auto;
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    animation: shimmer 3s linear infinite;
  }
  .glass { backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
  .grad-border { border: 1px solid transparent; background-clip: padding-box;
    box-shadow: inset 0 0 0 1px rgba(139,92,246,0.15); }
`;

/* FontAwesome icon helper */
export const FA = ({ icon, style, className = "" }) => (
  <i className={`${icon} ${className}`} style={{ ...style }} />
);
