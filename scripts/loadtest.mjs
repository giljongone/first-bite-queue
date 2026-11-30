// Small load test for the live demo (Node 20+, no dependencies).
// usage: node scripts/loadtest.mjs https://first-bite-queue.onrender.com 30 20
// Mix: 70% ranking, 20% episodes, 10% health; plus one signed-in fan voting in a loop to show the
// abuse guard (HTTP 429) kicking in. Prints throughput, latency percentiles and status counts.
const [base = 'http://localhost:5301', seconds = '30', concurrency = '20'] = process.argv.slice(2);
let until = 0;
const lat = [];
const status = new Map();
const bump = (k) => status.set(k, (status.get(k) ?? 0) + 1);

async function hit(path, init) {
  const t = performance.now();
  try {
    const r = await fetch(base + path, init);
    await r.arrayBuffer();
    lat.push(performance.now() - t);
    bump(r.status);
    return r;
  } catch {
    bump('error');
  }
}

async function reader() {
  while (Date.now() < until) {
    const x = Math.random();
    await hit(x < 0.7 ? '/api/ranking' : x < 0.9 ? '/api/episodes' : '/healthz');
  }
}

async function voter() {
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'demo-fan-leo' }) });
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
  const ranking = await (await fetch(base + '/api/ranking', { headers: { cookie } })).json();
  const target = ranking.items[ranking.items.length - 1].cluster_id;
  const votes = { ok: 0, limited: 0 };
  while (Date.now() < until) {
    const r = await hit(`/api/clusters/${target}/vote`, { method: 'POST', headers: { cookie } });
    if (r?.status === 429) votes.limited++;
    else if (r?.ok) votes.ok++;
    await hit(`/api/clusters/${target}/vote`, { method: 'DELETE', headers: { cookie } });
  }
  return votes;
}

// warm up a sleeping free instance first
await hit('/healthz');
lat.length = 0;
status.clear();
const started = Date.now();
until = started + Number(seconds) * 1000;
const [votes] = await Promise.all([voter(), ...Array.from({ length: Number(concurrency) }, reader)]);
const secs = (Date.now() - started) / 1000;
lat.sort((a, b) => a - b);
const p = (q) => lat[Math.min(lat.length - 1, Math.floor(q * lat.length))]?.toFixed(0);
console.log(JSON.stringify({
  target: base,
  durationSeconds: Number(secs.toFixed(1)),
  concurrency: Number(concurrency),
  requests: lat.length,
  requestsPerSecond: Number((lat.length / secs).toFixed(1)),
  latencyMs: { p50: Number(p(0.5)), p95: Number(p(0.95)), p99: Number(p(0.99)), max: Number(lat[lat.length - 1]?.toFixed(0)) },
  statuses: Object.fromEntries(status),
  voteLoop: votes,
}, null, 2));
