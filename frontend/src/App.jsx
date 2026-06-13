import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import Login from './components/Login';
import ProctorDashboard from './components/ProctorDashboard';
import StudentDashboard from './components/StudentDashboard';
import ExamInterface from './components/ExamInterface';
import LiveStudentView from './components/LiveStudentView';
import FaceDetectionDemo from './components/FaceDetectionDemo';
import './App.css';

function App() {
  const [auth, setAuth] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('access_token');
      if (token) {
        try {
          const res = await fetch('http://localhost:8001/api/auth/me/', {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            setAuth(await res.json());
          } else {
            localStorage.removeItem('access_token');
          }
        } catch (e) {
          console.error(e);
        }
      }
      setLoading(false);
    };
    checkAuth();
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    setAuth(null);
  };

  if (loading) return <div className="loading-screen">Loading...</div>;

  return (
    <Router>
      <div className="app">
        <nav className="nav-bar">
          <Link to="/" className="nav-brand">ProctorGuard</Link>
          <div className="nav-links">
            {auth ? (
              <>
                <span className="nav-welcome">Hi, {auth.username}</span>
                <button onClick={handleLogout} className="text-btn">Log Out</button>
              </>
            ) : (
              <Link to="/login" className="nav-link">Log In</Link>
            )}
          </div>
        </nav>
        
        <Routes>
          <Route path="/" element={
            auth ? (
              <Navigate to={auth.role === 'proctor' ? '/proctor' : '/student'} />
            ) : (
              <Navigate to="/login" />
            )
          } />
          
          <Route path="/login" element={<Login setAuth={setAuth} />} />
          
          <Route path="/proctor" element={
            auth && auth.role === 'proctor' ? <ProctorDashboard auth={auth} /> : <Navigate to="/login" />
          } />
          
          <Route path="/student" element={
            auth && auth.role === 'student' ? <StudentDashboard auth={auth} /> : <Navigate to="/login" />
          } />
          
          <Route path="/exam/:sessionId" element={
            auth && auth.role === 'student' ? <ExamInterface /> : <Navigate to="/login" />
          } />
          
          <Route path="/proctor/live/:sessionId" element={
            auth && auth.role === 'proctor' ? <LiveStudentView /> : <Navigate to="/login" />
          } />
          
          <Route path="/demo/face-detection" element={<FaceDetectionDemo />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
