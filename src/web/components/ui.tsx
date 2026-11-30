import { useEffect, useState, type ReactNode } from 'react';

/** Original mascot for the demo: a rice bowl named Soo. Not a likeness of the creator (PRD section 11). */
export function SooMascot({ mood = 'happy', size = 96 }: { mood?: 'happy' | 'wow' | 'cry'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Soo the rice bowl mascot" className="mascot">
      <g className="steam" stroke="#d8c3b2" strokeWidth="4" fill="none" strokeLinecap="round">
        <path d="M44 22c-6 6 6 10 0 18" />
        <path d="M60 14c-6 7 6 12 0 22" />
        <path d="M76 22c-6 6 6 10 0 18" />
      </g>
      <ellipse cx="60" cy="56" rx="44" ry="12" fill="#fffaf2" />
      <path d="M16 56h88c0 30-20 46-44 46S16 86 16 56z" fill="#e2572b" />
      <path d="M22 66h76" stroke="#f6c26b" strokeWidth="5" />
      <circle cx="46" cy="78" r={mood === 'wow' ? 6 : 5} fill="#3a2a22" />
      <circle cx="74" cy="78" r={mood === 'wow' ? 6 : 5} fill="#3a2a22" />
      {mood === 'happy' && <path d="M52 88q8 8 16 0" stroke="#3a2a22" strokeWidth="4" fill="none" strokeLinecap="round" />}
      {mood === 'wow' && <ellipse cx="60" cy="91" rx="5" ry="6" fill="#3a2a22" />}
      {mood === 'cry' && (
        <>
          <path d="M52 92q8 -6 16 0" stroke="#3a2a22" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M44 86q-3 8 0 12" stroke="#5aa7e6" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M76 86q3 8 0 12" stroke="#5aa7e6" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      )}
      <circle cx="36" cy="86" r="5" fill="#f59a7a" opacity=".7" />
      <circle cx="84" cy="86" r="5" fill="#f59a7a" opacity=".7" />
      <path d="M86 20l20 34M94 18l18 34" stroke="#7a5a3a" strokeWidth="4" strokeLinecap="round" />
    </svg>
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
    <div className="star-input" role="radiogroup" aria-label="Your stars">
      {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value >= v ? 'on' : ''} onClick={() => onChange(v)} title={`${v} stars`}>
          {Number.isInteger(v) ? '★' : '½'}
        </button>
      ))}
      <span className="muted">{value ? `${value} / 5` : 'tap to rate'}</span>
    </div>
  );
}

export function CryInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="cry-input" role="radiogroup" aria-label="Cry level">
      {[1, 2, 3, 4, 5].map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {'💧'.repeat(v)}
        </button>
      ))}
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
          <span>{i + 1}💧</span>
        </div>
      ))}
    </div>
  );
}
