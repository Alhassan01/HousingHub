import React, { useEffect, useState } from 'react';
import { api, money, label, fmtDate } from '../api.js';
export default function Billing({ notify }) {
  const [plans, setPlans] = useState([]), [subs, setSubs] = useState([]), [ref, setRef] = useState({}), [busy, setBusy] = useState(false);
  const load = async () => { try { setPlans((await api('/subscription-plans')).plans); setSubs((await api('/my/subscriptions')).subscriptions); } catch (e) { notify(e.message); } };
  useEffect(() => { load(); }, []);
  const run = async (fn, msg) => { if (busy) return; setBusy(true); try { const d = await fn(); notify(d?.message || msg); } catch (e) { notify(e.message); } await load(); setBusy(false); };
  const DAY = 864e5;
  // what the user already has for each plan decides which button they see (the server enforces the same rules)
  function planState(p) {
    const mine = subs.filter(s => s.plan?.id === p.id);
    if (mine.some(s => s.status === 'PENDING_PAYMENT')) return { off: true, text: 'Payment due — see below' };
    if (mine.some(s => s.effective_status === 'QUEUED')) return { off: true, text: 'Renewal already paid' };
    const live = mine.filter(s => s.effective_status === 'ACTIVE').sort((a, b) => new Date(b.end_date) - new Date(a.end_date))[0];
    if (live && p.billing_period !== 'PER_POST') {
      const left = (new Date(live.end_date) - Date.now()) / DAY;
      return left > 7 ? { off: true, text: `Active until ${fmtDate(live.end_date)}` } : { text: 'Renew' };
    }
    return { text: 'Subscribe' };
  }
  return <main className="content"><span className="eyebrow">ADVERTISING PLANS</span><h2>Choose a plan</h2>
    <div className="cards">{plans.map(p => { const st = planState(p); return <div className="x-panel" key={p.id}><h3>{p.plan_name}</h3>
      <div className="price">{money(p.price, p.currency)} <small>/ {label(p.billing_period)}</small></div><p>{p.description}</p><p>Up to <b>{p.max_active_listings}</b> active listings</p>
      <button className="primary" disabled={st.off || busy} onClick={() => run(() => api('/subscriptions', { method: 'POST', body: { plan_id: p.id } }), 'Subscription created. Submit your payment below.')}>{st.text}</button></div>; })}</div>
    <h2>My subscriptions</h2><div className="x-panel x-scroll"><table className="x-tbl"><thead><tr><th>Plan</th><th>Status</th><th>Period</th><th>Payment</th></tr></thead><tbody>
      {subs.map(s => { const waiting = s.payments.some(p => p.payment_status === 'PENDING'); const paid = s.payments.some(p => p.payment_status === 'PAID'); const r = ref[s.id] || {};
        return <tr key={s.id}><td>{s.plan?.plan_name}<br /><small>{money(s.plan?.price, s.plan?.currency)}</small></td><td><span className="x-badge">{label(s.effective_status || s.status)}</span></td>
          <td>{s.start_date ? `${fmtDate(s.start_date)} → ${fmtDate(s.end_date)}` : '—'}</td>
          <td>{s.payments.map(p => <div key={p.id}><small>{label(p.payment_status)} · {label(p.provider)} {p.provider_reference}</small></div>)}
            {s.status === 'PENDING_PAYMENT' && (waiting ? <p className="muted">Payment submitted — waiting for the administrator to verify it. You do not need to pay again.</p>
              : <div className="x-send"><select value={r.provider || 'MANUAL'} onChange={e => setRef({ ...ref, [s.id]: { ...r, provider: e.target.value } })}><option value="MANUAL">Manual / cash</option><option value="MOBILE_MONEY">Mobile money</option><option value="BANK_TRANSFER">Bank transfer</option></select>
                <input placeholder="Transaction reference" value={r.reference || ''} onChange={e => setRef({ ...ref, [s.id]: { ...r, reference: e.target.value } })} />
                <button className="primary" disabled={busy || paid} onClick={() => run(() => api('/subscription-payments', { method: 'POST', body: { subscription_id: s.id, provider: r.provider || 'MANUAL', reference: r.reference } }), 'Payment submitted for verification')}>Submit payment</button></div>)}</td></tr>; })}
      {!subs.length && <tr><td colSpan="4">No subscriptions yet.</td></tr>}</tbody></table></div>
    <p className="muted">One payment per subscription: a plan that is already paid, or whose payment is awaiting verification, cannot be paid again. Mobile money and bank transfers need the transaction reference.</p></main>;
}
