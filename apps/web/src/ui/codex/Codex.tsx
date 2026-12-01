import { Fragment, useEffect, useRef, useState } from 'react';
import { PLANETS } from '@galactic/shared';
import { textureDataUrl } from '../../game/blockTextures';
import { ItemIcon } from '../ItemIcon';
import { Galaxy } from './Galaxy';
import { CATEGORIES, ENTRIES, GLOSSARY, GUIDE_IDS, entry, inCategory, searchCodex, type Art as ArtDef, type Block, type CatId, type Entry } from './data';
import { codexStore, useCodex } from './store';

type View = { k: 'home' } | { k: 'cat'; cat: CatId } | { k: 'entry'; id: string } | { k: 'search'; q: string } | { k: 'saved' };

/** The Galactic Codex: encyclopedia, story and beginner guide. Opened from the title screen. */
export default function Codex({ onClose, quality }: { onClose: () => void; quality: string }) {
  const st = useCodex();
  const [stack, setStack] = useState<View[]>([{ k: 'home' }]);
  const [q, setQ] = useState('');
  const view = stack[stack.length - 1];
  const scroller = useRef<HTMLDivElement>(null);
  const go = (v: View) => setStack((s) => [...s, v]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const home = () => { setStack([{ k: 'home' }]); setQ(''); };
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [stack]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') { if (stack.length > 1) back(); else onClose(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => { codexStore.seenIntro(); }, []);

  const total = ENTRIES.length;
  const guideDone = GUIDE_IDS.filter((id) => st.guide.includes(id)).length;
  const readPct = Math.round((st.read.filter((id) => entry(id)).length / total) * 100);
  const lite = quality === 'low';

  const search = (value: string) => {
    setQ(value);
    if (value.trim()) setStack((s) => (s[s.length - 1].k === 'search' ? [...s.slice(0, -1), { k: 'search', q: value }] : [...s, { k: 'search', q: value }]));
    else if (view.k === 'search') back();
  };

  return (
    <div className={`codex ${lite ? 'cx-lite' : ''}`} role="dialog" aria-label="The Galactic Codex">
      <div className="cx-bg" aria-hidden><i /><i /><i /></div>
      <header className="cx-top">
        <button className="cx-icon" onClick={stack.length > 1 ? back : onClose} aria-label={stack.length > 1 ? 'Back' : 'Close the Codex'}>{stack.length > 1 ? '‹' : '✕'}</button>
        <button className="cx-brand" onClick={home} aria-label="Codex home"><span>THE</span> GALACTIC CODEX</button>
        <label className="cx-search">
          <span aria-hidden>⌕</span>
          <input type="search" placeholder="Search the Codex…" value={q} onChange={(e) => search(e.target.value)} aria-label="Search the Codex" />
        </label>
        <button className="cx-icon" onClick={() => go({ k: 'saved' })} aria-label={`Bookmarks (${st.bookmarks.length})`} title="Bookmarks">★{st.bookmarks.length ? <small>{st.bookmarks.length}</small> : null}</button>
      </header>
      <div className="cx-scroll" ref={scroller}>
        {view.k === 'home' && <Home quality={quality} readPct={readPct} guideDone={guideDone} go={go} />}
        {view.k === 'cat' && <CategoryView cat={view.cat} go={go} />}
        {view.k === 'entry' && <EntryView id={view.id} go={go} replace={(v) => setStack((s) => [...s.slice(0, -1), v])} />}
        {view.k === 'search' && <EntryList title={`Results for “${view.q}”`} items={searchCodex(view.q)} go={go} empty="Nothing found. Try another word — e.g. “saber”, “night”, “fish”." />}
        {view.k === 'saved' && <EntryList title="Bookmarks" items={st.bookmarks.map(entry).filter((e): e is Entry => !!e)} go={go} empty="No bookmarks yet. Tap ☆ on any page to save it here." />}
      </div>
    </div>
  );
}

// ───────────────────────── home ─────────────────────────
function Home({ quality, readPct, guideDone, go }: { quality: string; readPct: number; guideDone: number; go: (v: View) => void }) {
  const st = useCodex();
  const nextGuide = GUIDE_IDS.find((id) => !st.guide.includes(id)) ?? GUIDE_IDS[0];
  const last = st.last ? entry(st.last) : null;
  return (
    <div className="cx-home">
      <section className="cx-hero">
        <Galaxy quality={quality} onPlanet={(id) => go({ k: 'entry', id: `p-${id}` })} />
        <div className="cx-hero-text">
          <h1 className="cx-title"><span>THE</span>GALACTIC CODEX</h1>
          <p>Everything an explorer needs to know — the worlds, the creatures, the machines, and how to survive among them.</p>
          <div className="cx-progress" aria-label="Your Codex progress">
            <Ring value={guideDone / GUIDE_IDS.length} label={`${guideDone}/${GUIDE_IDS.length}`} caption="Beginner guide" />
            <Ring value={readPct / 100} label={`${readPct}%`} caption="Codex read" />
          </div>
        </div>
      </section>
      <button className="cx-start" onClick={() => go({ k: 'entry', id: nextGuide })}>
        <span className="cx-start-tag">START HERE</span>
        <b>{guideDone === 0 ? 'New to the galaxy? Begin the beginner’s guide' : guideDone === GUIDE_IDS.length ? 'Guide complete — revisit any step' : `Continue the guide: ${entry(nextGuide)?.title}`}</b>
        <span className="cx-start-bar"><i style={{ width: `${(guideDone / GUIDE_IDS.length) * 100}%` }} /></span>
      </button>
      {last && last.cat !== 'start' && (
        <button className="cx-continue" onClick={() => go({ k: 'entry', id: last.id })}>Continue reading: <b>{last.title}</b> ›</button>
      )}
      <div className="cx-cards">
        {CATEGORIES.map((c) => {
          const list = inCategory(c.id);
          const read = list.filter((e) => st.read.includes(e.id)).length;
          return (
            <button key={c.id} className={`cx-card ${c.id === 'start' ? 'featured' : ''}`} style={{ '--hue': c.hue } as React.CSSProperties} onClick={() => go({ k: 'cat', cat: c.id })}>
              <div className="cx-card-art"><Art art={c.art} /></div>
              <div className="cx-card-text">
                <b>{c.title}</b>
                <span>{c.blurb}</span>
                <small>{read}/{list.length} read</small>
              </div>
            </button>
          );
        })}
      </div>
      <p className="cx-foot">Codex progress is saved on this device. Pages marked <span className="cx-badge planned">Planned</span> describe things that are not in the game yet.</p>
    </div>
  );
}

function Ring({ value, label, caption }: { value: number; label: string; caption: string }) {
  const c = 2 * Math.PI * 26;
  return (
    <div className="cx-ring" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={caption}>
      <svg viewBox="0 0 64 64" aria-hidden><circle cx="32" cy="32" r="26" className="track" /><circle cx="32" cy="32" r="26" className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - value)} /></svg>
      <b>{label}</b><small>{caption}</small>
    </div>
  );
}

