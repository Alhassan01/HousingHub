import React, { useState } from 'react';
import { api } from '../api.js';
export default function Auth({ onAuth, notify }) {
  const [mode, setMode] = useState('login'), [f, setF] = useState({ role: 'CLIENT' });
  const s = k => e => setF({ ...f, [k]: e.target.value });
  async function submit(e) { e.preventDefault(); try { onAuth(await api('/auth/' + mode, { method: 'POST', body: f })); } catch (x) { notify(x.message); } }
  return <main className="formPage"><form className="formCard" onSubmit={submit}>
    <span className="eyebrow">YOUR ACCOUNT</span><h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
    <p>Connect with property owners, agents and accommodation providers.</p>
    {mode === 'register' && <>
      <label>Full name<input required onChange={s('full_name')} /></label><label>Phone<input onChange={s('phone')} /></label>
      <label>Account type<select value={f.role} onChange={s('role')}>
        <option value="CLIENT">Client / Property seeker</option><option value="OWNER">Property or land owner</option><option value="AGENT">Real estate agent</option>
        <option value="ORGANIZATION">Real estate organization</option><option value="HOTEL">Hotel / Accommodation provider</option></select></label></>}
    <label>Email address<input type="email" required onChange={s('email')} /></label>
    <label>Password<input type="password" minLength="8" required onChange={s('password')} /></label>
    <button className="primary full">{mode === 'login' ? 'Sign in' : 'Create account'}</button>
    <p className="switch">{mode === 'login' ? 'New here?' : 'Already registered?'} <a onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setF({ role: 'CLIENT' }); }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</a></p>
  </form></main>;
}
