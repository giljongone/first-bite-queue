import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';
import { Empty } from '../components/ui';
import { enablePush } from '../push';

const BADGE: Record<string, string> = { same_tongue: '👅 Same Tongue', hot_take: '🌶️ Hot Take', called_it: '🎯 Called it' };

export function MePage() {
  const { me, refreshMe, toast, go } = useApp();
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    if (!me) return go('#/login');
    api('/api/inbox').then((d) => {
      setData(d);
      api('/api/inbox/read', { method: 'POST' });
    });
  }, [me?.id]);
  if (!me) return null;
  return (
    <div className="panel">
      <h1>{me.display_name}</h1>
      <div className="row">
        <button className="btn ghost" onClick={() => enablePush().then(toast)}>
          Turn on alerts
        </button>
        <button
          className="btn ghost"
          onClick={async () => {
            await api('/api/logout', { method: 'POST' });
            await refreshMe();
            go('#/login');
          }}
        >
          Switch account
        </button>
      </div>
      <h2>Inbox</h2>
      {!data?.items.length && <Empty>No alerts yet.</Empty>}
      <ul className="inbox">
        {data?.items.map((n: any) => (
          <li key={n.id} className={n.read ? '' : 'new'}>
            <a href={n.link ?? '#/'}>{n.text}</a>
            <span className="muted small">{new Date(n.created_at).toLocaleString()}</span>
          </li>
        ))}
      </ul>
      {data?.badges.length > 0 && (
        <>
          <h2>Badges</h2>
          <p className="badges">
            {data.badges.map((b: any, i: number) => (
              <span key={i} title={b.title}>
                {BADGE[b.type] ?? b.type} <span className="muted small">{b.title}</span>
              </span>
            ))}
          </p>
        </>
      )}
      {data?.suggestions.length > 0 && (
        <>
          <h2>My suggestions</h2>
          <ul>
            {data.suggestions.map((s: any) => (
              <li key={s.id}>
                {s.title} <span className="muted small">· {s.status}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
