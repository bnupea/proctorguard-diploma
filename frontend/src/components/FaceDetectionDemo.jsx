import React, { useRef, useState, useEffect } from 'react';
import { useMediaPipe } from '../hooks/useMediaPipe';

const FaceDetectionDemo = () => {
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const [status, setStatus] = useState('Initializing Camera...');
    const [events, setEvents] = useState([]);
    
    // We pass a violation handler to useMediaPipe
    const handleViolation = (type, msg) => {
        setEvents(prev => [{ id: Date.now(), type, msg }, ...prev].slice(0, 10));
    };

    const { isCameraReady, cameraError } = useMediaPipe(videoRef, handleViolation, canvasRef);

    useEffect(() => {
        if (cameraError) {
            setStatus(cameraError);
        } else if (isCameraReady) {
            setStatus('Active Detection Running');
        }
    }, [isCameraReady, cameraError]);

    return (
        <div className="dashboard-container" style={{maxWidth: '1200px'}}>
            <div className="section-card" style={{textAlign: 'center', marginBottom: '2rem'}}>
                <h1 style={{fontSize: '2rem', marginBottom: '1rem', background: 'linear-gradient(135deg, #38bdf8, #818cf8)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent'}}>Face Detection AI Core</h1>
                <p style={{color: 'var(--text-secondary)'}}>Real-time advanced face mesh, head pose, and presence verification. Move your head or bring another person into view to trigger alerts.</p>
            </div>
            
            <div className="live-view-container" style={{padding: 0, height: 'auto'}}>
                <div className="video-section">
                    <div className="student-info-bar">
                        <h2>System Status</h2>
                        <div className={`status-indicator ${isCameraReady ? 'connected' : 'disconnected'}`}>
                            {status}
                        </div>
                    </div>
                    <div className="main-video-wrapper" style={{position: 'relative', aspectRatio: '4/3', border: '1px solid var(--border)'}}>
                        <video ref={videoRef} autoPlay playsInline muted style={{width: '100%', height: '100%', objectFit: 'cover'}} />
                        <canvas ref={canvasRef} style={{position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 10}} />
                    </div>
                </div>
                
                <div className="events-panel">
                    <div className="events-header">
                        <h3>Detection Triggers</h3>
                    </div>
                    <div className="events-list">
                        {events.length === 0 ? (
                            <div style={{textAlign: 'center', color: 'var(--text-secondary)', marginTop: '2rem'}}>
                                Monitoring active... No triggers yet.
                            </div>
                        ) : (
                            events.map(ev => (
                                <div key={ev.id} className="event-item" style={{borderLeftColor: 'var(--danger)'}}>
                                    <div className="event-meta">
                                        <span>{new Date(ev.id).toLocaleTimeString()}</span>
                                        <span>{ev.type}</span>
                                    </div>
                                    <div className="event-message">{ev.msg}</div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default FaceDetectionDemo;
