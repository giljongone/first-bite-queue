import { useEffect, useState } from 'react';
import { api, money, timeLeft } from '../api';
import { useApp } from '../main';
import { CryInput, Empty, Icon, StarInput } from '../components/ui';

// job_runs.mode: the web app records 'render' when it hands a task to Render Workflows; the Workflows
// instance that runs it records its own 'render-worker' row; 'inline' means no API key (local dev).
const JOB_WHERE: Record<string, string> = { render: 'Web app → started on Render Workflows', 'render-worker': 'Render Workflows instance', inline: 'Inline (local dev, no API key)' };

export function CreatorPage() {
  const { me, toast } = useApp();
  const [tab, setTab] = useState<'queue' | 'episodes' | 'brands' | 'dashboard'>('queue');
  const [q, setQ] = useState<any>(null);
  const [eps, setEps] = useState<any[]>([]);
  const [reqs, setReqs] = useState<any[]>([]);
  const [dash, setDash] = useState<any>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = () => {
    api('/api/creator/queue').then(setQ).catch(() => {});
    api('/api/episodes').then(setEps);
    api('/api/brands/requests').then(setReqs).catch(() => {});
    api('/api/creator/dashboard').then(setDash).catch(() => {});
  };
  useEffect(load, [me?.id]);
  if (me?.role !== 'creator') return <Empty>Sign in as “Soo &amp; team” to open the creator console.</Empty>;
  const pending = eps.filter((e) => !e.published_at);
  return (
    <div className="creator">
      <div className="tabs" role="tablist">
        {(['queue', 'episodes', 'brands', 'dashboard'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'queue' ? 'This week’s top 10' : t === 'episodes' ? `To film (${pending.length})` : t === 'brands' ? `Brand inbox (${reqs.filter((r) => r.status === 'pending').length})` : 'Dashboard'}
          </button>
        ))}
      </div>

      {tab === 'queue' && q && (
        <section className="panel">
          <p className="muted">Voting {timeLeft(q.week.closesAt)}. Duplicates are merged automatically; open a row to see every fan’s wording.</p>
          <ol className="queue creator-queue">
            {q.items.map((it: any) => (
              <li key={it.cluster_id}>
                <span className="rank">{it.rank}</span>
                <div className="dish">
                  <button className="link" onClick={() => setOpen(open === it.cluster_id ? null : it.cluster_id)}>
                    <strong>{it.title}</strong> <span className="muted">· {it.votes} votes · {it.suggestions} asks {it.pinned && <Icon id="pin" size={14} />}</span>
                  </button>
                  {open === it.cluster_id && (
                    <ul className="merged">
                      {it.merged.map((m: any, i: number) => (
                        <li key={i}>
                          “{m.title}” — {m.by}
                          {m.reason && <span className="muted"> · {m.reason}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  className="btn small primary"
                  onClick={async () => {
                    await api(`/api/creator/pick/${it.cluster_id}`, { method: 'POST' });
                    toast(`Picked ${it.title}. Fans who asked and voted were notified.`);
                    load();
                  }}
                >
                  Pick
                </button>
              </li>
            ))}
          </ol>
          {q.mergeReview?.length > 0 && (
            <details>
              <summary>Possible duplicates to review ({q.mergeReview.length})</summary>
              <ul>
                {q.mergeReview.map((p: any) => (
                  <li key={`${p.a}-${p.b}`}>
                    {p.aTitle} ↔ {p.bTitle} <span className="muted">({p.score})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {tab === 'episodes' && (
        <section className="panel">
          {pending.length === 0 && <Empty>Nothing waiting. Pick a dish from the top 10.</Empty>}
          {pending.map((e) => (
            <VerdictForm key={e.id} ep={e} onDone={load} />
          ))}
        </section>
      )}

      {tab === 'brands' && (
        <section className="panel">
          <table className="table">
            <thead>
              <tr>
                <th>Brand</th>
                <th>Product</th>
                <th>Budget</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reqs.map((r) => (
                <tr key={r.id}>
                  <td>{r.brand_name}</td>
                  <td>
                    {r.product} <span className="muted small">{r.category}</span>
                  </td>
                  <td>{money(r.budget_cents)}</td>
                  <td>
                    <span className={`status ${r.status}`}>{r.status}</span>
                  </td>
                  <td className="nowrap">
                    {r.status === 'pending' && (
                      <>
                        <button
                          className="btn small primary"
                          onClick={async () => {
                            await api(`/api/creator/requests/${r.id}/accepted`, { method: 'POST' });
                            toast('Accepted — the episode will carry Sponsored / #ad.');
                            load();
                          }}
                        >
                          Accept
                        </button>{' '}
                        <button
                          className="btn small ghost"
                          onClick={async () => {
                            await api(`/api/creator/requests/${r.id}/declined`, { method: 'POST' });
                            toast('Declined — the $49 fee was refunded.');
                            load();
                          }}
                        >
                          Decline
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === 'dashboard' && dash && (
        <section className="panel">
          <div className="kpis">
            <div>
              <strong>{dash.suggestionsThisWeek}</strong>
              <span>suggestions this week</span>
            </div>
            <div>
              <strong>{dash.votesThisWeek}</strong>
              <span>votes this week</span>
            </div>
            <div>
              <strong>{dash.members}</strong>
              <span>Soo Club members</span>
            </div>
            <div>
              <strong>{money(dash.revenue.reduce((sum: number, r: any) => sum + r.cents, 0))}</strong>
              <span>revenue (test mode)</span>
            </div>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Revenue line</th>
                <th>Count</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {dash.revenue.map((r: any) => (
                <tr key={r.type}>
                  <td>{r.type}</td>
                  <td>{r.n}</td>
                  <td>{money(r.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Background jobs (Render Workflows)</h3>
          <div className="row">
            {(
              [
                ['cluster-suggestions', 'Re-check duplicates now'],
                ['demand-snapshot', 'Refresh brand demand now'],
              ] as const
            ).map(([task, label]) => (
              <button
                key={task}
                className="btn small ghost"
                onClick={async () => {
                  const r = await api(`/api/creator/jobs/${task}`, { method: 'POST' });
                  toast(r.mode === 'render' ? `Started ${task} on Render Workflows.` : `Ran ${task} inline (no Render API key here).`);
                  load();
                  setTimeout(load, 4000);
                  setTimeout(load, 12000);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Task</th>
                <th>Where</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {dash.jobs.map((j: any, i: number) => (
                <tr key={i}>
                  <td className="nowrap muted small">{new Date(j.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                  <td>{j.task}</td>
                  <td>{JOB_WHERE[j.mode] ?? j.mode}</td>
                  <td>{j.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {dash.demo && (
            <>
              <h3>Demo data</h3>
              <p className="muted small">Judges share this demo. After someone publishes a verdict card or rates a dish, reset it to bring back the blind Bite Along on Birria Tacos, the sample fans and the brand board. Accounts created during review are removed too.</p>
              <button
                className="btn small ghost"
                onClick={async () => {
                  if (!confirm('Reset all demo data? This removes everything added during review, including new accounts.')) return;
                  try {
                    await api('/api/creator/reset-demo', { method: 'POST' });
                    toast('Demo data reset. The blind Bite Along on Birria Tacos is back.');
                    load();
                  } catch (e: any) {
                    toast(e.message);
                  }
                }}
              >
                Reset demo data
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function VerdictForm({ ep, onDone }: { ep: any; onDone: () => void }) {
  const { toast } = useApp();
  const [stars, setStars] = useState(0);
  const [cry, setCry] = useState(0);
  const [line, setLine] = useState('');
  const [url, setUrl] = useState('');
  return (
    <div className="verdict-form">
      <h3>
        {ep.title} {ep.sponsored && <span className="ad">Sponsored · #ad</span>}
      </h3>
      <p className="muted">{ep.bites} fans already bit along (blind).</p>
      <StarInput value={stars} onChange={setStars} />
      <CryInput value={cry} onChange={setCry} />
      <input value={line} onChange={(e) => setLine(e.target.value)} maxLength={140} placeholder="Soo’s one-liner" />
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Video URL (optional)" />
      <button
        className="btn primary"
        disabled={!stars || !cry || !line.trim()}
        onClick={async () => {
          try {
            await api(`/api/creator/episodes/${ep.id}/verdict`, { body: { stars, cry_level: cry, one_liner: line, video_url: url } });
            toast('Card published. Blind ratings unlocked and fans were notified.');
            onDone();
            location.hash = `#/episode/${ep.id}`;
          } catch (e: any) {
            toast(e.message);
          }
        }}
      >
        Publish verdict card
      </button>
    </div>
  );
}
