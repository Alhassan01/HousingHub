import React, { useEffect, useState } from 'react';
import { api, money, label, fmtDate, asset } from '../api.js';
const AV = ['AVAILABLE', 'RESERVED', 'RENTED', 'SOLD', 'LEASED', 'UNAVAILABLE'];
export default function Dashboard({ user, go, notify }) {
  const [ps, setPs] = useState([]), [gi, setGi] = useState([]), [org, setOrg] = useState(null), [pw, setPw] = useState({}), [edit, setEdit] = useState(null);
  const load = async () => {
    try { setPs((await api('/my/properties')).properties); setGi((await api('/my/guest-inquiries')).inquiries); if (user.role === 'ORGANIZATION') setOrg((await api('/organizations/me')).organization || {}); }
    catch (e) { notify(e.message); }
  };
  useEffect(() => { load(); }, []);
  const patch = async (id, body) => { try { await api('/properties/' + id, { method: 'PATCH', body }); load(); } catch (e) { notify(e.message); } };
  async function saveOrg(e) { e.preventDefault(); try { const d = await api('/organizations', { method: 'POST', body: org }); setOrg(d.organization); notify(d.message); } catch (x) { notify(x.message); } }
  async function chPw(e) { e.preventDefault(); try { await api('/auth/password', { method: 'POST', body: pw }); notify('Password updated'); e.target.reset(); } catch (x) { notify(x.message); } }
  const o = k => e => setOrg({ ...org, [k]: e.target.value });
  return <main className="content"><span className="eyebrow">ADVERTISER DASHBOARD</span><h2>My listings</h2>
    <div className="x-panel x-scroll"><table className="x-tbl"><thead><tr><th>Property</th><th>Price</th><th>Review status</th><th>Availability</th><th /></tr></thead><tbody>
      {ps.map(p => <tr key={p.id}><td><a onClick={() => go('property', p.id)}>{p.title}</a><br /><small>{p.location_text}</small></td>
        <td>{money(p.price, p.currency)} <span className={p.price_status === 'FINAL' ? 'x-final x-badge' : 'x-neg x-badge'}>{label(p.price_status)}</span></td>
        <td><span className="x-badge">{label(p.listing_status)}</span></td>
        <td><select value={p.availability_status} onChange={e => patch(p.id, { availability_status: e.target.value })}>{AV.map(a => <option key={a} value={a}>{label(a)}</option>)}</select></td>
        <td><a onClick={() => setEdit(edit === p.id ? null : p.id)}>Photos ({p.images?.length || 0})</a>{p.listing_status === 'ARCHIVED' ? <> · <a onClick={() => patch(p.id, { listing_status: 'PUBLISHED' })}>Republish</a></> : p.listing_status === 'PUBLISHED' ? <> · <a onClick={() => patch(p.id, { listing_status: 'ARCHIVED' })}>Archive</a></> : null}</td></tr>)}
      {!ps.length && <tr><td colSpan="5">No listings yet. <a onClick={() => go('post')}>Post your first property</a>.</td></tr>}</tbody></table></div>
    {edit && ps.find(x => x.id === edit) && <PhotoManager p={ps.find(x => x.id === edit)} notify={notify} reload={load} />}
    <h2>Messages from visitors (no account)</h2>
    <div className="x-panel">{gi.length ? gi.map(i => <p key={i.id}><b>{i.name}</b> about <i>{i.property?.title}</i>: {i.message}<br /><small>{i.phone} {i.email} · {fmtDate(i.createdAt)}</small></p>) : 'None yet. Chats from signed-in clients appear under Messages.'}</div>
    {user.role === 'ORGANIZATION' && org && <form className="x-panel" onSubmit={saveOrg}><h3>Organization profile {org.verification_status && <span className="x-badge">{label(org.verification_status)}</span>}</h3>
      <div className="x-grid"><label>Organization name<input required value={org.organization_name || ''} onChange={o('organization_name')} /></label>
        <label>Registration number<input value={org.registration_number || ''} onChange={o('registration_number')} /></label><label>Address<input value={org.address || ''} onChange={o('address')} /></label>
        <label>Website<input value={org.website || ''} onChange={o('website')} /></label></div><button className="primary" style={{ marginTop: 10 }}>Save for verification</button></form>}
    <form className="x-panel" onSubmit={chPw}><h3>Change password</h3><div className="x-grid"><label>Current<input type="password" required onChange={e => setPw({ ...pw, old_password: e.target.value })} /></label>
      <label>New (8+ characters)<input type="password" minLength="8" required onChange={e => setPw({ ...pw, new_password: e.target.value })} /></label></div><button className="primary" style={{ marginTop: 10 }}>Update</button></form>
  </main>;
}

function PhotoManager({ p, notify, reload }) {
  const [busy, setBusy] = useState(false), imgs = p.images || [];
  const run = async fn => { setBusy(true); try { const d = await fn(); notify(d.message); await reload(); } catch (e) { notify(e.message); } setBusy(false); };
  function add(e) {
    const list = [...e.target.files]; e.target.value = '';
    const ok = list.filter(f => /^image\/(jpeg|png|webp|gif)$/.test(f.type) && f.size <= 5e6);
    if (ok.length < list.length) notify('Some files were skipped: only JPG, PNG, WEBP or GIF images up to 5 MB are allowed.');
    if (!ok.length) return;
    if (imgs.length + ok.length > 10) return notify(`A listing can have at most 10 photos (it has ${imgs.length}).`);
    const fd = new FormData(); ok.forEach(f => fd.append('images', f));
    run(() => api(`/properties/${p.id}/images`, { method: 'POST', form: fd }));
  }
  return <div className="x-panel"><h3>Photos for “{p.title}” <span className="x-badge">{imgs.length}/10</span></h3>
    <p className="muted">The first photo is the cover shown in search results. Clients can browse all photos on the property page.</p>
    <div className="x-thumbs">{imgs.map((u, k) => <figure key={u} className="x-thumb"><img src={asset(u)} alt="" />{k === 0 && <span className="x-cover">Cover</span>}
      <figcaption>{k !== 0 ? <a onClick={() => !busy && run(() => api(`/properties/${p.id}/images/cover`, { method: 'PATCH', body: { url: u } }))}>Make cover</a> : <span />}
        <a onClick={() => !busy && confirm('Remove this photo?') && run(() => api(`/properties/${p.id}/images`, { method: 'DELETE', body: { url: u } }))}>Remove</a></figcaption></figure>)}</div>
    {!imgs.length && <p className="muted">No photos yet. Listings with photos get far more enquiries.</p>}
    {imgs.length < 10 && <label className="x-addbtn"><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden disabled={busy} onChange={add} />{busy ? 'Uploading…' : '+ Add photos'}</label>}</div>;
}
