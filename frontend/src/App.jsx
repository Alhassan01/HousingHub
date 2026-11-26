import React, { useEffect, useState } from 'react';
import { Search, Home, Hotel, MessageCircle, User, Plus, LogOut, CreditCard, Shield, LayoutDashboard, BedDouble } from 'lucide-react';
import { api, token } from './api.js';
import Explore, { Detail } from './pages/Explore.jsx';
import Auth from './pages/Auth.jsx';
import Post from './pages/Post.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Messages from './pages/Messages.jsx';
import Hotels, { MyBookings } from './pages/Hotels.jsx';
import HotelDash from './pages/HotelDash.jsx';
import Billing from './pages/Billing.jsx';
import Admin from './pages/Admin.jsx';

const parse = () => { const [page = 'home', id] = location.hash.slice(1).split('/'); return { page: page || 'home', id }; };
const ADV = ['OWNER', 'AGENT', 'ORGANIZATION', 'ADMIN'];
export default function App() {
  const [route, setRoute] = useState(parse()), [user, setUser] = useState(null), [notice, setNotice] = useState(''), [cfg, setCfg] = useState({ site_name: 'HousingHub SL' });
  const go = (page, id) => { location.hash = id ? `${page}/${id}` : page; window.scrollTo(0, 0); };
  const notify = m => { setNotice(m); window.scrollTo(0, 0); };
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { api('/settings').then(setCfg).catch(() => notify('Cannot connect to the API. Start the backend on port 5000.')); }, []);
  useEffect(() => { if (token()) api('/auth/me').then(d => setUser(d.user)).catch(() => { localStorage.removeItem('hh_token'); }); }, []);
  const onAuth = d => { localStorage.setItem('hh_token', d.token); setUser(d.user); notify('Welcome, ' + d.user.full_name + '.'); go(d.user.role === 'ADMIN' ? 'admin' : 'home'); };
  const logout = () => { localStorage.removeItem('hh_token'); setUser(null); go('home'); };
  const role = user?.role, adv = ADV.includes(role);
  const nav = [['home', 'Explore', Search], ['hotels', 'Hotels', Hotel],
    ...(user && role !== 'ADMIN' ? [['messages', 'Messages', MessageCircle]] : []),
    ...(adv && role !== 'ADMIN' ? [['post', 'Post property', Plus], ['dashboard', 'My listings', LayoutDashboard]] : []),
    ...(role === 'HOTEL' ? [['myhotel', 'My hotel', BedDouble]] : []),
    ...(adv || role === 'HOTEL' ? [['plans', 'Plans', CreditCard]] : []),
    ...(role === 'ADMIN' ? [['admin', 'Admin', Shield]] : [])];
  const need = el => (user ? el : <Auth onAuth={onAuth} notify={notify} />);
  const p = route.page, props = { user, go, notify, id: route.id };
  return <div className="app">
    <header><a className="brand" onClick={() => go('home')}><span className="brandIcon"><Home size={21} /></span>{cfg.site_name}</a>
      <nav>{nav.map(([id, text, Icon]) => <button key={id} className={p === id ? 'active' : ''} onClick={() => go(id)}><Icon size={17} />{text}</button>)}</nav>
      <div className="userNav">{user ? <><span className="userName">{user.full_name}</span><button className="outline" onClick={logout}><LogOut size={16} /> Sign out</button></>
        : <button className="primary small" onClick={() => go('account')}><User size={16} /> Sign in</button>}</div></header>
    {cfg.announcement && <div className="x-banner">{cfg.announcement}</div>}
    {notice && <div className="notice" onClick={() => setNotice('')}>{notice} <b>×</b></div>}
    {p === 'home' && <Explore {...props} />}
    {p === 'property' && <Detail {...props} />}
    {p === 'account' && <Auth onAuth={onAuth} notify={notify} />}
    {p === 'post' && need(<Post {...props} />)}
    {p === 'dashboard' && need(<Dashboard {...props} />)}
    {p === 'messages' && need(<Messages {...props} />)}
    {p === 'hotels' && <Hotels {...props} />}
    {p === 'bookings' && need(<MyBookings {...props} />)}
    {p === 'myhotel' && need(<HotelDash {...props} />)}
    {p === 'plans' && need(<Billing {...props} />)}
    {p === 'admin' && need(role === 'ADMIN' ? <Admin {...props} /> : <main className="content"><p className="x-err">Administrators only.</p></main>)}
    <footer><div className="brand"><span className="brandIcon"><Home size={18} /></span>{cfg.site_name}</div><span>Connecting people to places across Sierra Leone.</span><span>© {new Date().getFullYear()} {cfg.site_name}</span></footer>
  </div>;
}
