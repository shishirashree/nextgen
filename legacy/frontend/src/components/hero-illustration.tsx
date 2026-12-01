/** Hand-built SVG: thermal power plant → fly ash → road route → brick/cement plant, inside a circular flow. */
export function HeroIllustration() {
  return (
    <svg viewBox="0 0 560 460" className="h-auto w-full" role="img" aria-label="Illustration: a thermal power plant supplies fly ash by road to a brick and cement plant in a circular resource loop">
      <defs>
        <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M28 0H0V28" fill="none" stroke="#123C32" strokeOpacity=".06" />
        </pattern>
        <linearGradient id="ground" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#E9EFEB" />
          <stop offset="1" stopColor="#F7F9F6" />
        </linearGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" fill="#16A36A" />
        </marker>
      </defs>

      {/* map canvas */}
      <rect x="10" y="10" width="540" height="440" rx="28" fill="url(#ground)" />
      <rect x="10" y="10" width="540" height="440" rx="28" fill="url(#grid)" />
      {/* faint terrain / district outlines */}
      <path d="M40 120c60-30 120 10 180-12s90-60 160-40 110 40 150 22" fill="none" stroke="#123C32" strokeOpacity=".07" strokeWidth="2" />
      <path d="M30 360c70 20 140-30 220-10s120 60 200 30 70-30 80-40" fill="none" stroke="#123C32" strokeOpacity=".07" strokeWidth="2" />

      {/* circular economy loop */}
      <circle cx="280" cy="240" r="168" fill="none" stroke="#16A36A" strokeOpacity=".22" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round">
        <animateTransform attributeName="transform" type="rotate" from="0 280 240" to="360 280 240" dur="60s" repeatCount="indefinite" />
      </circle>
      <path d="M150 116a168 168 0 0 1 250 4" fill="none" stroke="#16A36A" strokeWidth="2.5" markerEnd="url(#arrow)" strokeLinecap="round" />
      <path d="M414 366a168 168 0 0 1-262 2" fill="none" stroke="#123C32" strokeOpacity=".5" strokeWidth="2.5" markerEnd="url(#arrow)" strokeLinecap="round" />

      {/* road route */}
      <path id="road" d="M150 300C210 300 220 230 290 228S370 280 420 268" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" />
      <path d="M150 300C210 300 220 230 290 228S370 280 420 268" fill="none" stroke="#123C32" strokeWidth="4" strokeLinecap="round" />
      <path d="M150 300C210 300 220 230 290 228S370 280 420 268" fill="none" stroke="#16A36A" strokeWidth="4" strokeLinecap="round" strokeDasharray="10 14">
        <animate attributeName="stroke-dashoffset" from="48" to="0" dur="1.6s" repeatCount="indefinite" />
      </path>

      {/* truck travelling along the route */}
      <g>
        <animateMotion dur="7s" repeatCount="indefinite" rotate="auto">
          <mpath href="#road" />
        </animateMotion>
        <g transform="translate(-14 -9)">
          <rect width="20" height="13" rx="2.5" fill="#16A36A" />
          <path d="M20 4h5l4 4v5h-9z" fill="#123C32" />
          <circle cx="6" cy="14" r="3" fill="#202A28" />
          <circle cx="23" cy="14" r="3" fill="#202A28" />
        </g>
      </g>

      {/* ---------------- Thermal power plant (left) ---------------- */}
      <g transform="translate(58 196)">
        <ellipse cx="80" cy="118" rx="96" ry="12" fill="#123C32" opacity=".08" />
        {/* cooling tower */}
        <path d="M18 116c6-30 6-56-2-82h52c-8 26-8 52-2 82z" fill="#DCE5E0" stroke="#123C32" strokeOpacity=".25" />
        <path d="M22 50h44" stroke="#123C32" strokeOpacity=".15" />
        {/* steam */}
        <g fill="#fff" opacity=".9">
          <circle cx="40" cy="22" r="12">
            <animate attributeName="cy" values="22;6;22" dur="6s" repeatCount="indefinite" />
            <animate attributeName="opacity" values=".9;.4;.9" dur="6s" repeatCount="indefinite" />
          </circle>
          <circle cx="56" cy="16" r="9">
            <animate attributeName="cy" values="16;0;16" dur="5s" repeatCount="indefinite" />
          </circle>
        </g>
        {/* boiler house */}
        <rect x="74" y="60" width="62" height="56" rx="4" fill="#123C32" />
        <rect x="82" y="72" width="10" height="10" rx="2" fill="#16A36A" opacity=".8" />
        <rect x="98" y="72" width="10" height="10" rx="2" fill="#16A36A" opacity=".5" />
        <rect x="114" y="72" width="10" height="10" rx="2" fill="#16A36A" opacity=".8" />
        <rect x="82" y="90" width="42" height="26" rx="2" fill="#184A3E" />
        {/* chimney */}
        <rect x="140" y="14" width="12" height="102" fill="#202A28" />
        <rect x="140" y="26" width="12" height="5" fill="#C2410C" opacity=".8" />
        {/* ash silo */}
        <rect x="160" y="70" width="26" height="46" rx="3" fill="#E9EFEB" stroke="#123C32" strokeOpacity=".3" />
        <path d="M160 70l13-12 13 12z" fill="#16A36A" />
      </g>
      {/* supplier pin + label */}
      <g transform="translate(150 300)">
        <circle r="9" fill="#16A36A" stroke="#fff" strokeWidth="3" />
      </g>
      <g transform="translate(36 336)">
        <rect width="150" height="54" rx="12" fill="#fff" stroke="#123C32" strokeOpacity=".08" />
        <text x="14" y="22" fontFamily="var(--font-manrope)" fontWeight="700" fontSize="13" fill="#202A28">Thermal power plant</text>
        <text x="14" y="40" fontFamily="var(--font-inter)" fontSize="11" fill="#5b6763">Fly ash · by-product</text>
      </g>

      {/* ---------------- Brick / cement plant (right) ---------------- */}
      <g transform="translate(372 150)">
        <ellipse cx="74" cy="122" rx="90" ry="12" fill="#123C32" opacity=".08" />
        {/* kiln building */}
        <path d="M8 120V62l34-18v18l34-18v18l34-18v76z" fill="#1F5A4B" />
        <rect x="18" y="84" width="14" height="12" rx="2" fill="#F7F9F6" opacity=".85" />
        <rect x="44" y="84" width="14" height="12" rx="2" fill="#F7F9F6" opacity=".85" />
        <rect x="70" y="84" width="14" height="12" rx="2" fill="#F7F9F6" opacity=".85" />
        {/* cement silo */}
        <rect x="114" y="30" width="24" height="90" rx="12" fill="#E9EFEB" stroke="#123C32" strokeOpacity=".3" />
        <rect x="118" y="20" width="16" height="14" rx="3" fill="#16A36A" />
        {/* brick stack */}
        <g fill="#C96B3F" stroke="#F7F9F6" strokeWidth="1.5">
          <rect x="-24" y="104" width="18" height="9" rx="1" />
          <rect x="-6" y="104" width="18" height="9" rx="1" />
          <rect x="-15" y="95" width="18" height="9" rx="1" />
          <rect x="-24" y="113" width="18" height="9" rx="1" />
          <rect x="-6" y="113" width="18" height="9" rx="1" />
        </g>
      </g>
      <g transform="translate(420 268)">
        <circle r="11" fill="#123C32" stroke="#fff" strokeWidth="3" />
        <path d="M-4 3V-1l4-3 4 3v4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinejoin="round" />
      </g>
      <g transform="translate(372 296)">
        <rect width="160" height="54" rx="12" fill="#fff" stroke="#123C32" strokeOpacity=".08" />
        <text x="14" y="22" fontFamily="var(--font-manrope)" fontWeight="700" fontSize="13" fill="#202A28">Brick &amp; cement plant</text>
        <text x="14" y="40" fontFamily="var(--font-inter)" fontSize="11" fill="#5b6763">Needs 500 t fly ash</text>
      </g>

      {/* other connected facilities */}
      {[
        [96, 96],
        [470, 92],
        [300, 404],
        [500, 390],
        [70, 250],
      ].map(([x, y], i) => (
        <g key={i}>
          <line x1={x} y1={y} x2="290" y2="228" stroke="#123C32" strokeOpacity=".1" strokeDasharray="3 5" />
          <circle cx={x} cy={y} r="6" fill="#fff" stroke="#16A36A" strokeWidth="2.5" />
        </g>
      ))}

      {/* match card */}
      <g transform="translate(206 44)">
        <rect width="168" height="92" rx="16" fill="#123C32" />
        <text x="16" y="26" fontFamily="var(--font-inter)" fontSize="10.5" fill="#fff" fillOpacity=".6" letterSpacing=".06em">MATCH SCORE</text>
        <text x="16" y="56" fontFamily="var(--font-manrope)" fontWeight="800" fontSize="28" fill="#fff">92</text>
        <text x="58" y="56" fontFamily="var(--font-inter)" fontSize="12" fill="#16A36A">/ 100</text>
        <rect x="16" y="68" width="136" height="6" rx="3" fill="#fff" fillOpacity=".12" />
        <rect x="16" y="68" width="125" height="6" rx="3" fill="#16A36A" />
      </g>
      <g transform="translate(232 176)">
        <rect width="124" height="34" rx="17" fill="#fff" stroke="#16A36A" strokeOpacity=".4" />
        <circle cx="18" cy="17" r="5" fill="#16A36A" />
        <text x="30" y="21.5" fontFamily="var(--font-inter)" fontWeight="600" fontSize="11.5" fill="#202A28">46 km by road</text>
      </g>
    </svg>
  );
}
