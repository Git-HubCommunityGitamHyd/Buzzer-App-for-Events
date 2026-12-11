// Background art for each stage theme, drawn in the 1920x1080 slide space and kept to the
// edges so it never sits under content. Returns SVG markup built only from constants and
// escaped event text, so it is safe to inject.
import type { Decor } from "@/lib/themes";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Deterministic pseudo-random numbers, so the art is identical on every render. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** The SVG markup for a theme's decoration. `title` and `org` are escaped here. */
export function decorSvg(kind: Decor, { title, org }: { title: string; org: string }): string {
  const r = rng(11);
  const svg = (inner: string) => `<svg class="deco" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">${inner}</svg>`;
  const ring = (cx: number, cy: number, rad: number, n: number, fn: (x: number, y: number, a: number) => string) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return fn(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, (a * 180) / Math.PI); }).join("");
  switch (kind) {
    case "contrib": {
      const block = (x0: number, y0: number, cols: number, rows: number, fade: (c: number, w: number) => number) => { let s = ""; for (let c = 0; c < cols; c++) for (let w = 0; w < rows; w++) {
        const e = fade(c, w); if (r() > e) continue; const lv = Math.min(4, Math.floor(r() * 5 * e + .3));
        s += `<rect x="${x0 + c * 24}" y="${y0 + w * 24}" width="19" height="19" rx="4" style="fill:var(--c${lv})"/>`; } return s; };
      return svg(block(1640, 860, 11, 8, (c, w) => (c / 11) * .6 + (w / 8) * .5));
    }
    case "dots": return svg(`<defs><pattern id="d" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="2" style="fill:var(--line)"/></pattern>
      <radialGradient id="m"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient><mask id="mk"><rect width="1920" height="1080" fill="url(#m)"/></mask></defs><rect width="1920" height="1080" fill="url(#d)" mask="url(#mk)"/>`);
    case "stars": { let s = ""; for (let i = 0; i < 160; i++) s += `<circle cx="${r() * 1920}" cy="${r() * 760}" r="${r() < .08 ? 2.4 : 1.2}" fill="#fff" opacity="${(.25 + r() * .6).toFixed(2)}"/>`;
      return svg(s + `<defs><linearGradient id="ug"><stop offset="0" stop-color="#ff80c8"/><stop offset=".5" stop-color="#8b7bff"/><stop offset="1" stop-color="#ffb35c"/></linearGradient></defs><ellipse cx="960" cy="1250" rx="1300" ry="330" fill="none" stroke="url(#ug)" stroke-width="3" opacity=".8"/>`); }
    case "terminal": return svg(`<text x="60" y="1060" style="fill:var(--muted);font:22px var(--f-jetbrains)" opacity=".5">~/${esc(title.toLowerCase().replace(/\s+/g, "-"))} on main ✓</text><text x="1860" y="34" text-anchor="end" style="fill:var(--muted);font:20px var(--f-jetbrains)" opacity=".45">[1] buzzer-sse ● connected</text>`);
    case "confetti": { const P = ["#e2178a", "#f7941d", "#ffd23f", "#1ba1e2", "#3fb950", "#8a3f97"]; let s = `<line x1="92" y1="0" x2="92" y2="1080" stroke="#e2178a" stroke-width="2"/><line x1="1828" y1="0" x2="1828" y2="1080" stroke="#e2178a" stroke-width="2"/>`;
      for (let i = 0; i < 40; i++) { const e = i % 4, t = r(); const [x, y] = e === 0 ? [t * 1920, 6 + r() * 30] : e === 1 ? [t * 1920, 1040 + r() * 30] : e === 2 ? [14 + r() * 56, t * 1080] : [1846 + r() * 56, t * 1080]; const c = P[i % 6], k = (i * 7) % 5;
        s += k === 0 ? `<rect x="${x}" y="${y}" width="${14 + r() * 18}" height="${14 + r() * 18}" fill="${c}"/>` : k === 1 ? `<text x="${x}" y="${y + 20}" fill="${c}" font-size="30" font-family="monospace">×</text>` : k === 2 ? `<g fill="${c}">${[0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => `<circle cx="${x + a * 10}" cy="${y + b * 10}" r="2.2"/>`)).join("")}</g>` : k === 3 ? `<polyline points="${[0, 1, 2, 3, 4, 5].map((j) => `${x + j * 9},${y + (j % 2 ? 8 : 0)}`).join(" ")}" fill="none" stroke="${c}" stroke-width="2.5"/>` : `<text x="${x}" y="${y + 24}" fill="${c}" font-size="34" font-family="monospace">+</text>`; }
      return svg(s); }
    case "swiss": return svg(`<circle cx="1900" cy="-20" r="170" fill="#e3241b"/>${Array.from({ length: 11 }, (_, i) => `<line x1="${160 * (i + 1)}" y1="0" x2="${160 * (i + 1)}" y2="1080" stroke="#111" stroke-opacity=".06" stroke-width="2"/>`).join("")}<rect x="0" y="1048" width="1920" height="32" fill="#111"/><text x="40" y="1071" fill="#fafafa" style="font:800 20px var(--f-inter-tight);letter-spacing:.04em;text-transform:uppercase">${esc(title)}${org ? ` — ${esc(org)}` : ""}</text>`);
    case "brutal": return svg(`<g stroke="#000" stroke-width="6"><circle cx="1870" cy="20" r="80" fill="#ff5ca8"/><rect x="-30" y="960" width="150" height="150" fill="#3d7bff" transform="rotate(-8 45 1035)"/><path d="M1800 1080 l50 -100 l50 100 z" fill="#00c46a"/></g><g fill="#000">${Array.from({ length: 5 }, (_, i) => `<rect x="0" y="${8 + i * 16}" width="${100 - i * 16}" height="8"/>`).join("")}</g>`);
    case "blueprint": return svg(`<g fill="none" stroke="#d6e6ff" stroke-opacity=".5" stroke-width="2"><circle cx="1840" cy="80" r="70"/><circle cx="1840" cy="80" r="30" stroke-dasharray="8 8"/><line x1="1740" y1="80" x2="1920" y2="80"/><line x1="1840" y1="0" x2="1840" y2="180"/><line x1="40" y1="1056" x2="540" y2="1056"/><line x1="40" y1="1044" x2="40" y2="1068"/><line x1="540" y1="1044" x2="540" y2="1068"/></g><text x="290" y="1044" text-anchor="middle" style="fill:#d6e6ff;font:18px var(--f-plex-mono)" opacity=".7">1920 PX</text><text x="1880" y="1066" text-anchor="end" style="fill:#d6e6ff;font:18px var(--f-plex-mono)" opacity=".6">SHEET 1/1</text>`);
    case "synth": { let g = ""; for (let i = 0; i <= 24; i++) g += `<line x1="960" y1="975" x2="${((i / 24) * 1920 - 960) * 3 + 960}" y2="1080"/>`; for (let i = 1; i < 9; i++) { const y = 975 + Math.pow(i / 8, 1.9) * 105; g += `<line x1="0" y1="${y}" x2="1920" y2="${y}"/>`; }
      return svg(`<defs><linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb000"/><stop offset="1" stop-color="#ff3ea5"/></linearGradient><mask id="cut"><rect width="1920" height="1080" fill="#fff"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="0" y="${925 + i * 9}" width="1920" height="${4 + i * 2}" fill="#000"/>`).join("")}</mask></defs>
        <circle cx="960" cy="975" r="88" fill="url(#sun)" mask="url(#cut)" opacity=".85"/><rect x="0" y="975" width="1920" height="105" fill="#14061f"/><g stroke="#ff3ea5" stroke-opacity=".6" stroke-width="2">${g}</g>`); }
    case "aurora": return svg(`<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="120"/></filter></defs><g filter="url(#b)" opacity=".75"><ellipse cx="380" cy="180" rx="520" ry="240" fill="#14b8a6"/><ellipse cx="1560" cy="260" rx="480" ry="260" fill="#6366f1"/><ellipse cx="1100" cy="1040" rx="620" ry="220" fill="#f43f5e" opacity=".55"/></g>`);
    case "chalk": return svg(`<defs><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .07 0"/></filter></defs><rect width="1920" height="1080" filter="url(#n)"/>
        <g fill="none" stroke="#f2f5ee" stroke-opacity=".45" stroke-width="4" stroke-linecap="round"><path d="M40 70 q40 -40 80 0 t80 0 t80 0"/><path d="M1800 960 l40 40 m0 -40 l-40 40"/><path d="M1810 30 l14 30 l33 5 l-24 23 l6 33 l-29 -16 l-29 16 l6 -33 l-24 -23 l33 -5 z"/></g>
        <rect x="0" y="1060" width="1920" height="20" fill="#6b4f36"/><rect x="380" y="1048" width="90" height="12" rx="4" fill="#f2f5ee" opacity=".8"/>`);
    case "candy": { const P = ["#ff5fa2", "#7c5cff", "#00b89c", "#ffb020"]; let s = `<circle cx="1860" cy="40" r="170" fill="#ffd6e8"/><circle cx="60" cy="1040" r="200" fill="#e6ddff"/>`;
      for (let i = 0; i < 22; i++) { const e = i % 2, x = e ? 1700 + r() * 210 : r() * 230, y = e ? r() * 200 : 860 + r() * 210; s += `<rect x="${x}" y="${y}" width="34" height="11" rx="5.5" fill="${P[i % 4]}" transform="rotate(${(r() * 180) | 0} ${x + 17} ${y + 5})"/>`; }
      return svg(s); }
    case "marquee": { // light bulbs around the frame
      const bulbs: [number, number][] = []; for (let x = 36; x <= 1884; x += 56) bulbs.push([x, 22], [x, 1058]); for (let y = 78; y <= 1002; y += 56) bulbs.push([22, y], [1898, y]);
      return svg(`<defs><radialGradient id="bulb"><stop offset="0" stop-color="#fff8dc"/><stop offset=".45" stop-color="#ffd76a"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient></defs>
        ${bulbs.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 14 : 18}" fill="url(#bulb)" opacity="${i % 3 ? .75 : 1}"/>`).join("")}`); }
    case "pitch": return svg(`<defs><radialGradient id="fl"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
        <ellipse cx="120" cy="-40" rx="520" ry="300" fill="url(#fl)"/><ellipse cx="1800" cy="-40" rx="520" ry="300" fill="url(#fl)"/>
        <g fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="4"><rect x="40" y="40" width="1840" height="1000"/><line x1="960" y1="40" x2="960" y2="1040"/><circle cx="960" cy="540" r="170"/><rect x="40" y="300" width="230" height="480"/><rect x="1650" y="300" width="230" height="480"/></g>`);
    case "film": { let holes = ""; for (let x = 18; x < 1920; x += 44) holes += `<rect x="${x}" y="9" width="22" height="16" rx="3" fill="#0a0a0a"/><rect x="${x}" y="1055" width="22" height="16" rx="3" fill="#0a0a0a"/>`;
      return svg(`<rect width="1920" height="34" fill="#1c1c1c"/><rect y="1046" width="1920" height="34" fill="#1c1c1c"/>${holes}`); }
    case "library": return svg(`<g fill="none" stroke="#1b1b1f" stroke-opacity=".5"><rect x="28" y="28" width="1864" height="1024" stroke-width="2"/><rect x="38" y="38" width="1844" height="1004" stroke-width="1"/></g>
        <g style="font:40px var(--f-playfair)" fill="#b3261e" opacity=".85"><text x="18" y="50">❦</text><text x="1862" y="50">❦</text><text x="18" y="1074">❦</text><text x="1862" y="1074">❦</text></g>`);
    case "mandala": { const m = (cx: number, cy: number, sc: number) => `<g transform="translate(${cx} ${cy}) scale(${sc})" fill="none">
        ${ring(0, 0, 230, 16, (x, y, a) => `<ellipse cx="${x}" cy="${y}" rx="42" ry="16" transform="rotate(${a} ${x} ${y})" fill="#ff4f9a" opacity=".55"/>`)}
        ${ring(0, 0, 160, 12, (x, y, a) => `<ellipse cx="${x}" cy="${y}" rx="34" ry="14" transform="rotate(${a} ${x} ${y})" fill="#ffb300" opacity=".7"/>`)}
        ${ring(0, 0, 300, 40, (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="#18c3b0" opacity=".7"/>`)}
        <circle r="100" stroke="#ffb300" stroke-width="3" opacity=".6"/><circle r="60" fill="#ff4f9a" opacity=".5"/><circle r="22" fill="#ffb300"/></g>`;
      return svg(m(-60, -60, 1.15) + m(1980, 1140, 1.3)); }
    case "leaves": { const leaf = (x: number, y: number, a: number, s: number, c: string) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0 0 C60 -40 140 -40 200 0 C140 40 60 40 0 0 Z" fill="${c}"/><path d="M0 0 L190 0" stroke="#0c2219" stroke-opacity=".5" stroke-width="3"/></g>`;
      return svg([leaf(-40, 120, -20, 1.4, "#81b29a"), leaf(-20, 220, 10, 1.1, "#5f9a7d"), leaf(60, 30, -50, .9, "#a7c4a0"), leaf(1960, 980, 200, 1.4, "#81b29a"), leaf(1950, 870, 170, 1.1, "#5f9a7d"), leaf(1860, 1080, 230, .9, "#a7c4a0")].join("")); }
    case "vinyl": { const rec = (cx: number, cy: number, R: number, lab: string) => `<g><circle cx="${cx}" cy="${cy}" r="${R}" fill="#050505"/>${Array.from({ length: 16 }, (_, i) => `<circle cx="${cx}" cy="${cy}" r="${R * (0.38 + i * 0.038)}" fill="none" stroke="#1d1d1d" stroke-width="2"/>`).join("")}<circle cx="${cx}" cy="${cy}" r="${R * .3}" fill="${lab}"/><circle cx="${cx}" cy="${cy}" r="${R * .03}" fill="#121212"/></g>`;
      return svg(rec(1880, 1060, 300, "#ff4d2e") + rec(-50, -60, 150, "#f5d547")); }
    default: return "";
  }
}
