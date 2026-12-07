/** A looping office scene drawn as SVG and animated with CSS (see .il-* in globals.css): sharp at any size, a few KB, and it takes the company accent colour. */
export function HeroIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 420" className={className} role="img" aria-label="Animated illustration of an employee working at a desk">
      <defs>
        <linearGradient id="il-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.2" /><stop offset="1" stopColor="#fff" stopOpacity="0.06" /></linearGradient>
        <linearGradient id="il-shirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--brand)" /><stop offset="1" stopColor="var(--brand)" stopOpacity="0.55" /></linearGradient>
      </defs>

      <circle className="il-orbit" cx="200" cy="205" r="178" fill="none" stroke="#fff" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="2 12" strokeLinecap="round" />
      <ellipse className="il-glow" cx="200" cy="376" rx="160" ry="16" fill="#fff" fillOpacity="0.1" />

      {/* floating calendar: a tick draws itself again and again */}
      <g className="il-float" style={{ animationDelay: "0s" }}>
        <rect x="26" y="66" width="104" height="92" rx="16" fill="url(#il-card)" stroke="#fff" strokeOpacity="0.28" />
        <path d="M26 82a16 16 0 0 1 16-16h72a16 16 0 0 1 16 16v10H26z" fill="var(--brand)" />
        <rect x="46" y="58" width="6" height="14" rx="3" fill="#fff" /><rect x="104" y="58" width="6" height="14" rx="3" fill="#fff" />
        <rect x="42" y="104" width="72" height="6" rx="3" fill="#fff" fillOpacity="0.35" />
        <rect x="42" y="118" width="48" height="6" rx="3" fill="#fff" fillOpacity="0.2" />
        <circle cx="106" cy="134" r="12" fill="#34d399" fillOpacity="0.25" />
        <path className="il-tick" d="M100 134l5 5 9-10" fill="none" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
      </g>

      {/* floating payslip */}
      <g className="il-float" style={{ animationDelay: "-2s" }}>
        <rect x="276" y="52" width="102" height="100" rx="16" fill="url(#il-card)" stroke="#fff" strokeOpacity="0.28" />
        <rect x="292" y="68" width="40" height="7" rx="3.5" fill="#fff" fillOpacity="0.55" />
        <rect className="il-line" x="292" y="86" width="70" height="6" rx="3" fill="#fff" fillOpacity="0.28" />
        <rect className="il-line" style={{ animationDelay: "0.3s" }} x="292" y="99" width="54" height="6" rx="3" fill="#fff" fillOpacity="0.2" />
        <rect className="il-line" style={{ animationDelay: "0.6s" }} x="292" y="112" width="62" height="6" rx="3" fill="#fff" fillOpacity="0.2" />
        <g className="il-pill"><rect x="292" y="126" width="44" height="16" rx="8" fill="#fbbf24" fillOpacity="0.9" /><rect x="301" y="132" width="26" height="4" rx="2" fill="#7c4a03" /></g>
      </g>

      {/* notification bell */}
      <g transform="translate(200 62)">
        <circle r="26" fill="url(#il-card)" stroke="#fff" strokeOpacity="0.28" />
        <g className="il-bell"><path d="M-9 7h18c-4-3-4-8-4-13a5 5 0 0 0-10 0c0 5 0 10-4 13z" fill="#fff" /><circle cy="11" r="2.6" fill="#fff" /></g>
        <circle className="il-ping" cx="10" cy="-12" r="6" fill="#f87171" />
      </g>

      {/* desk */}
      <rect x="56" y="292" width="288" height="14" rx="7" fill="#fff" fillOpacity="0.2" />
      <rect x="92" y="306" width="10" height="68" rx="5" fill="#fff" fillOpacity="0.13" /><rect x="298" y="306" width="10" height="68" rx="5" fill="#fff" fillOpacity="0.13" />

      {/* person */}
      <g className="il-head">
        <rect x="158" y="176" width="84" height="64" rx="30" fill="url(#il-shirt)" />
        <rect x="190" y="160" width="20" height="22" rx="8" fill="#f5c9a0" />
        <circle cx="200" cy="146" r="24" fill="#fbd8b4" />
        <path d="M176 146c-2-22 14-34 30-30 14 3 20 16 18 30-6-10-14-14-24-14-10 0-18 6-24 14z" fill="#1e1b4b" />
        <circle className="il-blink" cx="191" cy="150" r="2.4" fill="#1e1b4b" /><circle className="il-blink" cx="209" cy="150" r="2.4" fill="#1e1b4b" />
        <path d="M193 160q7 6 14 0" fill="none" stroke="#9a3412" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* laptop with a live dashboard */}
      <rect x="146" y="196" width="108" height="88" rx="8" fill="#0b1020" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.5" />
      <rect x="156" y="206" width="30" height="5" rx="2.5" fill="#fff" fillOpacity="0.5" />
      <circle cx="238" cy="210" r="8" fill="#34d399" fillOpacity="0.2" /><path className="il-tick" d="M234 210l3 3 6-7" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} className="il-bar" style={{ animationDelay: `${i * 0.25}s` }} x={158 + i * 18} y={228} width="11" height={44 - i * 5} rx="3" fill={i % 2 ? "#fff" : "var(--brand)"} fillOpacity={i % 2 ? 0.55 : 1} />
      ))}
      <rect x="132" y="284" width="136" height="9" rx="4.5" fill="#e2e8f0" fillOpacity="0.9" />
      <ellipse className="il-type" cx="182" cy="290" rx="9" ry="5" fill="#fbd8b4" /><ellipse className="il-type" style={{ animationDelay: "0.18s" }} cx="218" cy="290" rx="9" ry="5" fill="#fbd8b4" />

      {/* coffee with steam */}
      <rect x="300" y="262" width="26" height="30" rx="5" fill="#fff" fillOpacity="0.92" /><path d="M326 270h5a5 5 0 0 1 0 12h-5" fill="none" stroke="#fff" strokeOpacity="0.92" strokeWidth="3" />
      {[0, 1, 2].map((i) => (<path key={i} className="il-steam" style={{ animationDelay: `${i * 0.6}s` }} d={`M${307 + i * 6} 256q-4-6 0-12t0-10`} fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />))}

      {/* plant */}
      <g className="il-plant"><ellipse cx="86" cy="244" rx="6" ry="20" fill="#34d399" transform="rotate(-18 86 262)" /><ellipse cx="98" cy="240" rx="6" ry="22" fill="#10b981" /><ellipse cx="110" cy="246" rx="6" ry="18" fill="#34d399" transform="rotate(20 110 262)" /></g>
      <rect x="82" y="262" width="34" height="30" rx="6" fill="#f59e0b" />

      {/* twinkles */}
      {[[60, 200], [350, 210], [332, 24], [150, 30], [370, 130]].map(([x, y], i) => (
        <path key={i} className="il-twinkle" style={{ animationDelay: `${i * 0.5}s` }} d={`M${x} ${y - 7}l2 5 5 2-5 2-2 5-2-5-5-2 5-2z`} fill="#fff" />
      ))}
    </svg>
  );
}
