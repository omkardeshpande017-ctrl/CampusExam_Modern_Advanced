import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { CheckCircle2, RefreshCw, ShieldCheck, UserPlus, Users, XCircle } from 'lucide-react';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' });
const blank = { name: '', email: '', role: 'Student', department: 'Computer Science', password: '' };

export default function PeopleRoles() {
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const token = localStorage.getItem('ce_token');
  const load = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [people, pending] = await Promise.all([api.get('/users', { headers }), api.get('/users/registration-requests', { headers })]);
      setUsers(people.data.items || []); setRequests(pending.data.items || []); setError('');
    } catch (err) { setError(err.response?.data?.message || 'Could not load user accounts.'); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function createUser(event) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      const response = await api.post('/users', form, { headers: { Authorization: `Bearer ${token}` } });
      setMessage(response.data.message || 'Account created.'); setForm(blank); await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not create account.'); }
    finally { setBusy(false); }
  }

  async function reviewRequest(id, action) {
    setMessage(''); setError('');
    try {
      const response = await api.post(`/users/registration-requests/${id}/${action}`, {}, { headers: { Authorization: `Bearer ${token}` } });
      setMessage(response.data.message || `Request ${action}d.`); await load();
    } catch (err) { setError(err.response?.data?.message || `Could not ${action} request.`); }
  }

  async function toggleUser(user) {
    setMessage(''); setError('');
    try {
      const response = await api.patch(`/users/${user._id}/status`, { active: !user.active }, { headers: { Authorization: `Bearer ${token}` } });
      setMessage(response.data.message); await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not update account.'); }
  }

  const counts = ['Admin', 'HOD', 'Teacher', 'Student'].map(role => ({ role, count: users.filter(user => user.role === role && user.active).length }));
  return <div className="people-page">
    <div className="metric-grid people-metrics">{counts.map(({ role, count }) => <div className="metric-card" key={role}><div className="metric-icon blue"><Users size={19}/></div><div className="metric-label">Active {role}{role === 'Teacher' || role === 'Student' ? 's' : ''}</div><div className="metric-value">{String(count).padStart(2, '0')}</div><div className="metric-trend"><span className="trend-dot"/>{role === 'Admin' ? 'Maximum 2 accounts' : role === 'HOD' ? 'Only 1 HOD account' : 'Admin-managed access'}</div></div>)}</div>
    {message && <div className="success-message people-notice"><CheckCircle2 size={17}/>{message}</div>}
    {error && <div className="error people-notice" role="alert">{error}</div>}
    <div className="people-grid">
      <section className="panel people-create"><div className="panel-head"><div><h3><UserPlus size={18}/> Create account</h3><p>Only an Admin can create and assign roles.</p></div><ShieldCheck size={21}/></div>
        <form onSubmit={createUser} className="people-form">
          <label>Full name<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} minLength={2} maxLength={120} required /></label>
          <label>Email address<input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} maxLength={254} required /></label>
          <label>Role<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option>Student</option><option>Teacher</option><option>HOD</option><option>Admin</option></select><small>Limits: 2 Admin accounts and 1 HOD account.</small></label>
          <label>Department<input value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} maxLength={120} /></label>
          <label>Initial password<input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} minLength={10} maxLength={128} autoComplete="new-password" required /><small>10+ characters, uppercase, lowercase, number and symbol.</small></label>
          <button className="primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </form>
      </section>
      <section className="panel people-requests"><div className="panel-head"><div><h3>Pending registration requests</h3><p>New accounts are not created until an Admin approves.</p></div><button className="icon-button" onClick={load} title="Refresh requests"><RefreshCw size={16}/></button></div>
        {requests.length ? requests.map(request => <div className="people-request-row" key={request._id}><div className="row-main"><b>{request.name}</b><small>{request.email}</small><small>{request.role} · {request.department || 'No department'} · {new Date(request.createdAt).toLocaleDateString()}</small></div><div className="request-actions"><button className="approve-button" onClick={() => reviewRequest(request._id, 'approve')} title="Approve request"><CheckCircle2 size={17}/> Approve</button><button className="reject-button" onClick={() => reviewRequest(request._id, 'reject')} title="Reject request"><XCircle size={17}/> Reject</button></div></div>) : <div className="empty"><span><ShieldCheck size={20}/></span>No pending registration requests.</div>}
      </section>
    </div>
    <section className="panel people-directory"><div className="panel-head"><div><h3>Accounts directory</h3><p>{users.length} account(s) · password hashes are never displayed.</p></div><button className="icon-button" onClick={load} title="Refresh users"><RefreshCw size={16}/></button></div>
      {users.length ? <div className="table-wrap"><table><thead><tr><th>USER</th><th>ROLE</th><th>DEPARTMENT</th><th>STATUS</th><th>ACCESS</th></tr></thead><tbody>{users.map(user => <tr key={user._id}><td><div className="people-user"><span className="avatar">{user.name?.[0] || 'U'}</span><span><b>{user.name}</b><small>{user.email}</small></span></div></td><td>{user.role}</td><td>{user.department || '—'}</td><td><span className={`status ${user.active ? 'green-status' : 'gray-status'}`}>{user.active ? 'Active' : 'Inactive'}</span></td><td><button className="secondary small-button" disabled={user.role === 'Admin' && user.active && users.filter(item => item.role === 'Admin' && item.active).length <= 1} onClick={() => toggleUser(user)}>{user.active ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table></div> : <div className="empty"><span><Users size={20}/></span>No accounts found.</div>}
    </section>
  </div>;
}
