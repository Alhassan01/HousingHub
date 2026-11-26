import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ImagePlus } from 'lucide-react';
import { api, label } from '../api.js';
const TYPES = ['HOUSE', 'APARTMENT', 'SHOP', 'OFFICE', 'WAREHOUSE', 'LAND', 'OTHER'];
const MAX = 10, OKTYPE = /^image\/(jpeg|png|webp|gif)$/;
export default function Post({ user, go, notify }) {
  const [tx, setTx] = useState('RENT'), [busy, setBusy] = useState(false), [files, setFiles] = useState([]);
  const previews = useMemo(() => files.map(f => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach(u => URL.revokeObjectURL(u)), [previews]);
  if (!['OWNER', 'AGENT', 'ORGANIZATION'].includes(user.role)) return <main className="formPage"><p className="callout">Only owner, agent and organization accounts can post properties.</p></main>;
  function pick(e) {
    const list = [...e.target.files]; e.target.value = ''; const errs = [], ok = [];
    for (const f of list) {
      if (!OKTYPE.test(f.type)) errs.push(`${f.name}: not a JPG, PNG, WEBP or GIF image`);
      else if (f.size > 5e6) errs.push(`${f.name}: larger than 5 MB`);
      else if (files.some(x => x.name === f.name && x.size === f.size) || ok.some(x => x.name === f.name && x.size === f.size)) errs.push(`${f.name}: already added`);
      else ok.push(f);
    }
    const merged = [...files, ...ok]; if (merged.length > MAX) errs.push(`Only ${MAX} photos are allowed per listing`);
    setFiles(merged.slice(0, MAX)); if (errs.length) notify(errs.join(' · '));
  }
  const remove = k => setFiles(files.filter((_, i) => i !== k));
  const makeCover = k => setFiles([files[k], ...files.filter((_, i) => i !== k)]);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try { const fd = new FormData(e.target); files.forEach(f => fd.append('images', f)); const d = await api('/properties', { method: 'POST', form: fd }); notify(d.message); go('dashboard'); }
    catch (x) { notify(x.message); } setBusy(false);
  }
  return <main className="formPage"><form className="formCard wide" onSubmit={submit}>
    <span className="eyebrow">ADVERTISE</span><h2>Post a property</h2><p>Houses, apartments, shops, warehouses and land for rent, lease or sale.</p>
    <label>Title<input name="title" required placeholder="e.g. Spacious 3-bedroom house" /></label>
    <label>Description<textarea name="description" rows="4" /></label>
    <div className="two"><label>Property type<select name="property_type">{TYPES.map(x => <option key={x} value={x}>{label(x)}</option>)}</select></label>
      <label>Offer<select name="transaction_type" value={tx} onChange={e => setTx(e.target.value)}><option value="RENT">Rent</option><option value="LEASE">Lease</option><option value="SALE">Sale</option></select></label></div>
    <div className="two"><label>Price<input name="price" type="number" min="1" required /></label><label>Currency<select name="currency"><option>SLE</option><option>USD</option></select></label></div>
    <div className="two"><label>Price terms (required)<select name="price_status" required><option value="NEGOTIABLE">Negotiable</option><option value="FINAL">Final price</option></select></label>
      {tx !== 'SALE' && <label>Payment period<select name="payment_period"><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option><option value="WEEKLY">Weekly</option><option value="DAILY">Daily</option></select></label>}</div>
    <div className="two"><label>Deposit (optional)<input name="deposit_amount" type="number" min="0" /></label><label>Location<input name="location_text" required placeholder="Town, neighbourhood, district" /></label></div>
    <div className="two"><label>Bedrooms<input name="bedrooms" type="number" min="0" /></label><label>Bathrooms<input name="bathrooms" type="number" min="0" /></label></div>
    <div className="two"><label>Floor/land area (m²)<input name="area_sqm" type="number" min="0" /></label>
      <label>Posting as<select name="posted_by" defaultValue={user.role === 'AGENT' ? 'AGENT' : 'OWNER'}><option value="OWNER">Owner (direct)</option><option value="AGENT">Agent</option></select></label></div>
    <div className="two"><label>Contact name<input name="contact_name" defaultValue={user.full_name} /></label><label>Contact phone<input name="contact_phone" defaultValue={user.phone || ''} /></label></div>
    <div className="two"><label>Contact email<input name="contact_email" defaultValue={user.email} /></label><label>Owner phone (if agent, optional)<input name="owner_phone" /></label></div>
    <div><b>Photos</b> <span className="x-badge">{files.length}/{MAX}</span>
      <label className="x-drop"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={pick} disabled={files.length >= MAX} />
        <ImagePlus size={28} /><span><b>Click to choose photos</b> (select several at once)</span><small>JPG, PNG, WEBP or GIF · up to 5 MB each · the first photo is the cover</small></label>
      {!!files.length && <div className="x-thumbs">{previews.map((u, k) => <figure className="x-thumb" key={u}><img src={u} alt="" />{k === 0 && <span className="x-cover">Cover</span>}
        <button type="button" className="x-x" aria-label="Remove photo" onClick={() => remove(k)}>×</button>
        <figcaption>{k !== 0 ? <a onClick={() => makeCover(k)}>Make cover</a> : <span />}<span className="muted">{(files[k].size / 1048576).toFixed(1)} MB</span></figcaption></figure>)}</div>}</div>
    <button className="primary full" disabled={busy}>{busy ? 'Publishing…' : 'Publish property'} <ArrowRight size={17} /></button>
  </form></main>;
}