// ───────────────────────── lists ─────────────────────────
const FILTERS: Partial<Record<CatId, [string, (e: Entry) => boolean][]>> = {
  creatures: [['Peaceful', (e) => e.tags?.includes('peaceful') ?? false], ['Hostile', (e) => e.tags?.includes('hostile') ?? false], ['Swimmers', (e) => e.tags?.includes('swimmer') ?? false]],
  droids: [['Companions', (e) => e.subtitle === 'Companion droid'], ['Hostile', (e) => e.tags?.includes('hostile') ?? false]],
  weapons: [['Melee', (e) => e.subtitle === 'Melee'], ['Ranged', (e) => e.subtitle === 'Ranged']],
};

function CategoryView({ cat, go }: { cat: CatId; go: (v: View) => void }) {
  const st = useCodex();
  const c = CATEGORIES.find((x) => x.id === cat)!;
  const [f, setF] = useState('All');
  const all = inCategory(cat);
  const extra = FILTERS[cat] ?? [];
  const items = all.filter((e) => f === 'All' ? true : f === 'Unread' ? !st.read.includes(e.id) : f === 'Planned' ? e.status === 'planned' || e.status === 'partial' : extra.find(([n]) => n === f)?.[1](e) ?? true);
  const chips = ['All', 'Unread', ...extra.map(([n]) => n), ...(all.some((e) => e.status) ? ['Planned'] : [])];
  return (
    <div className="cx-cat" style={{ '--hue': c.hue } as React.CSSProperties}>
      <div className="cx-cat-head">
        <div className="cx-cat-art"><Art art={c.art} /></div>
        <div><h2>{c.title}</h2><p>{c.blurb}</p></div>
      </div>
      {cat === 'planets' && <Diagram kind="starmap" go={go} />}
      <div className="cx-chips" role="toolbar" aria-label="Filter">
        {chips.map((n) => <button key={n} className={f === n ? 'on' : ''} aria-pressed={f === n} onClick={() => setF(n)}>{n}</button>)}
      </div>
      <EntryList items={items} go={go} empty="Nothing here with this filter." />
    </div>
  );
}

