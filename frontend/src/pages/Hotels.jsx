import React, { useEffect, useState } from 'react';
import { Hotel, MapPin } from 'lucide-react';
import { api, money, asset, label, fmtDate } from '../api.js';
export default function Hotels(props) { return props.id ? <HotelDetail {...props} /> : <HotelList {...props} />; }
function HotelList({ go, user }) {
  const [hs, setHs] = useState([]), [loc, setLoc] = useState('');
  const load = () => api('/hotels' + (loc ? '?location=' + encodeURIComponent(loc) : '')).then(d => setHs(d.hotels)).catch(() => {});
  useEffect(() => { load(); }, []);
  return <main className="content"><span className="eyebrow">STAYS & ACCOMMODATION</span><h2>Find hotel rooms</h2>
    <div className="x-send"><input placeholder="Location e.g. Freetown" value={loc} onChange={e => setLoc(e.target.value)} /><button className="primary" onClick={load}>Search</button>{user && <button className="outline" onClick={() => go('bookings')}>My bookings</button>}</div>
    <div className="cards" style={{ marginTop: 16 }}>{hs.map(h => <article className="property" key={h.id} onClick={() => go('hotels', h.id)}>
      <div className="photo">{h.images?.[0] ? <img src={asset(h.images[0])} alt="" /> : <div className="photoPlaceholder"><Hotel size={35} /></div>}</div>
      <div className="propertyBody"><div className="propTitle">{h.hotel_name}</div><div className="location"><MapPin size={14} />{h.location_text}</div>
        <div className="price">{h.starting_price != null ? <>from {money(h.starting_price, h.currency)} <small>/ night</small></> : <small>No rooms listed</small>}</div></div></article>)}</div>
    {!hs.length && <p className="muted">No approved hotels yet.</p>}</main>;
}
function HotelDetail({ id, user, go, notify }) {
  const [d, setD] = useState(null), [b, setB] = useState({});
  useEffect(() => { api('/hotels/' + id).then(setD).catch(e => notify(e.message)); }, [id]);
  if (!d) return <main className="content">Loading…</main>;
  const set = (rid, k, v) => setB({ ...b, [rid]: { ...b[rid], [k]: v } });
  const nights = r => { const x = b[r.id]; if (!x?.in || !x?.out) return 0; return Math.max(0, Math.round((new Date(x.out) - new Date(x.in)) / 864e5)); };
  async function book(r) {
    if (!user) { notify('Sign in to book a room.'); return go('account'); }
    try { const x = b[r.id] || {}; const res = await api('/hotel-bookings', { method: 'POST', body: { room_id: r.id, check_in: x.in, check_out: x.out, guest_count: x.guests || 1 } }); notify(`Booking requested: ${money(res.total_amount, res.currency)}. The hotel will confirm.`); go('bookings'); }
    catch (e) { notify(e.message); }
  }
  const h = d.hotel;
  return <main className="content"><a onClick={() => go('hotels')}>← All hotels</a><h2>{h.hotel_name}</h2><p><MapPin size={14} /> {h.location_text} {h.phone && <>· {h.phone}</>}</p><p>{h.description}</p>
    <h3>Rooms</h3>{d.rooms.map(r => <div className="x-panel" key={r.id}><b>{r.room_name}</b> · sleeps {r.capacity} · {money(r.price_per_night, r.currency)} / night<br /><small>{r.description} {r.amenities?.join(', ')}</small>
      <div className="x-grid" style={{ marginTop: 8 }}><label>Check-in<input type="date" onChange={e => set(r.id, 'in', e.target.value)} /></label><label>Check-out<input type="date" onChange={e => set(r.id, 'out', e.target.value)} /></label>
        <label>Guests<input type="number" min="1" max={r.capacity} defaultValue="1" onChange={e => set(r.id, 'guests', e.target.value)} /></label></div>
      <p>{nights(r) > 0 && <>Total: <b>{money(nights(r) * r.price_per_night, r.currency)}</b> for {nights(r)} night(s)</>}</p><button className="primary" onClick={() => book(r)}>Request booking</button></div>)}
    {!d.rooms.length && <p className="muted">No rooms available.</p>}</main>;
}
export function MyBookings({ notify }) {
  const [bs, setBs] = useState([]);
  const load = () => api('/my/bookings').then(d => setBs(d.bookings)).catch(e => notify(e.message));
  useEffect(() => { load(); }, []);
  const cancel = async id => { try { await api('/hotel-bookings/' + id, { method: 'PATCH', body: { status: 'CANCELLED' } }); load(); } catch (e) { notify(e.message); } };
  return <main className="content"><h2>My hotel bookings</h2><div className="x-panel x-scroll"><table className="x-tbl"><thead><tr><th>Hotel / room</th><th>Dates</th><th>Total</th><th>Status</th><th /></tr></thead><tbody>
    {bs.map(b => <tr key={b.id}><td>{b.hotel?.hotel_name}<br /><small>{b.room?.room_name} · {b.hotel?.phone}</small></td><td>{fmtDate(b.check_in)} → {fmtDate(b.check_out)}</td><td>{money(b.total_amount, b.currency)}</td>
      <td><span className="x-badge">{label(b.booking_status)}</span></td><td>{['PENDING', 'CONFIRMED'].includes(b.booking_status) && <a onClick={() => cancel(b.id)}>Cancel</a>}</td></tr>)}
    {!bs.length && <tr><td colSpan="5">No bookings yet.</td></tr>}</tbody></table></div></main>;
}
