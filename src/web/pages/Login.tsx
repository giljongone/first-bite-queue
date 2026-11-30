import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';

const BLURB: Record<string, string> = {
  fan: 'Suggest dishes, vote, and Bite Along.',
  creator: 'Pick from the top 10, publish verdict cards, handle brand requests.',
  brand: 'See fan demand and request a First Bite slot.',
};

export function LoginPage() {
  const { refreshMe, go } = useApp();
  const [accounts, setAccounts] = useState<any[]>([]);
  useEffect(() => {
    api('/api/demo-accounts').then(setAccounts);
  }, []);
  return (
    <div className="panel">
      <h1>Pick a demo account</h1>
      <p className="muted">For judging, sign-in is a one-tap role picker. The product plan uses email magic links or Google sign-in.</p>
      <div className="accounts">
        {accounts.map((a) => (
          <button
            key={a.id}
            className="account"
            onClick={async () => {
              await api('/api/login', { body: { id: a.id } });
              await refreshMe();
              go(a.role === 'creator' ? '#/creator' : a.role === 'brand' ? '#/brands' : '#/');
            }}
          >
            <strong>{a.display_name}</strong>
            <span className="muted small">{BLURB[a.role]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
