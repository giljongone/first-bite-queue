import { useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';
import { Badge, SooMascot, TestPayment } from '../components/ui';

export function ClubPage() {
  const { me, refreshMe, toast, go } = useApp();
  const [paying, setPaying] = useState(false);
  return (
    <div className="panel club">
      <SooMascot mood="happy" />
      <h1>Soo Club</h1>
      <p className="price">$4.99 / month</p>
      <ul className="perks">
        <li>
          <Badge id="hourglass" size={30} /> See next week’s pick a day early
        </li>
        <li>
          <Badge id="megaphone" size={30} /> Monthly live Q&amp;A with Soo
        </li>
        <li>
          <Badge id="gift" size={30} /> 10 suggestions a week instead of 3
        </li>
        <li>
          <Badge id="heart" size={30} /> Your vote counts the same as everyone’s — the queue is never for sale
        </li>
      </ul>
      {me?.is_member ? (
        <>
          <p className="ok">You’re in the Club. Thanks for backing Soo!</p>
          <button
            className="btn ghost"
            onClick={async () => {
              await api('/api/club/leave', { method: 'POST' });
              await refreshMe();
              toast('Membership cancelled. You keep access until the period ends (demo: ends now).');
            }}
          >
            Cancel membership
          </button>
        </>
      ) : (
        <button className="btn primary big" onClick={() => (me ? (me.role === 'fan' ? setPaying(true) : toast('Switch to a fan account to join.')) : go('#/login'))}>
          Join Soo Club
        </button>
      )}
      {paying && (
        <TestPayment
          title="Join Soo Club"
          amount="$4.99/mo"
          lines={['Billed monthly, cancel anytime', 'Benefits start right away']}
          onCancel={() => setPaying(false)}
          onConfirm={async () => {
            await api('/api/club/join', { method: 'POST' });
            await refreshMe();
            setPaying(false);
            toast('Welcome to Soo Club! ★');
          }}
        />
      )}
    </div>
  );
}