function EntryList({ title, items, go, empty }: { title?: string; items: Entry[]; go: (v: View) => void; empty: string }) {
  const st = useCodex();
  return (
    <div className="cx-list-wrap">
      {title && <h2 className="cx-list-title">{title}</h2>}
      {!items.length && <p className="cx-empty">{empty}</p>}
      <ul className="cx-list">
        {items.map((e) => (
          <li key={e.id}>
            <button className={`cx-row ${st.read.includes(e.id) ? 'read' : 'unread'}`} onClick={() => go({ k: 'entry', id: e.id })}>
              <span className="cx-row-art"><Art art={e.art ?? {}} small /></span>
              <span className="cx-row-text">
                <b>{e.title}{e.status && e.status !== 'live' && <span className={`cx-badge ${e.status}`}>{e.status === 'planned' ? 'Planned' : 'Partly planned'}</span>}</b>
                <span>{e.summary}</span>
              </span>
              <span className="cx-row-meta">
                {st.bookmarks.includes(e.id) && <span aria-label="Bookmarked">★</span>}
                {e.cat === 'start' ? (st.guide.includes(e.id) ? <span className="cx-done" aria-label="Completed">✓</span> : null) : !st.read.includes(e.id) && <span className="cx-dot" aria-label="Unread" />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────── entry ─────────────────────────
function EntryView({ id, go, replace }: { id: string; go: (v: View) => void; replace: (v: View) => void }) {
  const st = useCodex();
  const e = entry(id);
  useEffect(() => { if (e) codexStore.markRead(e.id); }, [e]);
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.tagName === 'INPUT' || !e) return;
      const list = inCategory(e.cat), i = list.findIndex((x) => x.id === e.id);
      if (ev.key === 'ArrowRight' && list[i + 1]) replace({ k: 'entry', id: list[i + 1].id });
      if (ev.key === 'ArrowLeft' && list[i - 1]) replace({ k: 'entry', id: list[i - 1].id });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!e) return <p className="cx-empty">This page does not exist.</p>;
  const list = inCategory(e.cat), i = list.findIndex((x) => x.id === e.id);
  const prev = list[i - 1], next = list[i + 1];
  const cat = CATEGORIES.find((c) => c.id === e.cat)!;
  const guide = e.cat === 'start';
  const done = st.guide.includes(e.id);
  return (
    <article className="cx-entry" style={{ '--hue': cat.hue } as React.CSSProperties} key={e.id}>
      <nav className="cx-crumbs" aria-label="Breadcrumb">
        <button onClick={() => go({ k: 'cat', cat: e.cat })}>{cat.title}</button> <span>›</span> <span>{i + 1} / {list.length}</span>
      </nav>
      {guide && (
        <ol className="cx-steps" aria-label="Beginner guide steps">
          {GUIDE_IDS.map((g, n) => <li key={g}><button className={`${g === e.id ? 'cur' : ''} ${st.guide.includes(g) ? 'done' : ''}`} onClick={() => replace({ k: 'entry', id: g })} aria-label={`Step ${n + 1}${st.guide.includes(g) ? ' (done)' : ''}`}>{st.guide.includes(g) ? '✓' : n + 1}</button></li>)}
        </ol>
      )}
      <div className="cx-entry-head">
        <div className={`cx-entry-art ${e.art?.img ? '' : 'symbol'}`}><Art art={e.art ?? {}} large /></div>
        <div className="cx-entry-title">
          {e.subtitle && <small>{e.subtitle}</small>}
          <h2>{e.title}</h2>
          {e.status && e.status !== 'live' && <span className={`cx-badge ${e.status}`}>{e.status === 'planned' ? 'Planned — not in the game yet' : 'Some parts planned'}</span>}
          <p className="cx-lead"><Rich text={e.summary} /></p>
          <div className="cx-entry-actions">
            <button className={`cx-pill ${st.bookmarks.includes(e.id) ? 'on' : ''}`} onClick={() => codexStore.toggleBookmark(e.id)} aria-pressed={st.bookmarks.includes(e.id)}>{st.bookmarks.includes(e.id) ? '★ Bookmarked' : '☆ Bookmark'}</button>
            <button className="cx-pill" onClick={() => codexStore.setRead(e.id, !st.read.includes(e.id))}>{st.read.includes(e.id) ? 'Mark unread' : 'Mark read'}</button>
          </div>
        </div>
      </div>
      {e.stats && (
        <dl className="cx-stats">{e.stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      )}
      <div className="cx-body">{e.body.map((b, n) => <BodyBlock key={n} b={b} go={go} />)}</div>
      {guide && (
        <button className={`cx-complete ${done ? 'on' : ''}`} onClick={() => { codexStore.setGuideDone(e.id, !done); if (!done && next) replace({ k: 'entry', id: next.id }); }}>
          {done ? '✓ Step complete (tap to undo)' : next ? 'Got it — next step ›' : 'Finish the guide ✓'}
        </button>
      )}
      <nav className="cx-pager" aria-label="Previous and next page">
        {prev ? <button onClick={() => replace({ k: 'entry', id: prev.id })}>‹ <span>{prev.title}</span></button> : <span />}
        {next ? <button onClick={() => replace({ k: 'entry', id: next.id })}><span>{next.title}</span> ›</button> : <span />}
      </nav>
    </article>
  );
}

function BodyBlock({ b, go }: { b: Block; go: (v: View) => void }) {
  if ('h' in b) return <h3>{b.h}</h3>;
  if ('p' in b) return <p><Rich text={b.p} /></p>;
  if ('list' in b) return <ul className="cx-ul">{b.list.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ul>;
  if ('steps' in b) return <ol className="cx-ol">{b.steps.map((t, i) => <li key={i}><Rich text={t} /></li>)}</ol>;
  if ('tip' in b) return <div className="cx-note tip"><b>Tip</b> <Rich text={b.tip} /></div>;
  if ('warn' in b) return <div className="cx-note warn"><b>Planned</b> <Rich text={b.warn.replace(/^Planned:\s*/, '')} /></div>;
  if ('keys' in b) return <dl className="cx-keys">{b.keys.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl>;
  if ('diagram' in b) return <Diagram kind={b.diagram} go={go} />;
  return null;
}

/** Text with [[Glossary term]] links shown as tooltips (hover, focus or tap). */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return <>{parts.map((p, i) => {
    const m = p.match(/^\[\[(.+)\]\]$/);
    if (!m) return <Fragment key={i}>{p}</Fragment>;
    const def = GLOSSARY[m[1]];
    return <span key={i} className="cx-term" tabIndex={0} role="note" aria-label={`${m[1]}: ${def ?? ''}`} data-tip={def}>{m[1]}</span>;
  })}</>;
}

// ───────────────────────── art & diagrams ─────────────────────────
function Art({ art, small, large }: { art: ArtDef; small?: boolean; large?: boolean }) {
  const [ok, setOk] = useState(true);
  const cls = `cx-art ${small ? 'small' : ''} ${large ? 'large' : ''}`;
  if (art.img && ok) return <img className={cls} src={art.img} alt="" loading="lazy" decoding="async" onError={() => setOk(false)} />;
  if (art.planet || (art.img && !ok)) {
    const p = PLANETS[(art.planet ?? 'verdania') as keyof typeof PLANETS];
    const c = `#${(p?.mapColor ?? 0x58e0ff).toString(16).padStart(6, '0')}`;
    return <span className={`${cls} cx-planet`} style={{ '--pc': c } as React.CSSProperties} aria-hidden />;
  }
  if (art.item) return <span className={`${cls} cx-item`}><ItemIcon item={art.item} /></span>;
  if (art.texture) return <span className={`${cls} cx-tex`} style={{ backgroundImage: `url(${textureDataUrl(art.texture)})` }} aria-hidden />;
  return <span className={`${cls} cx-glyph`} aria-hidden>{art.glyph ?? '✦'}</span>;
}

function Diagram({ kind, go }: { kind: 'starmap' | 'techtree' | 'daynight' | 'controls' | 'loop'; go: (v: View) => void }) {
  if (kind === 'starmap') {
    const ps = Object.values(PLANETS).sort((a, b) => a.orbit - b.orbit);
    const max = Math.max(...ps.map((p) => p.orbit));
    return (
      <figure className="cx-diagram">
        <svg viewBox="-110 -62 220 124" className="cx-starmap" role="img" aria-label="Star map of the system">
          <circle r="5" fill="#ffd27a" className="sun" />
          {ps.map((p, i) => {
            const r = 12 + (p.orbit / max) * 92, a = i * 1.9 + 0.6;
            const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.5;
            return (
              <g key={p.id} className="cx-orbit" tabIndex={0} role="link" aria-label={p.name} onClick={() => go({ k: 'entry', id: `p-${p.id}` })} onKeyDown={(e) => { if (e.key === 'Enter') go({ k: 'entry', id: `p-${p.id}` }); }}>
                <ellipse rx={r} ry={r * 0.5} />
                <circle cx={x} cy={y} r={p.kind === 'station' ? 2.4 : 4} fill={`#${p.mapColor.toString(16).padStart(6, '0')}`} />
                <text x={x} y={y - 6}>{p.name}</text>
              </g>
            );
          })}
        </svg>
        <figcaption>The system’s star map — tap a world to read about it.</figcaption>
      </figure>
    );
  }
  if (kind === 'techtree') {
    const rows: [string, string[]][] = [
      ['Hands', ['Logs', 'Planks', 'Crafting Table']],
      ['Crafting Table', ['Sticks', 'Stone & iron tools', 'Swords · Bow · Kunai', 'Bread']],
      ['Fabricator', ['Iron', 'Energy weapons · Sabers', 'Droids', 'Decor blocks']],
      ['Star Crystals + Energy Cells', ['Crystal Drill', 'Rail Sniper', 'Starship']],
    ];
    return (
      <figure className="cx-diagram cx-tree">
        {rows.map(([from, to], i) => (
          <div key={i} className="cx-tree-row"><span className="from">{from}</span><span className="arrow" aria-hidden>→</span><span className="to">{to.map((t) => <i key={t}>{t}</i>)}</span></div>
        ))}
        <figcaption>How technology unlocks, from bare hands to starships.</figcaption>
      </figure>
    );
  }
  if (kind === 'daynight') {
    return (
      <figure className="cx-diagram">
        <svg viewBox="0 0 220 90" className="cx-daynight" role="img" aria-label="Day and night cycle: about 5 minutes of day, then night">
          <defs><linearGradient id="dn" x1="0" x2="1"><stop offset="0" stopColor="#ff9a5a" /><stop offset="0.25" stopColor="#58b8ff" /><stop offset="0.5" stopColor="#58b8ff" /><stop offset="0.75" stopColor="#ff7a4a" /><stop offset="1" stopColor="#1a2050" /></linearGradient></defs>
          <path d="M10 70 Q110 -20 210 70" fill="none" stroke="url(#dn)" strokeWidth="4" />
          <circle cx="110" cy="25" r="8" fill="#ffd27a" className="sun" />
          <text x="10" y="86">Dawn</text><text x="96" y="86">Noon</text><text x="180" y="86">Dusk → night</text>
        </svg>
        <figcaption>A full day/night cycle lasts 10 minutes. Hostiles come out after dusk.</figcaption>
      </figure>
    );
  }
  if (kind === 'controls') {
    const keys: [string, string, number, number][] = [['W', 'forward', 1, 0], ['A', 'left', 0, 1], ['S', 'back', 1, 1], ['D', 'right', 2, 1], ['E', 'bag', 3, 0], ['␣', 'jump', 1, 2]];
    return (
      <figure className="cx-diagram">
        <div className="cx-keyboard" aria-hidden>{keys.map(([k, l, x, y]) => <span key={k} style={{ gridColumn: x + 1, gridRow: y + 1 }} className={k === '␣' ? 'wide' : ''}><b>{k}</b><small>{l}</small></span>)}</div>
        <figcaption>Move with W A S D, jump with Space, open your bag with E.</figcaption>
      </figure>
    );
  }
  const steps = ['Explore', 'Gather', 'Craft', 'Build', 'Fight', 'Progress'];
  return (
    <figure className="cx-diagram">
      <div className="cx-loop">{steps.map((s, i) => <span key={s} style={{ '--i': i } as React.CSSProperties}>{s}</span>)}<b>The explorer’s loop</b></div>
      <figcaption>Every session follows this loop — and each turn of it makes you stronger.</figcaption>
    </figure>
  );
}

