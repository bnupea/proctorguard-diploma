import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShieldAlert, CheckCircle, XCircle } from 'lucide-react';

const LiveStudentView = () => {
    const { sessionId } = useParams();
    const navigate = useNavigate();
    const [events, setEvents] = useState([]);
    const [videoStream, setVideoStream] = useState(null);
    const [screenStream, setScreenStream] = useState(null);
    const [connected, setConnected] = useState(false);
    const wsRef = useRef(null);

    const fetchEvents = async () => {
        const token = localStorage.getItem('access_token');
        try {
            const res = await fetch(`http://localhost:8001/api/proctor/sessions/${sessionId}/events/`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                setEvents(await res.json());
            }
        } catch (err) {
            console.error(err);
        }
    };

    useEffect(() => {
        fetchEvents();

        const token = localStorage.getItem('access_token');
        wsRef.current = new WebSocket(`ws://localhost:8001/ws/proctors/?token=${token}`);
        
        wsRef.current.onopen = () => setConnected(true);
        wsRef.current.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'violation' && data.session_id === sessionId) {
                    fetchEvents();
                } else if (data.type === 'video_frame' && data.session_id === sessionId) {
                    setVideoStream(data.image);
                } else if (data.type === 'screen_frame' && data.session_id === sessionId) {
                    setScreenStream(data.image);
                } else if (data.type === 'session_blocked' && data.session_id === sessionId) {
                    fetchEvents();
                }
            } catch {}
        };
        wsRef.current.onclose = () => setConnected(false);

        return () => {
            if (wsRef.current) wsRef.current.close();
        };
    }, [sessionId]);

    const handleAction = async (action) => {
        const token = localStorage.getItem('access_token');
        try {
            const res = await fetch(`http://localhost:8001/api/proctor/sessions/${sessionId}/${action}/`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (action === 'toggle_video' && res.ok) {
                // Video toggle is successful, don't navigate
                // Wait for frames to come or stop
                return;
            }
            navigate('/proctor');
        } catch (err) {
            console.error(err);
        }
    };

    return (
        <div className="live-view-container">
            <div className="video-section">
                <div className="student-info-bar">
                    <h2>Live Monitoring: Session {sessionId.substring(0, 8)}...</h2>
                    <div className={`status-indicator ${connected ? 'connected' : 'disconnected'}`}>
                        {connected ? 'LIVE' : 'OFFLINE'}
                    </div>
                </div>
                <div className="main-video-wrapper" style={{position: 'relative'}}>
                    {/* Screen Stream (Main) */}
                    {screenStream ? (
                        <img src={screenStream} alt="Live Screen Stream" style={{width: '100%', height: '100%', objectFit: 'contain'}} />
                    ) : (
                        <div className="no-signal">
                            <MonitorOff size={48} />
                            <span>Awaiting screen signal...</span>
                            <span style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '8px', display: 'block'}}>
                                Note: In Privacy-Preserving mode, video streaming is disabled.
                            </span>
                        </div>
                    )}
                </div>
                <div className="proctor-actions">
                    <button className="action-btn" onClick={() => handleAction('toggle_video')} style={{background: 'rgba(59, 130, 246, 0.1)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)'}}>
                        <Video size={18} style={{marginRight: '8px', verticalAlign: 'middle'}}/>
                        Toggle Video Stream
                    </button>
                    <button className="action-btn block" onClick={() => handleAction('block')}>
                        <ShieldAlert size={18} style={{marginRight: '8px', verticalAlign: 'middle'}}/>
                        Block Session
                    </button>
                    <button className="action-btn" onClick={() => handleAction('annul')} style={{background: 'rgba(245, 158, 11, 0.1)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)'}}>
                        <XCircle size={18} style={{marginRight: '8px', verticalAlign: 'middle'}}/>
                        Annul Result
                    </button>
                    <button className="action-btn" onClick={() => handleAction('accept')} style={{background: 'rgba(16, 185, 129, 0.1)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.3)'}}>
                        <CheckCircle size={18} style={{marginRight: '8px', verticalAlign: 'middle'}}/>
                        Accept Result
                    </button>
                </div>
            </div>
            
            <div className="events-panel">
                <div className="events-header">
                    <h3>Violation Log</h3>
                    <span className="badge warning">{events.length} Events</span>
                </div>
                <div className="events-list">
                    {events.length === 0 ? (
                        <div style={{textAlign: 'center', color: 'var(--text-secondary)', marginTop: '2rem'}}>
                            No violations recorded.
                        </div>
                    ) : (
                        events.map(ev => (
                            <div key={ev.id} className={`event-item ${ev.event_type === 'manual_block' ? 'blocked' : ''}`}>
                                <div className="event-meta">
                                    <span>{new Date(ev.created_at).toLocaleTimeString()}</span>
                                    <span>{ev.event_type}</span>
                                </div>
                                <div className="event-message">{ev.message}</div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
};

// Also import MonitorOff and Video at the top since it was used in no-signal
import { MonitorOff, Video } from 'lucide-react';
export default LiveStudentView;
