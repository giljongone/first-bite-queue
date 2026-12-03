import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApp } from '../main';
import { SooMascot } from '../components/ui';
import { enablePush } from '../push';

const CATS = ['Mexican', 'Filipino', 'Korean', 'Indian', 'Japanese', 'Thai', 'Vietnamese', 'Chinese', 'Middle Eastern', 'Southern US', 'Dessert', 'Fast food', 'Other'];

export function SuggestPage() {
  const { me, toast, go } = useApp();
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState('');
  const [guess, setGuess] = useState('Other');
  const [similar, setSimilar] = useState<any[]>([]);
  const [filming, setFilming] = useState<any>(null);
  const [done, setDone] = useState<any>(null);
  useEffect(() => {
    if (!me) go('#/login');
  }, [me]);
  useEffect(() => {
    const t = setTimeout(async () => {
      if (title.trim().length < 3) {
        setSimilar([]);
        setFilming(null);
        return;
      }
      const r = await api(`/api/similar?title=${encodeURIComponent(title)}`);
      setSimilar(r.similar);
      setFilming(r.filming ?? null);
      setGuess(r.category);
    }, 250);
    return () => clearTimeout(t);
  }, [title]);
  const voteInstead = async (s: any) => {
    try {
      await api(`/api/clusters/${s.cluster_id}/vote`, { method: 'POST' });
      toast(`Voted for ${s.title}`);
      go('#/');
    } catch (e: any) {
      toast(e.message);
    }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setDone(await api('/api/suggestions', { body: { title, reason, category: category || guess } }));
    } catch (err: any) {
      toast(err.message);
    }
  };
  if (done)
    return (
      <div className="panel center">
        <SooMascot mood="happy" />
        <h2>{done.merged ? 'Added to an existing request!' : 'Your suggestion is in the queue!'}</h2>
        <p>{done.merged ? 'Other fans asked for the same dish, so your request was merged and their votes count together.' : 'Get your friends to vote before Sunday 11:59 pm ET.'}</p>
        <div className="row center">
          <button className="btn primary" onClick={() => enablePush().then(toast)}>
            Notify me if Soo picks it
          </button>
          <a className="btn ghost" href="#/">
            Back to the queue
          </a>
        </div>
        <p className="muted small">Tip: add this site to your home screen to get alerts on your phone.</p>
      </div>
    );
  return (
    <form className="panel" onSubmit={submit}>
      <h2>Suggest a First Bite</h2>
      <label>
        Dish or restaurant <span className="muted">({title.length}/60)</span>
        <input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Birria tacos" required autoFocus />
      </label>
      {filming && (
        <div className="similar">
          <strong>Soo is already trying {filming.title} this week.</strong>
          <div className="similar-row">
            <span>Rate it blind and bite along instead of suggesting it again.</span>
            <a className="btn small" href={`#/episode/${filming.episode_id}`}>
              Bite along
            </a>
          </div>
        </div>
      )}
      {similar.length > 0 && (
        <div className="similar">
          <strong>Fans already asked for something close:</strong>
          {similar.map((s) => (
            <div key={s.cluster_id} className="similar-row">
              <span>{s.title}</span>
              <button type="button" className="btn small" onClick={() => voteInstead(s)}>
                Vote for this instead
              </button>
            </div>
          ))}
        </div>
      )}
      <label>
        Why should Soo try it? <span className="muted">(optional, {reason.length}/140)</span>
        <textarea value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} rows={2} />
      </label>
      <label>
        Category <span className="muted">(we guessed {guess})</span>
        <select value={category || guess} onChange={(e) => setCategory(e.target.value)}>
          {CATS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <button className="btn primary big" disabled={!title.trim()}>
        Add to the queue
      </button>
      <p className="muted small">Free fans: 3 suggestions a week · Soo Club: 10.</p>
    </form>
  );
}
