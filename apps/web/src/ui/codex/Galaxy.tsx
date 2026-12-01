import { useEffect, useRef } from 'react';
import { PLANETS } from '@galactic/shared';

/**
 * Holographic galaxy: a slowly turning spiral of stars (projected in 3D on a 2D canvas — no WebGL, no models)
 * with the game's real planets orbiting the sun at their star-map distances. Tapping a planet opens its page.
 * Star count follows the graphics quality; it renders once (no animation) with reduced motion, and pauses while
 * the tab is hidden.
 */
export function Galaxy({ quality, onPlanet }: { quality: string; onPlanet: (id: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hits = useRef<{ id: string; x: number; y: number; r: number }[]>([]);
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d');
    if (!g) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const n = quality === 'low' ? 450 : quality === 'medium' ? 900 : 1500;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // Two-armed log spiral with scatter; colours shift from warm core to cyan/violet arms.
    const stars = Array.from({ length: n }, () => {
      const arm = rnd() < 0.5 ? 0 : Math.PI;
      const r = Math.pow(rnd(), 0.6);
      const a = arm + r * 5.2 + (rnd() - 0.5) * 0.7 * (1.2 - r);
      const s = (rnd() - 0.5) * 0.12 * (1 - r * 0.6);
      const hue = r < 0.18 ? 40 : rnd() < 0.5 ? 190 : 275;
      return { x: Math.cos(a) * r + s, z: Math.sin(a) * r + s, y: (rnd() - 0.5) * 0.06 * (1 - r), size: rnd() < 0.05 ? 1.8 : 0.9, hue, tw: rnd() * 6.28 };
    });
    const planets = Object.values(PLANETS).map((p, i) => ({ id: p.id, name: p.name, orbit: p.orbit, color: `#${p.mapColor.toString(16).padStart(6, '0')}`, phase: i * 2.4 + 0.3 }));
    const maxOrbit = Math.max(...planets.map((p) => p.orbit));
    const t0 = performance.now();
    let raf = 0, w = 0, h = 0, dpr = 1;
    const resize = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(cv);
    const draw = (now: number) => {
      const t = (now - t0) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, R = Math.min(w, h * 1.6) * 0.46, tilt = 0.42;
      const rot = reduce ? 0.4 : t * 0.03;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const proj = (x: number, y: number, z: number) => {
        const rx = x * cr - z * sr, rz = x * sr + z * cr;
        const py = y * Math.cos(tilt) - rz * Math.sin(tilt), pz = y * Math.sin(tilt) + rz * Math.cos(tilt);
        const k = 1 / (1.6 + pz * 0.6);
        return [cx + rx * R * k * 1.6, cy + py * R * k * 1.6, k] as const;
      };
      // Core glow.
      const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.45);
      core.addColorStop(0, 'rgba(255,220,170,0.55)'); core.addColorStop(0.35, 'rgba(160,110,255,0.16)'); core.addColorStop(1, 'rgba(10,10,30,0)');
      g.fillStyle = core; g.beginPath(); g.ellipse(cx, cy, R * 0.6, R * 0.6 * Math.cos(tilt) * 0.8, 0, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'lighter';
      for (const s of stars) {
        const [x, y, k] = proj(s.x, s.y, s.z);
        const a = 0.45 + 0.35 * Math.sin(t * 1.5 + s.tw);
        g.fillStyle = `hsla(${s.hue}, 90%, ${s.hue === 40 ? 80 : 72}%, ${a})`;
        const sz = s.size * k * 1.6;
        g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      }
      g.globalCompositeOperation = 'source-over';
      // Planet orbits around the sun (a hologram of the real star map).
      hits.current = [];
      const pr = (o: number) => (o / maxOrbit) * 0.9;
      g.strokeStyle = 'rgba(120,220,255,0.18)'; g.lineWidth = 1;
      for (const p of planets) {
        g.beginPath();
        for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; const [x, y] = proj(Math.cos(a) * pr(p.orbit), 0, Math.sin(a) * pr(p.orbit)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke();
      }
      for (const p of planets) {
        const a = p.phase + (reduce ? 0 : t * 0.25 / Math.sqrt(p.orbit));
        const [x, y, k] = proj(Math.cos(a) * pr(p.orbit), 0, Math.sin(a) * pr(p.orbit));
        const r = (p.id === 'helios' ? 3.5 : 6) * k * 1.6;
        const glow = g.createRadialGradient(x, y, 0, x, y, r * 3);
        glow.addColorStop(0, p.color); glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow; g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill();
        g.fillStyle = p.color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(220,245,255,0.85)'; g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center';
        g.fillText(p.name, x, y - r - 6);
        hits.current.push({ id: p.id, x, y, r: Math.max(16, r * 2) });
      }
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const vis = () => { if (!document.hidden && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); } };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, [quality]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    const h = hits.current.find((p) => Math.hypot(p.x - x, p.y - y) < p.r);
    if (h) onPlanet(h.id);
  };
  return <canvas ref={ref} className="cx-galaxy" onClick={click} aria-label="Holographic galaxy map: tap a planet to read about it" role="img" />;
}
