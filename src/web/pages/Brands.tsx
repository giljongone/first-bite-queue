import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { useApp } from '../main';
import { DishIcon, Icon, TestPayment } from '../components/ui';

const CATS = ['Mexican', 'Filipino', 'Korean', 'Indian', 'Japanese', 'Thai', 'Vietnamese', 'Chinese', 'Middle Eastern', 'Southern US', 'Dessert', 'Fast food', 'Other'];

export function BrandsPage() {
  const { me, toast, go } = useApp();
  const [board, setBoard] = useState<any>(null);
  const [mine, setMine] = useState<any[]>([]);
  const [form, setForm] = useState({ brand_name: 'Casa Taco Demo', contact: 'partners@casataco.invalid', category: 'Mexican', product: '', desired_week: '', budget: '' });
  const [paying, setPaying] = useState(false);
  const loadMine = () => me?.role === 'brand' && api('/api/brands/requests').then(setMine);
  useEffect(() => {
    api('/api/brands/demand').then(setBoard);
    loadMine();
  }, [me?.id]);
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });
  const max = Math.max(1, ...(board?.categories ?? []).map((c: any) => c.requests));
  return (
    <div className="brands">
      <section className="panel">
        <h1>What LOVE SOO’s fans want to see her taste</h1>
        {board && (
          <p className="research">
            Why this exists: in our study of {board.research.videos} recent videos, {board.research.comments} comments held {board.research.menuRequests} specific menu requests — and the same dishes came back across {board.research.repeatedAcross} videos. Requests were scattered and nobody could count them. Now they are counted.
          </p>
        )}
        <p className="sample-note">
          <strong>Sample data (demo).</strong> The category bars below come from seeded demo suggestions, not from real fan demand. The study above is the real data.
        </p>
        <div className="demand">
          {board?.categories.map((c: any) => (
            <div key={c.category} className="demand-row">
              <div className="demand-label">
                <strong>
                  <DishIcon category={c.category} size={26} /> {c.category}
                </strong>
                <span className="muted small">{c.examples.slice(0, 3).join(' · ')}</span>
              </div>
              <div className="demand-bar">
                <div style={{ width: `${(c.requests / max) * 100}%` }} />
              </div>
              <div className="demand-num">
                {c.requests}
                {c.change != null && <span className={c.change >= 0 ? 'up' : 'down'}>{c.change >= 0 ? `+${c.change}%` : `${c.change}%`}</span>}
              </div>
              <div className="demand-extra small">
                {c.fanAverage != null && <span>Fans ★{c.fanAverage}</span>}
                {c.cantGet > 0 && <span title="Fans who could not find this food nearby"><Icon id="compass" size={16} /> {c.cantGet} can’t get it</span>}
              </div>
            </div>
          ))}
        </div>
        <p className="muted small">Requests in the last 30 days, change vs the 30 days before. Aggregates only — no fan identities are shared.</p>
      </section>

      <section className="panel">
        <h2>Request a First Bite slot</h2>
        <p className="muted">$49 request fee, refunded if Soo declines. Accepted spots carry a Sponsored / #ad label automatically.</p>
        {me?.role !== 'brand' ? (
          <button className="btn primary" onClick={() => go('#/login')}>
            Sign in as a brand (demo)
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPaying(true);
            }}
          >
            <div className="grid2">
              <label>
                Brand
                <input value={form.brand_name} onChange={set('brand_name')} required />
              </label>
              <label>
                Contact
                <input value={form.contact} onChange={set('contact')} required />
              </label>
              <label>
                Category
                <select value={form.category} onChange={set('category')}>
                  {CATS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Product
                <input value={form.product} onChange={set('product')} placeholder="e.g. Birria kit" required />
              </label>
              <label>
                Preferred week
                <input value={form.desired_week} onChange={set('desired_week')} placeholder="e.g. week of Dec 14" />
              </label>
              <label>
                Budget (USD)
                <input type="number" min={1} value={form.budget} onChange={set('budget')} required />
              </label>
            </div>
            <button className="btn primary">Continue to $49 fee</button>
          </form>
        )}
        {mine.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Budget</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((r) => (
                <tr key={r.id}>
                  <td>{r.product}</td>
                  <td>{money(r.budget_cents)}</td>
                  <td>
                    <span className={`status ${r.status}`}>{r.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {paying && (
        <TestPayment
          title="First Bite request fee"
          amount="$49.00"
          lines={[`${form.product} · ${form.category}`, 'Refunded automatically if declined']}
          onCancel={() => setPaying(false)}
          onConfirm={async () => {
            try {
              await api('/api/brands/requests', { body: { ...form, budget: Number(form.budget) } });
              toast('Request sent to Soo’s team.');
              setForm({ ...form, product: '', budget: '' });
              loadMine();
            } catch (e: any) {
              toast(e.message);
            }
            setPaying(false);
          }}
        />
      )}
    </div>
  );
}
