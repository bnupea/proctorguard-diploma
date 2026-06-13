import { useEffect, useRef, useState, useCallback } from 'react';

// Load a script tag dynamically and return a promise
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

export const useMediaPipe = (videoRef, onViolation, canvasRef = null) => {
  const [isCameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const cameraRef = useRef(null);
  const faceMeshRef = useRef(null);
  const onViolationRef = useRef(onViolation);

  // Keep violation callback up to date without re-running effect
  useEffect(() => {
    onViolationRef.current = onViolation;
  }, [onViolation]);

  useEffect(() => {
    const videoEl = videoRef?.current;
    if (!videoEl) return;

    let cancelled = false;

    async function init() {
      try {
        // Load MediaPipe scripts from CDN
        await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js');
        await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/face_mesh.js');
      } catch {
        if (!cancelled) setCameraError('Failed to load MediaPipe scripts from CDN.');
        return;
      }

      if (cancelled) return;

      // Access the globals that MediaPipe's UMD bundles expose
      const FaceMeshCtor = window.FaceMesh;
      const CameraCtor  = window.Camera;

      if (!FaceMeshCtor || !CameraCtor) {
        setCameraError('MediaPipe globals not found after loading scripts.');
        return;
      }

      const faceMesh = new FaceMeshCtor({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`
      });

      faceMesh.setOptions({
        maxNumFaces: 2,
        refineLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      faceMesh.onResults((results) => {
        const cb = onViolationRef.current;
        if (!cb) return;

        const faces = results.multiFaceLandmarks;

        // 1. No face
        if (!faces || faces.length === 0) {
          cb('no_face', 'No face detected in frame');
          return;
        }

        // 2. Multiple faces
        if (faces.length > 1) {
          cb('multiple_faces', 'Multiple faces detected in frame');
          return;
        }

        // 3. Head pose estimation (single face)
        const landmarks = faces[0];
        const nose       = landmarks[1];
        const leftCheek  = landmarks[234];
        const rightCheek = landmarks[454];

        const faceWidth    = Math.abs(rightCheek.x - leftCheek.x);
        if (faceWidth < 0.001) return; // avoid division by zero
        const ratio = Math.abs(nose.x - leftCheek.x) / faceWidth;
        if (ratio < 0.25 || ratio > 0.75) {
          cb('tab_switch', 'Sustained head turn detected');
        }

        // Draw landmarks if canvasRef is provided
        if (canvasRef && canvasRef.current) {
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d');
          const video = videoRef.current;
          
          if (canvas.width !== video.videoWidth) {
              canvas.width = video.videoWidth;
              canvas.height = video.videoHeight;
          }
          
          ctx.save();
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          
          // Draw face mesh
          ctx.fillStyle = '#38bdf8';
          for (const face of faces) {
              for (const landmark of face) {
                  const x = landmark.x * canvas.width;
                  const y = landmark.y * canvas.height;
                  ctx.beginPath();
                  ctx.arc(x, y, 1, 0, 2 * Math.PI);
                  ctx.fill();
              }
          }
          ctx.restore();
        }
      });

      faceMeshRef.current = faceMesh;

      try {
        const cam = new CameraCtor(videoEl, {
          onFrame: async () => {
            if (faceMeshRef.current) {
              await faceMeshRef.current.send({ image: videoEl });
            }
          },
          width: 320,
          height: 240
        });

        cameraRef.current = cam;
        await cam.start();
        if (!cancelled) setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError('Camera access denied or device not found. You must enable camera to take the exam.');
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      if (cameraRef.current) {
        try { cameraRef.current.stop(); } catch { /* ignore */ }
        cameraRef.current = null;
      }
      if (faceMeshRef.current) {
        try { faceMeshRef.current.close(); } catch { /* ignore */ }
        faceMeshRef.current = null;
      }
    };
  }, [videoRef]);

  return { isCameraReady, cameraError };
};
