import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginType, setLoginType] = useState('admin'); // 'admin' or 'sub_admin'
  const [localError, setLocalError] = useState('');
  const { login, loading, error, user } = useAuth();
  const navigate = useNavigate();
  const previousUserRef = useRef(null);
  const hasRedirectedRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    hasRedirectedRef.current = false;
    await login(username, password);
  };

  // Handle redirect only when user state changes (login/logout), not when loginType changes
  useEffect(() => {
    if (!user) {
      // User logged out or no user - reset flags
      previousUserRef.current = null;
      hasRedirectedRef.current = false;
      return;
    }

    // Check if user just logged in (changed from null/undefined to a user object)
    const userJustLoggedIn = !previousUserRef.current && user;
    const userWasAlreadyLoggedIn = previousUserRef.current && user;
    
    // Update the ref to track previous user state
    previousUserRef.current = user;

      // If user is already logged in from a previous session and we haven't redirected yet
      if (userWasAlreadyLoggedIn && !hasRedirectedRef.current) {
        // Only redirect once on initial mount if user is already logged in
        hasRedirectedRef.current = true;
        if (user.role === 'admin') {
          navigate('/', { replace: true });
        } else if (user.role === 'sub_admin') {
          navigate('/accountant', { replace: true });
        } else if (user.role === 'staff') {
          navigate('/collections', { replace: true });
        }
        return;
      }

    // Only process redirect if user just logged in (not when loginType changes)
    if (userJustLoggedIn) {
      // Check if user role matches selected login type
      if (loginType === 'admin' && user.role !== 'admin') {
        setLocalError('This account is not authorized for admin access. Please select Sub Admin login type.');
        return;
      }
      if (loginType === 'accountant' && user.role !== 'sub_admin') {
        setLocalError('This account is not authorized for sub admin access. Please select Admin login type.');
        return;
      }
      
      // Clear any errors if role matches
      setLocalError('');
      hasRedirectedRef.current = true;
      
      // Redirect based on role
      if (user.role === 'admin') {
        navigate('/', { replace: true });
      } else if (user.role === 'sub_admin') {
        navigate('/accountant', { replace: true });
      } else if (user.role === 'staff') {
        navigate('/collections', { replace: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, navigate]); // Removed loginType from dependencies to prevent redirect on login type change

  return (
    <div style={{ 
      minHeight: '100vh', 
      display: 'flex', 
      alignItems: 'center', 
      justifyContent: 'center',
      background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
      padding: '2rem',
      margin: 0,
      position: 'relative',
      width: '100%',
      boxSizing: 'border-box'
    }}>
      <div style={{ 
        maxWidth: 450, 
        width: '100%',
        background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(226, 232, 240, 0.1)',
        borderRadius: '16px',
        padding: '3rem',
        boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div
            style={{
              margin: '0 auto 1rem',
              padding: '0.75rem 1rem',
              maxWidth: 280,
              background: '#000',
              borderRadius: 12,
              border: '1px solid rgba(226, 232, 240, 0.1)',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)'
            }}
          >
            <img
              src="/kam-logo.png"
              alt="KAM Sea Foods"
              style={{ width: '100%', height: 'auto', display: 'block' }}
              width={240}
              height={96}
              decoding="async"
            />
          </div>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>Billing Software</p>
        </div>

        {/* Login Type Selection */}
        <div style={{ 
          display: 'flex', 
          gap: '0.5rem', 
          marginBottom: '2rem',
          background: 'rgba(255, 255, 255, 0.04)',
          padding: '0.5rem',
          borderRadius: '10px',
          border: '1px solid rgba(226, 232, 240, 0.1)'
        }}>
          <button
            type="button"
            onClick={() => {
              setLoginType('admin');
              setLocalError('');
            }}
            style={{
              flex: 1,
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: 'none',
              background: loginType === 'admin' 
                ? 'linear-gradient(90deg, #2563eb, #22d3ee)' 
                : 'transparent',
              color: loginType === 'admin' ? '#fff' : '#94a3b8',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              fontSize: '0.95rem'
            }}
          >
            Admin
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginType('accountant');
              setLocalError('');
            }}
            style={{
              flex: 1,
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: 'none',
              background: loginType === 'accountant' 
                ? 'linear-gradient(90deg, #2563eb, #22d3ee)' 
                : 'transparent',
              color: loginType === 'accountant' ? '#fff' : '#94a3b8',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              fontSize: '0.95rem'
            }}
          >
            Sub Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label style={{ 
              display: 'block', 
              marginBottom: '0.5rem',
              fontSize: '0.9rem',
              fontWeight: '600',
              color: '#cbd5e1'
            }}>
              Username
            </label>
            <input 
              value={username} 
              onChange={(e) => setUsername(e.target.value)} 
              type="text" 
              required
              placeholder="Enter your username"
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.12)',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease',
                boxSizing: 'border-box'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.08)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.12)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
          </div>
          <div>
            <label style={{ 
              display: 'block', 
              marginBottom: '0.5rem',
              fontSize: '0.9rem',
              fontWeight: '600',
              color: '#cbd5e1'
            }}>
              Password
            </label>
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              required
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.12)',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease',
                boxSizing: 'border-box'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.08)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.12)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
          </div>
          {(error || localError) && (
            <div style={{ 
              padding: '0.75rem 1rem',
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '8px',
              color: '#fca5a5',
              fontSize: '0.9rem'
            }}>
              {error || localError}
            </div>
          )}
          <button 
            className="btn" 
            type="submit" 
            disabled={loading}
            style={{
              width: '100%',
              padding: '0.875rem 1.5rem',
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              border: 'none',
              borderRadius: '10px',
              color: '#fff',
              fontWeight: '600',
              fontSize: '1rem',
              cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'all 0.2s ease',
              opacity: loading ? 0.7 : 1
            }}
            onMouseEnter={(e) => {
              if (!loading) {
                e.target.style.transform = 'translateY(-2px)';
                e.target.style.boxShadow = '0 6px 12px rgba(37, 99, 235, 0.35)';
              }
            }}
            onMouseLeave={(e) => {
              e.target.style.transform = 'translateY(0)';
              e.target.style.boxShadow = 'none';
            }}
          >
            {loading ? 'Signing in...' : `Login as ${loginType === 'admin' ? 'Admin' : 'Sub Admin'}`}
          </button>
        </form>
      </div>
    </div>
  );
}

