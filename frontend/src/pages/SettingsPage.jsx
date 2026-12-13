import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { EMPTY_USER_FORM, MIN_PASSWORD_LENGTH, getApiErrorMessage, submitCreateUser } from '../utils/createUser.js';

export default function SettingsPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({ ...EMPTY_USER_FORM });
  const [creatingUser, setCreatingUser] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');
  const [usersError, setUsersError] = useState('');
  const createInFlight = useRef(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [finalizingDrafts, setFinalizingDrafts] = useState(false);
  const [finalizeMessage, setFinalizeMessage] = useState('');

  // Rejects on failure so callers can decide how to report it.
  const fetchUsers = () =>
    api.get('/users').then((res) => {
      setUsers(res.data);
      setUsersError('');
    });

  const load = () =>
    fetchUsers().catch((err) => setUsersError(getApiErrorMessage(err, 'Failed to load users')));

  useEffect(() => {
    if (user?.role === 'admin') {
      load();
    }
  }, [user]);

  const submit = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreateSuccess('');

    const result = await submitCreateUser({
      form,
      post: (url, body) => api.post(url, body),
      refresh: fetchUsers,
      guard: createInFlight,
      onBusyChange: setCreatingUser
    });

    if (result.status === 'success') {
      setForm({ ...EMPTY_USER_FORM });
      setCreateSuccess(result.message);
      if (!result.listRefreshed) setUsersError('User created, but the list could not be refreshed. Reload the page.');
    } else if (result.status === 'invalid' || result.status === 'error') {
      setCreateError(result.message);
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/users/${id}`);
      await load();
    } catch (err) {
      setUsersError(getApiErrorMessage(err, 'Failed to delete user'));
    }
  };

  const handleFinalizeDrafts = async () => {
    if (!confirm('Are you sure you want to finalize all draft invoices from yesterday? This action cannot be undone.')) {
      return;
    }
    
    try {
      setFinalizingDrafts(true);
      setFinalizeMessage('');
      const res = await api.post('/invoices/finalize-drafts');
      setFinalizeMessage(res.data.message || `Successfully finalized ${res.data.finalizedCount || 0} draft invoice(s)`);
    } catch (err) {
      setFinalizeMessage(err.response?.data?.message || 'Failed to finalize drafts');
    } finally {
      setFinalizingDrafts(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New passwords do not match');
      return;
    }
    
    if (passwordForm.newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long');
      return;
    }
    
    try {
      setChangingPassword(true);
      await api.put('/users/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword
      });
      setPasswordSuccess('Password changed successfully!');
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Failed to change password');
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="grid" style={{ gap: '1rem' }}>
      {/* Header */}
      <div className="card">
        <h3 style={{ margin: 0 }}>Settings</h3>
      </div>

      {/* End of Day Operations - Only for Admin */}
      {user?.role === 'admin' && (
        <div className="card">
          <h3>End of Day Operations</h3>
          <p style={{ color: '#94a3b8', marginBottom: '1rem', fontSize: '0.9rem' }}>
            Finalize all draft invoices from yesterday. This should be done at the start of each day.
          </p>
          {finalizeMessage && (
            <div style={{
              padding: '0.75rem',
              marginBottom: '1rem',
              borderRadius: '8px',
              background: finalizeMessage.includes('Successfully') ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              border: `1px solid ${finalizeMessage.includes('Successfully') ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              color: finalizeMessage.includes('Successfully') ? '#86efac' : '#fca5a5',
              fontSize: '0.9rem'
            }}>
              {finalizeMessage}
            </div>
          )}
          <button
            className="btn"
            onClick={handleFinalizeDrafts}
            disabled={finalizingDrafts}
            style={{ width: '100%' }}
          >
            {finalizingDrafts ? 'Finalizing...' : 'Finalize Draft Invoices'}
          </button>
        </div>
      )}

      {/* Change Password Section - Available for all roles */}
      <div className="card">
        <h3>Change Password</h3>
        <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginBottom: '1rem' }}>
          Change your account password. You must enter your current password to set a new one.
        </p>
        {passwordError && (
          <div style={{ 
            padding: '0.75rem', 
            background: 'rgba(239, 68, 68, 0.15)', 
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '8px',
            marginBottom: '1rem',
            color: '#fca5a5'
          }}>
            {passwordError}
          </div>
        )}
        {passwordSuccess && (
          <div style={{ 
            padding: '0.75rem', 
            background: 'rgba(34, 197, 94, 0.15)', 
            border: '1px solid rgba(34, 197, 94, 0.3)',
            borderRadius: '8px',
            marginBottom: '1rem',
            color: '#86efac'
          }}>
            {passwordSuccess}
          </div>
        )}
        <form className="grid" style={{ gap: '0.5rem' }} onSubmit={handleChangePassword}>
          <div>
            <label>Current Password *</label>
            <input
              type="password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
              required
              placeholder="Enter current password"
            />
          </div>
          <div>
            <label>New Password *</label>
            <input
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
              required
              placeholder="Enter new password (min 8 characters)"
              minLength={8}
            />
          </div>
          <div>
            <label>Confirm New Password *</label>
            <input
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
              required
              placeholder="Confirm new password"
              minLength={8}
            />
          </div>
          <button className="btn" type="submit" disabled={changingPassword}>
            {changingPassword ? 'Changing...' : 'Change Password'}
          </button>
        </form>
      </div>

      {/* User Management Section - Only for Admin */}
      {user?.role === 'admin' && (
        <>
          <div className="card">
            <h3>Create User</h3>
            {createError && (
              <div
                role="alert"
                style={{
                  padding: '0.75rem',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '8px',
                  marginBottom: '1rem',
                  color: '#fca5a5'
                }}
              >
                {createError}
              </div>
            )}
            {createSuccess && (
              <div
                role="status"
                style={{
                  padding: '0.75rem',
                  background: 'rgba(34, 197, 94, 0.15)',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  borderRadius: '8px',
                  marginBottom: '1rem',
                  color: '#86efac'
                }}
              >
                {createSuccess}
              </div>
            )}
            <form className="grid" style={{ gap: '0.5rem' }} onSubmit={submit}>
              <div>
                <label>Username *</label>
                <input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  required
                  minLength={3}
                  maxLength={50}
                  placeholder="Enter username"
                  disabled={creatingUser}
                />
              </div>
              <div>
                <label>Email (Optional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="email@example.com"
                  disabled={creatingUser}
                />
              </div>
              <div>
                <label>Password *</label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  placeholder={`Min ${MIN_PASSWORD_LENGTH} characters`}
                  autoComplete="new-password"
                  disabled={creatingUser}
                />
              </div>
              <div>
                <label>Role</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  disabled={creatingUser}
                >
                  <option value="admin">Admin</option>
                  <option value="sub_admin">Sub Admin</option>
                </select>
              </div>
              <button className="btn" type="submit" disabled={creatingUser}>
                {creatingUser ? 'Creating...' : 'Create'}
              </button>
            </form>
          </div>
          <div className="card">
            <h3>Users</h3>
            {usersError && (
              <div role="alert" style={{ color: '#fca5a5', marginBottom: '0.75rem', fontSize: '0.9rem' }}>
                {usersError}
              </div>
            )}
            <table className="table">
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id}>
                    <td><strong>{u.username}</strong></td>
                    <td>{u.email || '-'}</td>
                    <td>{u.role}</td>
                    <td>
                      <button className="btn secondary" onClick={() => remove(u._id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

