import React, { useEffect, useState } from 'react';
import { api, money, label, fmtDate } from '../api.js';
import { Thread } from './Messages.jsx';
import { Users as UsersIcon, Home, Building2, Hotel, CreditCard, MessageCircle, Mail, Inbox, CalendarCheck, RefreshCw } from 'lucide-react';
const TABS = ['overview', 'users', 'listings', 'organizations', 'hotels', 'plans', 'payments', 'chats', 'settings', 'audit'];
const Tbl = ({ head, rows }) => <div className="x-panel x-scroll"><table className="x-tbl"><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}{!rows.length && <tr><td colSpan={head.length}>Nothing here yet.</td></tr>}</tbody></table></div>;
const Sel = ({ v, opts, on }) => <select value={v} onChange={e => on(e.target.value)}>{opts.map(o => <option key={o} value={o}>{label(o)}</option>)}</select>;
function useData(path) { const [d, setD] = useState(null); const reload = () => api(path).then(setD).catch(e => setD({ error: e.message })); useEffect(() => { setD(null); reload(); }, [path]); return [d, reload]; }

export default function Admin({ user, notify }) {
  const [tab, setTab] = useState('overview');
  return <main className="content"><span className="eyebrow">ADMINISTRATION</span><h2>Admin panel</h2>
    <div className="x-tabs">{TABS.map(t => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{label(t)}</button>)}</div>
    {tab === 'overview' && <Overview setTab={setTab} />}{tab === 'users' && <Users me={user} notify={notify} />}{tab === 'listings' && <Listings notify={notify} />}
    {tab === 'organizations' && <Orgs notify={notify} />}{tab === 'hotels' && <Hotels notify={notify} />}{tab === 'plans' && <Plans notify={notify} />}
    {tab === 'payments' && <Payments notify={notify} />}{tab === 'chats' && <Chats user={user} />}{tab === 'settings' && <Settings notify={notify} />}{tab === 'audit' && <Audit />}</main>;
}
const Err = ({ d }) => (d?.error ? <p className="x-err">{d.error}</p> : null);
const PAL = ['#24634d', '#d68a4a', '#4f8fc0', '#9b6bb5', '#c75d5d', '#8a9a5b', '#64716a'];
const sum = o => Object.values(o || {}).reduce((a, b) => a + b, 0);
function Stat({ icon: Icon, text, value, onClick, warn, tone = 'green' }) {
  const Tag = onClick ? 'button' : 'div', active = warn && value > 0;
  const cls = 'x-stat t-' + (warn ? (active ? 'amber' : 'green') : tone) + (onClick ? ' click' : '') + (active ? ' warn' : '');
  return <Tag type={onClick ? 'button' : undefined} className={cls} onClick={onClick}>
    <span className="x-stat-ic"><Icon size={20} /></span><span className="x-stat-v">{value}</span><span className="x-stat-l">{text}</span>{onClick && <span className="x-stat-go">View →</span>}</Tag>;
}
function Breakdown({ title, data }) {
  const total = sum(data);
  return <div className="x-panel"><h3>{title}</h3>{total ? <>
    <div className="x-bar">{Object.entries(data).map(([k, v], i) => <span key={k} title={`${label(k)}: ${v}`} style={{ width: `${(v / total) * 100}%`, background: PAL[i % PAL.length] }} />)}</div>
    <ul className="x-legend">{Object.entries(data).map(([k, v], i) => <li key={k}><i style={{ background: PAL[i % PAL.length] }} />{label(k)}<b>{v}</b></li>)}</ul></> : <p className="muted">No data yet.</p>}</div>;
}
function Overview({ setTab }) {
  const [d, reload] = useData('/admin/overview'); if (!d) return <p>Loading…</p>; if (d.error) return <Err d={d} />;
  const todo = (d.properties?.PENDING || 0) + d.pending_organizations + d.pending_hotels + d.pending_payments;
  return <>
    <div className="x-ovhead"><p className="muted" style={{ margin: 0 }}>{todo ? `${todo} item(s) need your attention` : 'Everything is up to date'}</p><button className="outline" onClick={reload}><RefreshCw size={15} /> Refresh</button></div>
    <h3 className="x-sec">Platform</h3>
    <div className="x-stats">
      <Stat tone="blue" icon={UsersIcon} text="Total users" value={sum(d.users)} onClick={() => setTab('users')} />
      <Stat tone="green" icon={Home} text="Published listings" value={d.properties?.PUBLISHED || 0} onClick={() => setTab('listings')} />
      <Stat tone="purple" icon={CalendarCheck} text="Hotel bookings" value={sum(d.bookings)} />
      <Stat tone="teal" icon={MessageCircle} text="Conversations" value={d.conversations} onClick={() => setTab('chats')} />
      <Stat tone="blue" icon={Mail} text="Chat messages" value={d.messages} />
      <Stat tone="rose" icon={Inbox} text="Visitor messages" value={d.guest_inquiries} /></div>
    <h3 className="x-sec">Needs attention</h3>
    <div className="x-stats">
      <Stat warn icon={Home} text="Listings to review" value={d.properties?.PENDING || 0} onClick={() => setTab('listings')} />
      <Stat warn icon={Building2} text="Organizations to verify" value={d.pending_organizations} onClick={() => setTab('organizations')} />
      <Stat warn icon={Hotel} text="Hotels to approve" value={d.pending_hotels} onClick={() => setTab('hotels')} />
      <Stat warn icon={CreditCard} text="Payments to verify" value={d.pending_payments} onClick={() => setTab('payments')} /></div>
    <h3 className="x-sec">Breakdown</h3>
    <div className="x-cols"><Breakdown title="Users by role" data={d.users} /><Breakdown title="Listings by status" data={d.properties} /><Breakdown title="Bookings by status" data={d.bookings} /></div></>;
}
function Users({ me, notify }) {
  const [d, reload] = useData('/admin/users'); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const act = async (fn) => { try { await fn(); reload(); } catch (e) { notify(e.message); } };
  const upd = (id, body) => act(() => api('/admin/users/' + id, { method: 'PATCH', body }));
  return <Tbl head={['Name', 'Email', 'Phone', 'Role', 'Status', '']} rows={d.users.map(u => [u.full_name, u.email, u.phone,
    <Sel v={u.role} opts={['CLIENT', 'OWNER', 'AGENT', 'ORGANIZATION', 'HOTEL', 'ADMIN']} on={v => upd(u.id, { role: v })} />,
    <Sel v={u.account_status} opts={['ACTIVE', 'PENDING', 'SUSPENDED']} on={v => upd(u.id, { account_status: v })} />,
    u.id !== me.id && <a onClick={() => confirm('Delete this user and all their data?') && act(() => api('/admin/users/' + u.id, { method: 'DELETE' }))}>Delete</a>])} />;
}
function Listings({ notify }) {
  const [st, setSt] = useState(''), [d, reload] = useData('/admin/properties' + (st ? '?status=' + st : '')); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const act = async fn => { try { await fn(); reload(); } catch (e) { notify(e.message); } };
  return <><p>Filter: <Sel v={st} opts={['', 'PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED', 'DRAFT']} on={setSt} /></p>
    <Tbl head={['Property', 'Advertiser', 'Price', 'Status', '']} rows={d.properties.map(p => [<>{p.title}<br /><small>{p.location_text}</small></>, `${p.advertiser?.full_name || ''} (${label(p.advertiser?.role)})`,
      `${money(p.price, p.currency)} · ${label(p.price_status)}`, <Sel v={p.listing_status} opts={['PENDING', 'PUBLISHED', 'REJECTED', 'ARCHIVED', 'DRAFT']} on={v => act(() => api('/admin/properties/' + p.id, { method: 'PATCH', body: { listing_status: v } }))} />,
      <a onClick={() => confirm('Delete this listing?') && act(() => api('/admin/properties/' + p.id, { method: 'DELETE' }))}>Delete</a>])} /></>;
}
function Orgs({ notify }) {
  const [d, reload] = useData('/admin/organizations'); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const set = async (id, status) => { try { await api(`/admin/organizations/${id}/verify`, { method: 'PATCH', body: { status } }); reload(); } catch (e) { notify(e.message); } };
  return <Tbl head={['Organization', 'Registration no.', 'Contact', 'Status', '']} rows={d.organizations.map(o => [<>{o.organization_name}<br /><small>{o.address} {o.website}</small></>, o.registration_number, `${o.user?.full_name} ${o.user?.email}`,
    <span className="x-badge">{label(o.verification_status)}</span>, <><a onClick={() => set(o.id, 'VERIFIED')}>Verify</a> · <a onClick={() => set(o.id, 'REJECTED')}>Reject</a></>])} />;
}
function Hotels({ notify }) {
  const [d, reload] = useData('/admin/hotels'); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const set = async (id, approval_status) => { try { await api('/admin/hotels/' + id, { method: 'PATCH', body: { approval_status } }); reload(); } catch (e) { notify(e.message); } };
  return <Tbl head={['Hotel', 'Location', 'Owner', 'Status', '']} rows={d.hotels.map(h => [h.hotel_name, h.location_text, `${h.owner?.full_name} ${h.owner?.email}`, <span className="x-badge">{label(h.approval_status)}</span>,
    <><a onClick={() => set(h.id, 'APPROVED')}>Approve</a> · <a onClick={() => set(h.id, 'REJECTED')}>Reject</a></>])} />;
}
function Plans({ notify }) {
  const [d, reload] = useData('/admin/plans'), [f, setF] = useState({ billing_period: 'MONTHLY', currency: 'SLE' }); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const act = async fn => { try { await fn(); reload(); } catch (e) { notify(e.message); } };
  const s = k => e => setF({ ...f, [k]: e.target.value });
  return <><Tbl head={['Plan', 'Period', 'Price', 'Listings', 'Active']} rows={d.plans.map(p => [p.plan_name, label(p.billing_period), money(p.price, p.currency), p.max_active_listings,
    <a onClick={() => act(() => api('/admin/plans/' + p.id, { method: 'PATCH', body: { is_active: !p.is_active } }))}>{p.is_active ? 'Active — deactivate' : 'Inactive — activate'}</a>])} />
    <form className="x-panel x-grid" onSubmit={e => { e.preventDefault(); act(() => api('/admin/subscription-plans', { method: 'POST', body: f })); }}><h3 className="x-wide">New plan</h3>
      <label>Name<input required onChange={s('plan_name')} /></label><label>Period<select value={f.billing_period} onChange={s('billing_period')}><option value="PER_POST">Per post</option><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option></select></label>
      <label>Price<input type="number" min="0" required onChange={s('price')} /></label><label>Currency<select onChange={s('currency')}><option>SLE</option><option>USD</option></select></label>
      <label>Max active listings<input type="number" min="1" onChange={s('max_active_listings')} /></label><button className="primary">Create plan</button></form></>;
}
function Payments({ notify }) {
  const [d, reload] = useData('/admin/payments'); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  const set = async (id, status) => { try { await api(`/admin/payments/${id}/verify`, { method: 'PATCH', body: { status } }); reload(); } catch (e) { notify(e.message); } };
  return <Tbl head={['User', 'Plan', 'Amount', 'Provider / ref', 'Status', '']} rows={d.payments.map(p => [`${p.user?.full_name} ${p.user?.email}`, p.subscription?.plan?.plan_name, p.amount, `${p.provider} ${p.provider_reference || ''}`,
    <span className="x-badge">{label(p.payment_status)}</span>, p.payment_status === 'PENDING' && <><a onClick={() => set(p.id, 'PAID')}>Mark paid</a> · <a onClick={() => set(p.id, 'FAILED')}>Failed</a></>])} />;
}
function Chats({ user }) {
  const [d] = useData('/admin/conversations'), [cur, setCur] = useState(null); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  return <><Tbl head={['Property', 'Client', 'Advertiser', 'Last message', 'When', '']} rows={d.conversations.map(c => [c.property?.title, c.client?.full_name, c.advertiser?.full_name, c.last_message, fmtDate(c.last_at), <a onClick={() => setCur(c.id)}>Read</a>])} />
    {cur && <Thread id={cur} user={user} readOnly />}</>;
}
function Settings({ notify }) {
  const [d, reload] = useData('/admin/settings'), [f, setF] = useState(null), [pw, setPw] = useState({});
  useEffect(() => { if (d?.settings) setF(d.settings); }, [d]); if (!f) return 'Loading…';
  const save = async e => { e.preventDefault(); try { await api('/admin/settings', { method: 'PUT', body: f }); notify('Settings saved. Reload the page to see the new site name.'); reload(); } catch (x) { notify(x.message); } };
  const chk = (k, text) => <label><span>{text}</span><input type="checkbox" checked={!!f[k]} onChange={e => setF({ ...f, [k]: e.target.checked })} /></label>;
  return <><form className="x-panel x-grid" onSubmit={save}><h3 className="x-wide">System settings</h3>
    <label className="x-wide">Site name<input value={f.site_name} onChange={e => setF({ ...f, site_name: e.target.value })} /></label>
    <label className="x-wide">Announcement banner (blank = none)<input value={f.announcement} onChange={e => setF({ ...f, announcement: e.target.value })} /></label>
    {chk('allow_registration', 'Allow new registrations')}{chk('require_listing_approval', 'Require admin approval before listings go public')}{chk('enforce_subscriptions', 'Require an active subscription to advertise')}<button className="primary">Save settings</button></form>
    <form className="x-panel x-grid" onSubmit={async e => { e.preventDefault(); try { await api('/auth/password', { method: 'POST', body: pw }); notify('Password updated'); e.target.reset(); } catch (x) { notify(x.message); } }}><h3 className="x-wide">Change my password</h3>
      <label>Current<input type="password" required onChange={e => setPw({ ...pw, old_password: e.target.value })} /></label><label>New (8+ characters)<input type="password" minLength="8" required onChange={e => setPw({ ...pw, new_password: e.target.value })} /></label><button className="primary">Update</button></form></>;
}
function Audit() {
  const [d] = useData('/admin/audit'); if (!d) return 'Loading…'; if (d.error) return <Err d={d} />;
  return <Tbl head={['When', 'Admin', 'Action', 'Target', 'Detail']} rows={d.logs.map(l => [new Date(l.createdAt).toLocaleString(), l.actor?.full_name, l.action, l.target, l.detail])} />;
}
