import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const Login = ({ setAuth }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      // Get JWT token
      const tokenRes = await fetch('http://localhost:8001/api/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      
      if (!tokenRes.ok) {
        throw new Error('Invalid credentials');
      }
      
      const tokenData = await tokenRes.json();
      localStorage.setItem('access_token', tokenData.access);
      
      // Get User Profile
      const userRes = await fetch('http://localhost:8001/api/auth/me/', {
        headers: { 'Authorization': `Bearer ${tokenData.access}` }
      });
      const userData = await userRes.json();
      
      setAuth(userData);
      
      if (userData.role === 'proctor') {
        navigate('/proctor');
      } else {
        navigate('/student');
      }
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h2>Welcome to ProctorGuard</h2>
        <p>Please log in to continue</p>
        {error && <div className="error-message">{error}</div>}
        <form onSubmit={handleLogin}>
          <div className="form-group">
            <label>Username</label>
            <input 
              type="text" 
              value={username} 
              onChange={e => setUsername(e.target.value)} 
              required 
            />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input 
              type="password" 
              value={password} 
              onChange={e => setPassword(e.target.value)} 
              required 
            />
          </div>
          <button type="submit" className="primary-btn">Log In</button>
        </form>
        <div className="login-hints">
          <p><strong>Proctors:</strong> proctor1 / proctor</p>
          <p><strong>Students:</strong> student1 / student</p>
        </div>
      </div>
    </div>
  );
};

export default Login;
