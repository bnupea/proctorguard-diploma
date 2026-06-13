import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayCircle, CheckCircle, Clock } from 'lucide-react';

const StudentDashboard = ({ auth }) => {
  const [exams, setExams] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    const token = localStorage.getItem('access_token');
    try {
      const examsRes = await fetch('http://localhost:8001/api/student/exams/', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (examsRes.ok) {
        setExams(await examsRes.json());
      } else {
        setError('Failed to load exams.');
      }

      const sessionsRes = await fetch('http://localhost:8001/api/student/sessions/', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (sessionsRes.ok) {
        setSessions(await sessionsRes.json());
      }
    } catch (err) {
      setError('Server connection error. Please try again later.');
      console.error(err);
    }
  };

  const handleStartExam = async (examId) => {
    const token = localStorage.getItem('access_token');
    try {
      const res = await fetch(`http://localhost:8001/api/student/exams/${examId}/start/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
      });
      if (res.ok) {
        const data = await res.json();
        navigate(`/exam/${data.session_id}`);
      } else {
        setError('Failed to start exam.');
      }
    } catch (err) {
      setError('Server connection error.');
      console.error(err);
    }
  };

  return (
    <div className="dashboard-container">
      <div className="profile-card">
        <div className="profile-header">
          <div className="avatar">{auth?.username?.[0]?.toUpperCase() || '?'}</div>
          <div className="profile-info">
            <h2>{auth?.username}</h2>
            <p>Student{auth?.major ? ` • ${auth.major}` : ''}{auth?.course_year ? ` • Year ${auth.course_year}` : ''}</p>
          </div>
        </div>
      </div>

      {error && <div className="error-message">{error}</div>}

      <div className="dashboard-grid">
        <div className="dashboard-column">
          <div className="section-card">
            <h3>Available Exams</h3>
            <div className="exam-list">
              {exams.length === 0 && <div className="empty-state">No exams available.</div>}
              {exams.map(exam => {
                const existingSession = sessions.find(s => s.exam_title === exam.title);
                const isCompleted = existingSession && existingSession.status !== 'active';
                const isActive = existingSession && existingSession.status === 'active';
                
                return (
                  <div key={exam.id} className="exam-card">
                    <div className="exam-info">
                      <h4>{exam.title}</h4>
                      <span className="exam-duration"><Clock size={16} /> {exam.duration_minutes} mins</span>
                    </div>
                    {isCompleted ? (
                      <span className="badge success">Completed</span>
                    ) : (
                      <button className="primary-btn sm" onClick={() => handleStartExam(exam.id)}>
                        <PlayCircle size={16} /> {isActive ? 'Resume Exam' : 'Start'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="dashboard-column">
          <div className="section-card">
            <h3>My Results</h3>
            <div className="session-list">
              {sessions.length === 0 && <div className="empty-state">No results yet.</div>}
              {sessions.map(session => (
                <div key={session.id} className={`session-card ${session.status}`}>
                  <div className="session-info">
                    <h4>{session.exam_title}</h4>
                    <p className="session-date">{session.started_at ? new Date(session.started_at).toLocaleDateString() : ''}</p>
                  </div>
                  <div className="session-status">
                    {session.status === 'submitted' && <span className="badge success"><CheckCircle size={14}/> Submitted</span>}
                    {session.status === 'active' && <span className="badge warning">In Progress</span>}
                    {session.status === 'blocked' && <span className="badge danger">Blocked</span>}
                    
                    {session.grade != null && <div className="session-grade">Score: {session.grade}</div>}
                    {session.is_annulled && <div className="annulled-tag">ANNULLED</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;
