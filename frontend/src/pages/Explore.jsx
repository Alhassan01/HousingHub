import React, { useEffect, useState } from 'react';
import { Search, Home, MapPin, ArrowRight, BadgeCheck, Building2, Phone, Mail, Camera, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api, money, asset, label } from '../api.js';
const TYPES = ['HOUSE', 'APARTMENT', 'SHOP', 'OFFICE', 'WAREHOUSE', 'LAND', 'OTHER'];
export const per = p => (p.payment_period && p.payment_period !== 'ONCE' ? `/ ${p.payment_period.toLowerCase()}` : '');
export const Terms = ({ p }) => <span className={p.price_status === 'FINAL' ? 'x-final' : 'x-neg'}>{p.price_status === 'FINAL' ? 'Final price' : 'Negotiable'}</span>;
function Card({ p, go }) {
  return <article className="property" onClick={() => go('property', p.id)}>
    <div className="photo">{p.cover_image ? <img src={asset(p.cover_image)} alt={p.title} /> : <div className="photoPlaceholder"><Home size={35} /><span>No photo</span></div>}<span className="typeTag">{label(p.property_type)}</span>{p.image_count > 1 && <span className="x-photos"><Camera size={13} /> {p.image_count}</span>}</div>
    <div className="propertyBody"><div className="price">{money(p.price, p.currency)} <small>{per(p)}</small></div>
      <div className="propTitle">{p.title}</div><div className="location"><MapPin size={14} />{p.location_text}</div>
      <div className="chips"><span>{label(p.transaction_type)}</span><Terms p={p} />{p.bedrooms != null && <span>{p.bedrooms} beds</span>}</div>
      <div className="propertyFoot"><span>{label(p.posted_by)}: {p.organization_name || p.advertiser?.full_name}{p.verified && <BadgeCheck size={14} className="x-ver" />}</span><button>View <ArrowRight size={15} /></button></div></div></article>;
}
export default function Explore({ go }) {
  const [f, setF] = useState({}), [d, setD] = useState({ properties: [], total: 0, page: 1, limit: 12 }), [err, setErr] = useState('');
  const load = async (page = 1) => { try { const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), page }); setD(await api('/properties?' + q)); setErr(''); } catch (e) { setErr(e.message); } };
  useEffect(() => { load(); }, []);
  const s = k => e => setF({ ...f, [k]: e.target.value });
  const pages = Math.max(1, Math.ceil(d.total / d.limit));
  return <>
    <section className="hero"><div className="heroText"><span className="eyebrow">FIND YOUR PLACE IN SIERRA LEONE</span><h1>Find a place to<br /><em>call your own.</em></h1>
      <p>Rent, lease or buy houses, apartments, shops, warehouses and land. Contact owners and agents directly.</p></div>
      <div className="searchPanel"><div className="searchTitle"><Search size={18} /> Search properties</div>
        <div className="searchFields">
          <input placeholder="Keyword" onChange={s('q')} /><input placeholder="Location e.g. Freetown, Bo..." onChange={s('location')} />
          <select onChange={s('type')}><option value="">All property types</option>{TYPES.map(x => <option key={x} value={x}>{label(x)}</option>)}</select>
          <select onChange={s('transaction')}><option value="">Rent, lease or buy</option><option value="RENT">Rent</option><option value="LEASE">Lease</option><option value="SALE">Buy (for sale)</option></select>
          <input type="number" min="0" placeholder="Min price" onChange={s('min_price')} /><input type="number" min="0" placeholder="Max price" onChange={s('max_price')} />
          <input type="number" min="0" placeholder="Min bedrooms" onChange={s('bedrooms')} />
          <select onChange={s('price_status')}><option value="">Negotiable or final</option><option value="NEGOTIABLE">Negotiable</option><option value="FINAL">Final price</option></select>
          <select onChange={s('sort')}><option value="">Newest</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select>
          <button className="primary" onClick={() => load(1)}>Search <ArrowRight size={17} /></button></div></div></section>
    <main className="content"><div className="sectionHead"><div><span className="eyebrow">EXPLORE LISTINGS</span><h2>Properties for you</h2></div><span className="count">{d.total} listings</span></div>
      {err && <p className="x-err">{err}</p>}
      {d.properties.length ? <div className="cards">{d.properties.map(p => <Card key={p.id} p={p} go={go} />)}</div>
        : <div className="empty"><Building2 size={34} /><h3>No properties found</h3><p>Try another search or advertise one yourself.</p><button className="primary" onClick={() => go('post')}>Post a property</button></div>}
      {pages > 1 && <div className="x-pager"><button className="outline" disabled={d.page <= 1} onClick={() => load(d.page - 1)}>← Prev</button><span>Page {d.page} of {pages}</span><button className="outline" disabled={d.page >= pages} onClick={() => load(d.page + 1)}>Next →</button></div>}
    </main></>;
}
function Gallery({ images, title }) {
  const [i, setI] = useState(0), [open, setOpen] = useState(false), [x0, setX0] = useState(null), n = images.length;
  const step = d => setI(v => (v + d + n) % n);
  useEffect(() => { setI(0); }, [images.join('|')]);
  useEffect(() => {
    if (!open) return;
    const k = e => { if (e.key === 'Escape') setOpen(false); if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [open, n]);
  if (!n) return <div className="photoPlaceholder x-noimg"><Home size={40} /><span>No photos yet</span></div>;
  const stop = f => e => { e.stopPropagation(); f(); };
  return <>
    <div className="x-hero" onTouchStart={e => setX0(e.touches[0].clientX)} onTouchEnd={e => { if (x0 !== null && Math.abs(e.changedTouches[0].clientX - x0) > 40) step(e.changedTouches[0].clientX < x0 ? 1 : -1); setX0(null); }}>
      <img className="x-main" src={asset(images[i])} alt={`${title} — photo ${i + 1}`} onClick={() => setOpen(true)} />
      {n > 1 && <><button type="button" className="x-nav l" aria-label="Previous photo" onClick={() => step(-1)}><ChevronLeft size={22} /></button>
        <button type="button" className="x-nav r" aria-label="Next photo" onClick={() => step(1)}><ChevronRight size={22} /></button></>}
      <span className="x-count"><Camera size={14} /> {i + 1} / {n}</span></div>
    {n > 1 && <div className="x-gallery">{images.map((u, k) => <img key={u} className={k === i ? 'on' : ''} src={asset(u)} alt={`Photo ${k + 1}`} onClick={() => setI(k)} />)}</div>}
    {open && <div className="x-lightbox" onClick={() => setOpen(false)}>
      <button type="button" className="x-nav x-lb-close" aria-label="Close" onClick={stop(() => setOpen(false))}><X size={22} /></button>
      <img src={asset(images[i])} alt="" onClick={e => e.stopPropagation()} />
      {n > 1 && <><button type="button" className="x-nav l" aria-label="Previous photo" onClick={stop(() => step(-1))}><ChevronLeft size={24} /></button>
        <button type="button" className="x-nav r" aria-label="Next photo" onClick={stop(() => step(1))}><ChevronRight size={24} /></button></>}
      <span className="x-count">{i + 1} / {n}</span></div>}
  </>;
}
export function Detail({ id, user, go, notify }) {
  const [p, setP] = useState(null), [msg, setMsg] = useState('Hello, is this property still available?'), [g, setG] = useState({}), [err, setErr] = useState('');
  useEffect(() => { api('/properties/' + id).then(d => setP(d.property)).catch(e => setErr(e.message)); }, [id]);
  if (err) return <main className="content"><p className="x-err">{err}</p><button className="outline" onClick={() => go('home')}>← Back</button></main>;
  if (!p) return <main className="content">Loading…</main>;
  async function chat() { if (!user) { notify('Sign in to chat with the advertiser.'); return go('account'); } try { const r = await api('/enquiries', { method: 'POST', body: { property_id: p.id, message: msg } }); go('messages', r.conversation_id); } catch (e) { notify(e.message); } }
  async function guest(e) { e.preventDefault(); try { await api(`/properties/${p.id}/inquiries`, { method: 'POST', body: g }); notify('Message sent to the advertiser.'); setG({}); e.target.reset(); } catch (x) { notify(x.message); } }
  const gs = k => e => setG({ ...g, [k]: e.target.value });
  return <main className="content"><a onClick={() => go('home')}>← Back to results</a>
    <div className="x-two"><div>
      <Gallery images={p.images || []} title={p.title} />
      <h2>{p.title}</h2><div className="price">{money(p.price, p.currency)} <small>{per(p)}</small></div>
      <div className="chips"><span>{label(p.transaction_type)}</span><span>{label(p.property_type)}</span><Terms p={p} /><span>{label(p.availability_status)}</span></div>
      <p><MapPin size={14} /> {p.location_text}</p>
      <p>{[p.bedrooms != null && `${p.bedrooms} bedrooms`, p.bathrooms != null && `${p.bathrooms} bathrooms`, p.area_sqm && `${p.area_sqm} m²`, p.deposit_amount && `Deposit ${money(p.deposit_amount, p.currency)}`].filter(Boolean).join(' · ')}</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{p.description}</p></div>
    <div><div className="x-panel"><h3>Contact the {p.posted_by === 'AGENT' ? 'agent' : 'owner'}</h3>
      <p><b>{p.contact_name}</b>{p.organization_name && <> · {p.organization_name}{p.verified && <BadgeCheck size={14} className="x-ver" />}</>}</p>
      {p.contact_phone && <p><Phone size={14} /> <a href={`tel:${p.contact_phone}`}>{p.contact_phone}</a></p>}
      {p.contact_email && <p><Mail size={14} /> <a href={`mailto:${p.contact_email}`}>{p.contact_email}</a></p>}
      {p.posted_by === 'AGENT' && p.owner_phone && <p>Owner (direct): <a href={`tel:${p.owner_phone}`}>{p.owner_phone}</a></p>}</div>
      <div className="x-panel"><h3>Chat (sign-in required)</h3><textarea rows="3" style={{ width: '100%' }} value={msg} onChange={e => setMsg(e.target.value)} /><button className="primary full" onClick={chat}>Start chat</button></div>
      <form className="x-panel" onSubmit={guest}><h3>Quick message (no account)</h3>
        <input required placeholder="Your name" style={{ width: '100%', marginBottom: 6 }} onChange={gs('name')} /><input placeholder="Phone" style={{ width: '100%', marginBottom: 6 }} onChange={gs('phone')} />
        <input placeholder="Email" style={{ width: '100%', marginBottom: 6 }} onChange={gs('email')} /><textarea required rows="3" placeholder="Message" style={{ width: '100%' }} onChange={gs('message')} /><button className="primary full">Send</button></form></div></div></main>;
}
