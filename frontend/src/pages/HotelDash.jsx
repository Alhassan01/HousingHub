import React, { useEffect, useState } from 'react';
import { api, money, label, fmtDate } from '../api.js';
export default function HotelDash({ notify }) {
  const [hs, setHs] = useState([]), [bs, setBs] = useState([]);
  const load = async () => { try { setHs((await api('/my/hotels')).hotels); setBs((await api('/my/hotel-bookings')).bookings); } catch (e) { notify(e.message); } };
  useEffect(() => { load(); }, []);
  const run = async (fn, msg) => { try { await fn(); if (msg) notify(msg); load(); } catch (e) { notify(e.message); } };
  const addHotel = e => { e.preventDefault(); const f = e.target; run(() => api('/hotels', { method: 'POST', form: new FormData(f) }), 'Hotel submitted for approval').then(() => f.reset()); };
  const addRoom = (hid, e) => { e.preventDefault(); const f = e.target, o = Object.fromEntries(new FormData(f)); run(() => api(`/hotels/${hid}/rooms`, { method: 'POST', body: o }), 'Room added').then(() => f.reset()); };
  return <main className="content"><span className="eyebrow">HOTEL PROVIDER</span><h2>My hotels</h2>
    {hs.map(h => <div className="x-panel" key={h.id}><h3>{h.hotel_name} <span className="x-badge">{label(h.approval_status)}</span></h3><small>{h.location_text}</small>
      <table className="x-tbl"><tbody>{h.rooms.map(r => <tr key={r.id}><td>{r.room_name} (sleeps {r.capacity})</td><td>{money(r.price_per_night, r.currency)}</td>
        <td><select value={r.room_status} onChange={e => run(() => api('/rooms/' + r.id, { method: 'PATCH', body: { room_status: e.target.value } }))}>{['AVAILABLE', 'MAINTENANCE', 'INACTIVE'].map(s => <option key={s} value={s}>{label(s)}</option>)}</select></td></tr>)}</tbody></table>
      <form className="x-grid" style={{ marginTop: 10 }} onSubmit={e => addRoom(h.id, e)}><label>Room name<input name="room_name" required /></label><label>Capacity<input name="capacity" type="number" min="1" defaultValue="2" /></label>
        <label>Price / night<input name="price_per_night" type="number" min="1" required /></label><label>Currency<select name="currency"><option>SLE</option><option>USD</option></select></label>
        <label className="x-wide">Amenities (comma separated)<input name="amenities" placeholder="WiFi, AC, Breakfast" /></label><label className="x-wide">Description<input name="description" /></label><button className="primary">Add room</button></form></div>)}
    <form className="x-panel x-grid" onSubmit={addHotel}><h3 className="x-wide">Add a hotel (needs admin approval)</h3><label>Hotel name<input name="hotel_name" required /></label><label>Location<input name="location_text" required /></label>
      <label>Phone<input name="phone" /></label><label>Photos<input name="images" type="file" multiple accept="image/*" /></label><label className="x-wide">Description<textarea name="description" rows="2" /></label><button className="primary">Submit hotel</button></form>
    <h2>Booking requests</h2><div className="x-panel x-scroll"><table className="x-tbl"><thead><tr><th>Guest</th><th>Room</th><th>Dates</th><th>Total</th><th>Status</th><th /></tr></thead><tbody>
      {bs.map(b => <tr key={b.id}><td>{b.guest?.full_name}<br /><small>{b.guest?.phone} {b.guest?.email}</small></td><td>{b.hotel?.hotel_name} · {b.room?.room_name}</td><td>{fmtDate(b.check_in)} → {fmtDate(b.check_out)}</td><td>{money(b.total_amount, b.currency)}</td>
        <td><span className="x-badge">{label(b.booking_status)}</span></td><td>{b.booking_status === 'PENDING' && <a onClick={() => run(() => api('/hotel-bookings/' + b.id, { method: 'PATCH', body: { status: 'CONFIRMED' } }))}>Confirm</a>}{' '}
          {['PENDING', 'CONFIRMED'].includes(b.booking_status) && <a onClick={() => run(() => api('/hotel-bookings/' + b.id, { method: 'PATCH', body: { status: 'CANCELLED' } }))}>Cancel</a>}{' '}
          {b.booking_status === 'CONFIRMED' && <a onClick={() => run(() => api('/hotel-bookings/' + b.id, { method: 'PATCH', body: { status: 'COMPLETED' } }))}>Complete</a>}</td></tr>)}
      {!bs.length && <tr><td colSpan="6">No bookings yet.</td></tr>}</tbody></table></div></main>;
}
