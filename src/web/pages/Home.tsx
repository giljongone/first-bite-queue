import { useEffect, useState } from 'react';
import { api, timeLeft } from '../api';
import { useApp } from '../main';
import { DishIcon, Icon, SooMascot, Stars } from '../components/ui';

export function HomePage() {
  const { me, toast, go } = useApp();
  const [rank, setRank] = useState<any>(null);
  const [eps, setEps] = useState<any[]>([]);
  const load = () => {
    api('/api/ranking').then(setRank);
    api('/api/episodes').then(setEps);
  };
  useEffect(load, [me?.id]);
  const vote = async (item: any) => {
    if (!me) return go('#/login');
    if (me.role !== 'fan') return toast('Switch to a fan account to vote.');
    try {
      setRank(await api(`/api/clusters/${item.cluster_id}/vote`, { method: item.votedByMe ? 'DELETE' : 'POST' }));
    } catch (e: any) {
      toast(e.message);
    }
  };
  const open = eps.find((e) => !e.published_at);
  const cards = eps.filter((e) => e.published_at).slice(0, 3);
  return (
    <div className="home">
      <section className="hero">
        <SooMascot mood="wow" size={150} />
        <div>
          <h1>What should Soo taste for the first time next?</h1>
          <p>Suggest a dish, vote with the community, and Soo picks from the top five every Monday. Then taste it too and see if your tongue agrees with hers.</p>
          <a className="btn primary big" href={me ? '#/suggest' : '#/login'}>
            Suggest a First Bite
          </a>
        </div>
      </section>

      {open && (
        <a className="bite-banner" href={`#/episode/${open.id}`}>
          <span className="pill">Bite Along · blind</span>
          <strong>Soo is trying {open.title} this week.</strong>
          <span>{open.bites} fans bit along. Your turn? →</span>
        </a>
      )}

      <section>
        <div className="section-head">
          <h2>This week’s queue</h2>
          {rank && (
            <span className="muted">
              Voting {timeLeft(rank.week.closesAt)} · {me?.role === 'fan' ? `${rank.votesLeft} votes left` : '10 votes per fan'}
            </span>
          )}
        </div>
        <ol className="queue">
          {rank?.items.map((it: any) => (
            <li key={it.cluster_id} className={it.rank <= 5 ? 'top5' : ''}>
              <span className="rank">{it.rank}</span>
              <DishIcon title={it.title} category={it.category} />
              <div className="dish">
                <strong>{it.title}</strong>
                <span className="muted">
                  {it.category}
                  {it.suggestions > 1 && ` · ${it.suggestions} fans asked`}
                  {it.pinned && (
                    <>
                      {' · '}
                      <Icon id="pin" size={14} /> pinned for review
                    </>
                  )}
                </span>
              </div>
              <button className={`vote ${it.votedByMe ? 'on' : ''}`} onClick={() => vote(it)} aria-pressed={it.votedByMe} aria-label={`${it.votedByMe ? 'Remove vote for' : 'Vote for'} ${it.title}`}>
                ▲ {it.votes}
              </button>
            </li>
          ))}
        </ol>
        <p className="muted small">Top five go to Soo’s Monday pick. Paying never adds weight to a vote.</p>
      </section>

      <section>
        <h2>Recent verdicts</h2>
        <div className="cards">
          {cards.map((c) => (
            <a key={c.id} className="verdict-mini" href={`#/episode/${c.id}`}>
              {c.sponsored && <span className="ad">Sponsored · #ad</span>}
              <h3>{c.title}</h3>
              <div>
                Soo <Stars value={c.stars} /> <span className="muted">cry {c.cry_level}/5</span>
              </div>
              {c.fan_summary?.average != null && (
                <div>
                  Fans <Stars value={c.fan_summary.average} /> <span className="muted">{c.fan_summary.bites} bites</span>
                </div>
              )}
              <p className="quote">“{c.one_liner}”</p>
              {c.suggester && <p className="muted small">Suggested by {c.suggester}</p>}
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
