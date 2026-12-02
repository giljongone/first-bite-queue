import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';
import { Award, CryBars, CryInput, DishIcon, Drops, Empty, SooMascot, StarInput, Stars } from '../components/ui';


export function EpisodePage({ id }: { id: number }) {
  const { me, toast, go } = useApp();
  const [ep, setEp] = useState<any>(null);
  const [stars, setStars] = useState(0);
  const [cry, setCry] = useState(0);
  const [line, setLine] = useState('');
  const load = () =>
    api(`/api/episodes/${id}`)
      .then(setEp)
      .catch((e) => toast(e.message));
  useEffect(() => {
    load();
  }, [id, me?.id]);
  if (!ep) return <Empty>Loading…</Empty>;
  const published = Boolean(ep.published_at);
  const submit = async (cantGet = false) => {
    if (!me) return go('#/login');
    try {
      const r = await api(`/api/episodes/${id}/bite`, { body: cantGet ? { cant_get: true } : { stars, cry_level: cry, one_liner: line } });
      toast(cantGet ? 'Noted — brands will see that this dish is hard to find.' : r.phase === 'blind' ? 'Blind Bite saved! Ratings unlock with Soo’s card.' : 'Bite saved.');
      load();
    } catch (e: any) {
      toast(e.message);
    }
  };
  const f = ep.fans;
  return (
    <div className="episode">
      <section className="verdict">
        {ep.sponsored && <span className="ad">Sponsored · #ad</span>}
        <p className="eyebrow">{published ? 'First Bite verdict' : 'Picked this week'}</p>
        <div className="verdict-head">
          <DishIcon title={ep.title} size={72} />
          <h1>{ep.title}</h1>
        </div>
        {ep.suggester && <p className="muted">Suggested by {ep.suggester}</p>}
        {published ? (
          <>
            <div className="soo-says">
              <SooMascot mood={ep.cry_level >= 4 ? 'cry' : 'happy'} size={84} />
              <div>
                <div>
                  <strong>Soo</strong> <Stars value={ep.stars} size={26} /> <span className="big-num">{ep.stars.toFixed(1)}</span>
                </div>
                <div>
                  Cry level {ep.cry_level}/5 <Drops n={ep.cry_level} />
                </div>
                <p className="quote">“{ep.one_liner}”</p>
              </div>
            </div>
            <div className="compare">
              {f && f.average != null ? (
                <h2>
                  Soo ★{ep.stars.toFixed(1)} · Fans ★{f.average.toFixed(1)} <span className="muted">({f.bites} bites)</span>
                </h2>
              ) : (
                <h2>Not enough bites yet {f ? `(${f.bites})` : ''}</h2>
              )}
              {f && (
                <>
                  <CryBars dist={f.cryDistribution} />
                  {f.topLines.length > 0 && (
                    <ul className="fan-lines">
                      {f.topLines.map((l: string) => (
                        <li key={l}>“{l}”</li>
                      ))}
                    </ul>
                  )}
                  <p className="muted small">
                    {f.blindBites} Blind Bites rated before the video · {f.cantGet} fans said “can’t get it here” · self-reported ratings
                  </p>
                </>
              )}
              {ep.myBadges?.length > 0 && <p className="badges">{ep.myBadges.map((b: string) => (
                    <Award key={b} kind={b} />
                  ))}</p>}
            </div>
            <div className="row">
              {ep.video_url && (
                <a className="btn ghost" href={ep.video_url} target="_blank" rel="noreferrer">
                  Watch the video
                </a>
              )}
              <a className="btn ghost" href={`/api/episodes/${id}/card.svg`} target="_blank" rel="noreferrer">
                Share image (1080×1920)
              </a>
            </div>
          </>
        ) : (
          <div className="blind">
            <SooMascot mood="wow" size={84} />
            <p>
              Soo hasn’t posted her verdict yet. Ratings stay <strong>blind</strong> until her card is out, so nobody copies anybody.
            </p>
            <p className="big-num">{ep.bites} fans bit along so far</p>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Bite Along</h2>
        {ep.myBite ? (
          <p>
            You {ep.myBite.cant_get ? 'said you can’t get it here' : `rated it ${Number(ep.myBite.stars)}★`} {ep.myBite.phase === 'blind' ? '· Blind Bite' : '· After video'}. One bite per account.
          </p>
        ) : published && ep.biteClosesAt && new Date(ep.biteClosesAt) < new Date() ? (
          <p className="muted">Bite Along for this episode has closed.</p>
        ) : (
          <>
            <p className="muted">Ate {ep.title} yourself? Rate it {published ? '(it will be marked “After video”)' : 'before you see Soo’s verdict'}.</p>
            <StarInput value={stars} onChange={setStars} />
            <CryInput value={cry} onChange={setCry} />
            <input value={line} maxLength={80} onChange={(e) => setLine(e.target.value)} placeholder="One line about it (80 characters)" />
            <div className="row">
              <button className="btn primary" disabled={!stars || !cry} onClick={() => submit(false)}>
                Save my bite
              </button>
              <button className="btn ghost" onClick={() => submit(true)}>
                Can’t get it here
              </button>
            </div>
            <p className="muted small">Self-reported, no prizes attached. Mind your own allergies.</p>
          </>
        )}
      </section>
    </div>
  );
}
