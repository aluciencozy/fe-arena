export function Knight({ side }: { side: "left" | "right" }) {
  const left = side === "left";
  const bright = left ? "#ffda72" : "#b9baff";
  const mid = left ? "#e99133" : "#806afa";
  const dark = left ? "#954327" : "#49357e";
  return (
    <svg className="knight" width="100%" viewBox="0 0 40 36" shapeRendering="crispEdges" aria-hidden="true">
      <g transform={left ? undefined : "translate(40 0) scale(-1 1)"}>
        {/* Plume and cloak */}
        <path fill={dark} d="M18 10V6H12v2H9v3H5v2H1v-2h2V8h2V5h3V3h9v2h3v5zM13 18h7v14H9v-2H2v-3h3v-2h3v-4h5z"/>
        <path fill={mid} d="M4 10V6h2V4h2V2h9v2h2v3h-3V5h-5v2H8v3zM12 19h5v4h-3v3h-3v2H4v-1h3v-3h3v-3h2z"/>
        <path fill={bright} d="M7 4V2h2V1h7v2h-6v1zM10 21h4v2h-4z"/>
        {/* Boots, cuirass and helmet */}
        <path fill="#090b18" d="M11 20h15v8h-2v2h3v2h2v3h-9v-4h-3v4H8v-4h3zM10 10h3V8h3V6h6v2h3v2h2v9h-2v2H12v-2h-2z"/>
        <path fill="#545776" d="M12 23h11v5H13zM12 29h4v4h-6v-1h2zM21 29h2v2h3v2h-5zM11 11h3V9h10v2h2v7h-2v2H13v-2h-2z"/>
        <path fill="#a0afcb" d="M14 10h2V8h6v1h2v2h2v2H14v4h-2v-6h2zM17 16h9v3h-2v1h-7zM17 23h5v4h-5zM13 29h3v2h-3zM21 29h2v2h-2z"/>
        <path fill="#eff2ff" d="M19 9h4v2h2v2h-4v-2h-2zM18 16h8v1h-8zM19 23h4v2h-4z"/>
        <path fill="#101226" d="M16 13h11v3H16zM20 18h1v2h-1zM23 18h1v2h-1z"/>
        <path fill={bright} d="M19 14h2v1h-2zM24 14h2v1h-2zM16 7h5v2h-5zM12 20h13v2H12zM17 27h5v2h-5z"/>
        {/* Sword and shield */}
        <path fill="#a0afcb" d="M25 22h2v-3h2v-3h2v-3h2v-3h2V7h3v6h-2v3h-2v3h-2v3h-2v3h-5z"/>
        <path fill="#fff6de" d="M26 22h1v-3h2v-3h2v-3h2v-3h2V7h3v2h-2v3h-2v3h-2v3h-2v3h-2v2h-2z"/>
        <path fill={mid} d="M24 20h2v2h3v2h3v2h-4v-1h-2v3h-3v-3h2v-2h-1z"/>
        <path fill={bright} d="M9 21h9v8h-2v2h-2v1h-2v-1h-2v-2H8v-8zM25 21h2v2h-2zM28 23h2v2h-2z"/>
        <path fill={dark} d="M10 23h6v5h-2v2h-2v-2h-2z"/>
        <path fill={bright} d="M12 23h2v2h1v1h-1v2h-2v-2h-1v-1h1z"/>
      </g>
    </svg>
  );
}
