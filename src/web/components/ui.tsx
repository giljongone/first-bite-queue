import { useEffect, useState, type ReactNode } from 'react';
import { dishArtId } from '../../domain/art';

/**
 * Original mascot for the demo: a painted rice bowl named Soo (Gemini art, tools/art). Not a likeness of the creator
 * (PRD section 11). One 2x2 sprite: happy, wow, cry, taste.
 */
const MOODS = { happy: 0, wow: 1, cry: 2, taste: 3 } as const;
export function SooMascot({ mood = 'happy', size = 96 }: { mood?: keyof typeof MOODS; size?: number }) {
  const i = MOODS[mood];
  return (
    <span
      role="img"
      aria-label="Soo the rice bowl mascot"
      className="mascot"
      style={{ width: size, height: size, backgroundImage: 'url(/art/soo.png)', backgroundSize: '200% 200%', backgroundPosition: `${(i % 2) * 100}% ${Math.floor(i / 2) * 100}%` }}
    />
  );
}

/** Painted sticker for a dish (see src/domain/art.ts). Decorative, so no alt text. */
export function DishIcon({ title = '', category, size = 44 }: { title?: string; category?: string; size?: number }) {
  return <img className="dish-ic" src={`/art/dishes/${dishArtId(title, category)}.png`} alt="" width={size} height={size} loading="lazy" decoding="async" />;
}

/** Small painted icon (public/art/icons). */
export function Icon({ id, size = 18, title }: { id: string; size?: number; title?: string }) {
  return <img className="ic" src={`/art/icons/${id}.png`} alt="" width={size} height={size} title={title} />;
}

/** Round painted badge (public/art/badges). */
export function Badge({ id, size = 34 }: { id: string; size?: number }) {
  return <img className="badge-ic" src={`/art/badges/${id}.png`} alt="" width={size} height={size} />;
}

/** n painted tears. */
export function Drops({ n }: { n: number }) {
  return (
    <span className="drops" aria-label={`${n} of 5`}>
      {Array.from({ length: n }, (_, i) => (
        <Icon key={i} id="drop" size={16} />
      ))}
    </span>
  );
}

const AWARD: Record<string, { icon: string; label: string }> = {
  same_tongue: { icon: 'tongue', label: 'Same Tongue' },
  hot_take: { icon: 'chili', label: 'Hot Take' },
  called_it: { icon: 'target', label: 'Called it' },
};
export function Award({ kind }: { kind: string }) {
  const a = AWARD[kind];
  return a ? (
    <span className="award">
      <Icon id={a.icon} size={22} /> {a.label}
    </span>
  ) : (
    <>{kind}</>
  );
}

export function Stars({ value, size = 18, label }: { value: number; size?: number; label?: string }) {
  return (
    <span className="stars" style={{ fontSize: size }} aria-label={label ?? `${value} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const p = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="star">
            <span className="star-bg">★</span>
            <span className="star-fg" style={{ width: `${p * 100}%` }}>★</span>
          </span>
        );
      })}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="rate-row">
      <span className="rate-label" id="stars-label">Stars</span>
      <div className="star-input" role="radiogroup" aria-labelledby="stars-label">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`star ${value >= i ? 'full' : value === i - 0.5 ? 'half' : ''}`}>
            <span className="glyph" aria-hidden="true">★</span>
            <button type="button" role="radio" aria-checked={value === i - 0.5} aria-label={`${i - 0.5} stars`} className="hit left" onClick={() => onChange(i - 0.5)} />
            <button type="button" role="radio" aria-checked={value === i} aria-label={`${i} stars`} className="hit right" onClick={() => onChange(i)} />
          </span>
        ))}
      </div>
      <span className="muted small">{value ? `${value} / 5` : 'tap a star · left half = half star'}</span>
    </div>
  );
}

export function CryInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="rate-row">
      <span className="rate-label" id="cry-label">Cry level</span>
      <div className="cry-input" role="radiogroup" aria-labelledby="cry-label">
        {[1, 2, 3, 4, 5].map((v) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={`Cry level ${v}`} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
            <Drops n={v} />
          </button>
        ))}
      </div>
      <span className="muted small">{value ? `${value} / 5` : '1 = dry eyes · 5 = sobbing'}</span>
    </div>
  );
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [text, onDone]);
  return (
    <div className="toast" role="status">
      {text}
    </div>
  );
}

export function TestPayment({ title, amount, lines, onConfirm, onCancel }: { title: string; amount: string; lines: string[]; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal">
        <div className="test-badge">TEST MODE · no real money moves</div>
        <h3>{title}</h3>
        <p className="price">{amount}</p>
        <ul>
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <div className="fake-card">•••• 4242 · Demo card</div>
        <div className="row">
          <button className="btn ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Processing…' : `Pay ${amount}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function CryBars({ dist }: { dist: number[] }) {
  const max = Math.max(1, ...dist);
  return (
    <div className="cry-bars" aria-label="Fans' cry level distribution">
      {dist.map((n, i) => (
        <div key={i} className="cry-bar">
          <div className="bar" style={{ height: `${(n / max) * 100}%` }} />
          <span>
            {i + 1}
            <Icon id="drop" size={14} />
          </span>
        </div>
      ))}
    </div>
  );
}
