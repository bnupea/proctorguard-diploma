import React, { useEffect, useState } from 'react';

const Dashboard = () => {
  const [events, setEvents] = useState([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // In production, this would connect to the actual backend websocket
    const ws = new WebSocket('ws://localhost:8001/ws/proctors/');

    ws.onopen = () => {
      setConnected(true);
      console.log('Connected to proctor websocket');
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'violation' || data.type === 'proctor.event') {
        setEvents(prev => [data, ...prev]);
        // Trigger a notification if supported
        if (Notification.permission === 'granted') {
          new Notification('Exam Violation Detected', {
            body: `Event: ${data.event_type} - ${data.message || 'Anomaly detected'}`
          });
        }
      }
    };

    ws.onclose = () => {
      setConnected(false);
      console.log('Disconnected from proctor websocket');
    };

    // Request notification permission
    if (Notification.permission !== 'denied') {
      Notification.requestPermission();
    }

    return () => {
      ws.close();
    };
  }, []);

  return (
    <div className="dashboard-container">
      <header className="dashboard-header">
        <h1>Proctor Dashboard</h1>
        <div className={`status-indicator ${connected ? 'connected' : 'disconnected'}`}>
          {connected ? 'Live Monitoring' : 'Disconnected'}
        </div>
      </header>

      <main className="dashboard-main">
        <section className="events-section">
          <h2>Recent Events</h2>
          {events.length === 0 ? (
            <div className="empty-state">No violations detected yet.</div>
          ) : (
            <ul className="event-list">
              {events.map((evt, idx) => (
                <li key={idx} className="event-item">
                  <div className="event-time">{new Date().toLocaleTimeString()}</div>
                  <div className="event-details">
                    <span className="event-type">{evt.event_type}</span>
                    <span className="event-message">{evt.message || 'Violation detected'}</span>
                    <span className="event-session">Session ID: {evt.session_id}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
};

export default Dashboard;
