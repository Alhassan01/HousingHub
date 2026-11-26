import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
export function Thread({ id, user, readOnly }) {
  const [d, setD] = useState(null), [t, setT] = useState(''), box = useRef();
  const load = () => api(`/conversations/${id}/messages`).then(setD).catch(() => {});
  useEffect(() => { setD(null); load(); const h = setInterval(load, 4000); return () => clearInterval(h); }, [id]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [d?.messages?.length]);
  async function send(e) { e.preventDefault(); const m = t.trim(); if (!m) return; setT(''); try { await api(`/conversations/${id}/messages`, { method: 'POST', body: { message: m } }); load(); } catch (x) { alert(x.message); } }
  if (!d) return <div className="x-panel">Loading…</div>;
  return <div className="x-panel"><h3>{d.property_title}</h3><small>{readOnly ? `${d.client_name} ↔ ${d.advertiser_name} (read-only)` : `With ${d.other_name}`}</small>
    <div className="x-msgs" ref={box}>{d.messages.map(m => <div key={m.id} className={'x-b ' + (m.sender === user.id ? 'me' : 'th')}>{m.body}<small>{new Date(m.createdAt).toLocaleString()}</small></div>)}</div>
    {!readOnly && <form className="x-send" onSubmit={send}><input value={t} onChange={e => setT(e.target.value)} placeholder="Type a message…" /><button className="primary">Send</button></form>}</div>;
}
export default function Messages({ user, id }) {
  const [cs, setCs] = useState([]), [cur, setCur] = useState(id || null);
  const load = () => api('/conversations').then(d => setCs(d.conversations)).catch(() => {});
  useEffect(() => { load(); const h = setInterval(load, 5000); return () => clearInterval(h); }, []);
  useEffect(() => { if (id) setCur(id); }, [id]);
  return <main className="content"><span className="eyebrow">DIRECT COMMUNICATION</span><h2>Messages</h2>
    <div className="x-chat"><div className="x-panel">{cs.length ? cs.map(c => <div key={c.id} className={'x-item' + (c.id === cur ? ' on' : '')} onClick={() => setCur(c.id)}>
      <b>{c.other_name}</b> {c.unread > 0 && <span className="x-badge">{c.unread}</span>}<br /><small>{c.property_title}</small><br /><small>{c.last_message}</small></div>)
      : <p>No conversations yet. Open a property and press “Start chat”.</p>}</div>
      {cur ? <Thread id={cur} user={user} /> : <div className="x-panel">Select a conversation.</div>}</div></main>;
}
