import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

const ProctorDashboard = ({ auth }) => {
  const [sessions, setSessions] = useState([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);
  const [videoStreams, setVideoStreams] = useState({}); // sessionId -> base64 Image
  const wsRef = useRef(null);
  const navigate = useNavigate();

  const fetchSessions = async () => {
    const token = localStorage.getItem('access_token');
    try {
      const res = await fetch('http://localhost:8001/api/proctor/sessions/', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setSessions(await res.json());
        setError(null);
      } else {
        const text = await res.text();
        setError(`Failed to load sessions (${res.status}).`);
        console.error('Proctor sessions error:', text);
      }
    } catch (err) {
      setError('Server connection error.');
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSessions();

    const token = localStorage.getItem('access_token');
    wsRef.current = new WebSocket(`ws://localhost:8001/ws/proctors/?token=${token}`);
    wsRef.current.onopen = () => setConnected(true);
    wsRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'violation' || data.type === 'session_blocked' || data.type === 'session_submitted') {
          fetchSessions();
        } else if (data.type === 'video_frame') {
          setVideoStreams(prev => ({
            ...prev,
            [data.session_id]: data.image
          }));
        }
      } catch { /* ignore parse errors */ }
    };
    wsRef.current.onclose = () => setConnected(false);
    wsRef.current.onerror = () => setConnected(false);

    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const handleAction = async (sessionId, action) => {
    const token = localStorage.getItem('access_token');
    try {
      await fetch(`http://localhost:8001/api/proctor/sessions/${sessionId}/${action}/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      fetchSessions();
    } catch (err) {
      console.error('Action failed:', err);
    }
  };

  return (
    <div className="dashboard-container">
      <div className="profile-card proctor">
        <div className="profile-header">
          <div className="avatar proctor-avatar">{auth?.username?.[0]?.toUpperCase() || '?'}</div>
          <div className="profile-info">
            <h2>{auth?.username}</h2>
            <p>Official Proctor • Staff Member</p>
          </div>
          <div className={`status-indicator ${connected ? 'connected' : 'disconnected'}`}>
            {connected ? 'Live Socket Connected' : 'Disconnected'}
          </div>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="section-card mt-2">
        <h3>Managed Exam Sessions</h3>
        <div className="table-responsive">
          <table className="sessions-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Live Feed</th>
                <th>Exam</th>
                <th>Status</th>
                <th>Violations</th>
                <th>Grade</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map(s => (
                <tr key={s.id} className={s.is_annulled ? 'annulled-row' : ''}>
                  <td><strong>{s.student}</strong></td>
                  <td>
                    {s.status === 'active' ? (
                      <div className="live-feed-preview" onClick={() => navigate(`/proctor/live/${s.id}`)}>
                        {videoStreams[s.id] ? (
                          <img src={videoStreams[s.id]} alt={`Live feed of ${s.student}`} />
                        ) : (
                          <div className="feed-placeholder">Connecting...</div>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted">Offline</span>
                    )}
                  </td>
                  <td>{s.exam_title}</td>
                  <td>
                    <span className={`badge ${s.status === 'blocked' ? 'danger' : s.status === 'submitted' ? 'success' : 'warning'}`}>
                      {s.status?.toUpperCase()}
                    </span>
                    {s.is_annulled && <span className="badge danger ml-1">ANNULLED</span>}
                    {s.is_accepted && <span className="badge success ml-1">ACCEPTED</span>}
                  </td>
                  <td>
                    {s.violation_count > 0 ? (
                      <span className="violation-count"><AlertTriangle size={14}/> {s.violation_count}</span>
                    ) : (
                      <span className="clean-count">0</span>
                    )}
                  </td>
                  <td>{s.grade != null ? s.grade : '–'}</td>
                  <td>
                    <div className="action-buttons">
                      {!s.is_annulled && !s.is_accepted && (
                        <>
                          <button className="icon-btn success" onClick={() => handleAction(s.id, 'accept')} title="Accept Result">
                            <CheckCircle size={18} />
                          </button>
                          <button className="icon-btn danger" onClick={() => handleAction(s.id, 'annul')} title="Annul Exam">
                            <XCircle size={18} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sessions.length === 0 && <div className="empty-state">No sessions found.</div>}
        </div>
      </div>
    </div>
  );
};

export default ProctorDashboard;
