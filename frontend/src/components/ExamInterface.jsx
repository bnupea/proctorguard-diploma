import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useMediaPipe } from '../hooks/useMediaPipe';
import ViolationToast from './ViolationToast';

const isMobileDevice = () => {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
};

const ExamInterface = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [examData, setExamData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [examStatus, setExamStatus] = useState('INIT'); // INIT, ACTIVE, BLOCKED, SUBMITTED, SCREEN_LOST
  const [notifications, setNotifications] = useState([]);
  const [timeLeft, setTimeLeft] = useState(null);
  const [isMobile] = useState(isMobileDevice());
  const [isScreenReady, setIsScreenReady] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  
  const videoRef = useRef(null);
  const screenRef = useRef(null);
  const screenStreamRef = useRef(null);
  const canvasRef = useRef(null);
  const wsRef = useRef(null);
  const lastViolationRef = useRef(0);

  const addNotification = useCallback((type, message) => {
    const id = Date.now() + Math.random();
    setNotifications(prev => [...prev, { id, type, message }]);
    setTimeout(() => {
        setNotifications(prev => prev.filter(n => n.id !== id));
    }, 5000);
  }, []);

  const removeNotification = useCallback((id) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const handleViolation = useCallback((type, message) => {
    const now = Date.now();
    if (now - lastViolationRef.current < 2000) return;
    lastViolationRef.current = now;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        payload: { event_type: type, message: message }
      }));
    }
  }, []);

  const { isCameraReady, cameraError } = useMediaPipe(videoRef, handleViolation);

  // Fetch exam data and setup WS
  useEffect(() => {
    if (isMobile) return;

    const fetchExam = async () => {
      const token = localStorage.getItem('access_token');
      try {
        const res = await fetch(`http://localhost:8001/api/student/sessions/${sessionId}/`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setExamData(data);
          setIsVideoEnabled(data.enable_video_streaming);
          
          if (data.status === 'blocked') setExamStatus('BLOCKED');
          else if (data.status === 'submitted') setExamStatus('SUBMITTED');
          
          if (data.started_at) {
              const start = new Date(data.started_at).getTime();
              const durationMs = data.duration_minutes * 60 * 1000;
              const end = start + durationMs;
              const remaining = Math.max(0, Math.floor((end - Date.now()) / 1000));
              setTimeLeft(remaining);
              if (remaining === 0 && data.status === 'active') {
                  handleSubmit(); // auto submit if time is already up
              }
          }
        } else {
          setExamStatus('BLOCKED');
        }
      } catch (err) {
        setExamStatus('BLOCKED');
      }
    };
    fetchExam();

    const token = localStorage.getItem('access_token');
    wsRef.current = new WebSocket(`ws://localhost:8001/ws/exam/${sessionId}/?token=${token}`);
    wsRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'session_blocked') {
          setExamStatus('BLOCKED');
        } else if (data.type === 'violation_ack') {
            addNotification(data.event_type, data.message);
        } else if (data.type === 'video_toggle') {
            setIsVideoEnabled(data.enabled);
        }
      } catch { /* ignore */ }
    };

    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [sessionId, isMobile, addNotification]);

  // Timer logic
  useEffect(() => {
      if (examStatus !== 'ACTIVE' || timeLeft === null) return;
      
      if (timeLeft <= 0) {
          handleSubmit();
          return;
      }
      
      const timer = setInterval(() => {
          setTimeLeft(prev => {
              if (prev <= 1) {
                  clearInterval(timer);
                  handleSubmit();
                  return 0;
              }
              return prev - 1;
          });
      }, 1000);
      return () => clearInterval(timer);
  }, [examStatus, timeLeft]);

  // Constraints
  useEffect(() => {
    if (examStatus !== 'ACTIVE') return;

    const handleCopy = (e) => {
      e.preventDefault();
      if (e.clipboardData) e.clipboardData.setData('text/plain', 'Copying is prohibited.');
      handleViolation('copy_attempt', 'Student attempted to copy text.');
    };

    const handleContextMenu = (e) => e.preventDefault();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') handleViolation('tab_switch', 'Exam tab was hidden');
    };

    const handleBlur = () => handleViolation('window_blur', 'Exam window lost focus');

    document.addEventListener('copy', handleCopy);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);

    let frameInterval;
    if (videoRef.current && canvasRef.current) {
      frameInterval = setInterval(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          
          // We keep the camera active for local AI face detection,
          // but we STOP broadcasting the video_frame to the proctor 
          // to save bandwidth and only broadcast the screen.

          // Screen frame
          if (isVideoEnabled && screenRef.current && screenRef.current.readyState >= 2 && screenRef.current.videoWidth > 0) {
            const screenVideo = screenRef.current;
            canvas.width = 1280;
            canvas.height = 720;
            ctx.drawImage(screenVideo, 0, 0, canvas.width, canvas.height);
            // Using image/webp for better compression/quality ratio
            const base64Screen = canvas.toDataURL('image/webp', 0.8);
            
            wsRef.current.send(JSON.stringify({
              payload: { event_type: 'screen_frame', image: base64Screen }
            }));
          }
        }
      }, 100); // 10 FPS for a very smooth stream
    }

    return () => {
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      if (frameInterval) clearInterval(frameInterval);
    };
  }, [examStatus, handleViolation, isVideoEnabled]);

  const handleSubmit = async () => {
    const token = localStorage.getItem('access_token');
    try {
      const res = await fetch(`http://localhost:8001/api/student/sessions/${sessionId}/submit/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers })
      });
      if (res.ok) {
        setExamStatus('SUBMITTED');
        setTimeout(() => navigate('/student'), 3000);
      }
    } catch (err) {
      console.error('Submit failed:', err);
    }
  };

  const formatTime = (seconds) => {
      if (seconds === null) return "--:--";
      const m = Math.floor(seconds / 60);
      const s = seconds % 60;
      return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const requestScreenShare = async () => {
      try {
          const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          if (screenRef.current) {
              screenRef.current.srcObject = stream;
              screenRef.current.play().catch(e => console.error("Screen play error:", e));
          }
          screenStreamRef.current = stream;
          setIsScreenReady(true);
          
          stream.getVideoTracks()[0].onended = () => {
              setIsScreenReady(false);
              setExamStatus('SCREEN_LOST');
              handleViolation('screen_stopped', 'Student stopped screen sharing');
          };
      } catch (err) {
          console.error("Screen share error:", err);
          alert("Screen sharing is required to start the exam.");
      }
  };

  if (isMobile) {
    return (
      <div className="exam-blocked">
        <h2>Mobile Devices Restricted</h2>
        <p>This examination requires a desktop or laptop computer with a working webcam.</p>
      </div>
    );
  }

  if (examStatus === 'BLOCKED') {
    return (
      <div className="exam-blocked">
        <h2>Exam Terminated</h2>
        <p>Your session has been blocked due to suspicious activity. Please contact your proctor.</p>
      </div>
    );
  }

  if (examStatus === 'SUBMITTED') {
    return (
      <div className="exam-blocked success">
        <h2>Exam Submitted</h2>
        <p>Your responses have been recorded successfully. Returning to dashboard...</p>
      </div>
    );
  }

  if (examStatus === 'SCREEN_LOST') {
    return (
      <div className="exam-blocked warning" style={{borderTopColor: 'var(--warning)'}}>
        <h2>Exam Paused</h2>
        <p>Screen sharing was disconnected. You must share your screen to continue.</p>
        <button className="primary-btn mt-2" onClick={async () => {
            await requestScreenShare();
            if (screenStreamRef.current && screenStreamRef.current.active) {
                setExamStatus('ACTIVE');
            }
        }}>
            Re-share Screen
        </button>
      </div>
    );
  }

  return (
    <div className="exam-container">
      <ViolationToast notifications={notifications} removeNotification={removeNotification} />
      
      {/* Hidden screen video element (visually hidden to avoid browser pausing it) */}
      <video ref={screenRef} autoPlay playsInline muted style={{ position: 'absolute', width: '1px', height: '1px', opacity: 0, pointerEvents: 'none', zIndex: -10 }} />
      
      {examStatus === 'ACTIVE' && (
          <>
            <header className="exam-header">
              <h1>{examData?.exam_title}</h1>
              <div className="timer">
                  <span style={{fontSize: '0.875rem', color: 'var(--text-secondary)', marginRight: '8px', fontWeight: '500'}}>TIME REMAINING</span>
                  {formatTime(timeLeft)}
              </div>
            </header>

            <main className="exam-content">
              {examData?.questions?.map((q, idx) => (
                <div key={q.id} className="question-block">
                  <h3>Question {idx + 1}</h3>
                  <p>{q.text}</p>
                  <div className="choices-list">
                    {q.choices.map(c => (
                      <label key={c.id} className="choice-label">
                        <input 
                          type="radio" 
                          name={`q_${q.id}`} 
                          value={c.id}
                          onChange={() => setAnswers(prev => ({...prev, [q.id]: c.id}))}
                        />
                        {c.text}
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              <button className="primary-btn submit-btn" onClick={() => {
                  if (window.confirm("Are you sure you want to submit your exam?")) {
                      handleSubmit();
                  }
              }}>
                Submit Exam
              </button>
            </main>
          </>
      )}

      {/* SINGLE VIDEO CONTAINER: Switches class instead of unmounting */}
      <div className={examStatus === 'INIT' ? 'exam-blocked primary' : 'camera-feed-container'}>
        {examStatus === 'INIT' && (
          <>
            <h2>System Verification</h2>
            <p style={{marginBottom: '1.5rem'}}>Please allow camera and screen sharing to begin.</p>
          </>
        )}
        
        <video 
            ref={videoRef} 
            autoPlay 
            playsInline 
            muted 
            style={examStatus === 'INIT' ? {width: '100%', aspectRatio: '4/3', borderRadius: '12px', background: 'black', objectFit: 'cover'} : {width: '100%', height: '100%', objectFit: 'cover'}} 
        />
        
        {examStatus === 'INIT' && (
          <>
            {cameraError && <p className="error-message" style={{marginTop: '1rem'}}>{cameraError}</p>}
            
            {!isScreenReady ? (
                <button 
                  className="primary-btn mt-2" 
                  onClick={requestScreenShare}
                >
                  Share Screen to Continue
                </button>
            ) : (
                <div style={{marginTop: '1rem', color: 'var(--success)', fontWeight: 'bold'}}>
                    ✓ Screen Shared
                </div>
            )}
            
            <button 
              className="primary-btn mt-2" 
              disabled={!isCameraReady || !isScreenReady}
              onClick={() => setExamStatus('ACTIVE')}
              style={{marginTop: '1rem'}}
            >
              {isCameraReady && isScreenReady ? "Start Exam" : "Waiting for permissions..."}
            </button>
          </>
        )}
      </div>

      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
};

export default ExamInterface;
