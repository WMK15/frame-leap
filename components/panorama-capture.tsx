'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from './ui';
import { captureSharpest, stitchShots, type PanoramaPhoto, type PanoramaShot } from '../lib/panorama';

function cameraMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera permission was denied. Allow camera access for this secure page, or import a panorama JPEG from your Camera app.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No rear-facing camera was found. Import a panorama JPEG from your Camera app instead.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'The camera is busy or unavailable. Close other camera apps, then try again, or import a panorama JPEG.';
  }
  return 'The camera could not start. Try again, or import a panorama JPEG from your Camera app.';
}

export function PanoramaCapture({ onCancelAction, onAcceptAction, onImportAction }: {
  onCancelAction: () => void;
  onAcceptAction: (photo: PanoramaPhoto) => void;
  onImportAction: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const [cameraState, setCameraState] = useState<'starting' | 'live' | 'error'>('starting');
  const [cameraError, setCameraError] = useState('');
  const [notice, setNotice] = useState('');
  const [shots, setShots] = useState<PanoramaShot[]>([]);
  const [stitch, setStitch] = useState<PanoramaPhoto | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);

  function stopCamera() {
    const active = stream.current;
    stream.current = null;
    active?.getTracks().forEach((track) => track.stop());
    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }
  }

  async function startCamera() {
    stopCamera();
    setCameraState('starting');
    setCameraError('');
    setNotice('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('Camera API unavailable', 'NotSupportedError');
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (!mounted.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      if (!video.current) throw new Error('The camera preview is unavailable.');
      video.current.srcObject = next;
      video.current.muted = true;
      video.current.playsInline = true;
      await video.current.play();
      if (mounted.current) setCameraState('live');
    } catch (error) {
      stopCamera();
      if (mounted.current) {
        setCameraState('error');
        setCameraError(cameraMessage(error));
      }
    }
  }

  useEffect(() => {
    mounted.current = true;
    void startCamera();
    return () => {
      mounted.current = false;
      stopCamera();
    };
    // The modal is mounted for one capture session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function cancel() {
    stopCamera();
    onCancelAction();
  }

  function importInstead() {
    stopCamera();
    onImportAction();
  }

  async function capture() {
    if (!video.current || busy || shots.length >= 4) return;
    setBusy(true);
    setNotice('Capturing a sharp frame…');
    try {
      const shot = await captureSharpest(video.current);
      if (!mounted.current) return;
      const next = [...shots, shot];
      setShots(next);
      if (next.length < 2) {
        setNotice('First shot captured. Pan right until the scene overlaps the ghost guide, then take the next shot.');
        return;
      }
      setNotice('Stitching the shots…');
      const result = await stitchShots(next);
      if (!mounted.current) return;
      setStitch(result);
      setPreview(true);
      setNotice(result.weak
        ? 'Weak overlap on the last shot. Retake it with more of the previous shot visible.'
        : 'Panorama preview ready. Check the seam before accepting.');
    } catch (error) {
      if (mounted.current) setNotice(error instanceof Error ? error.message : 'Could not capture that frame. Try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function retakeLast() {
    setPreview(false);
    setStitch(null);
    setShots((current) => current.slice(0, -1));
    setNotice('Last shot removed. Line up the ghost guide again and take a replacement shot.');
  }

  function addShot() {
    setPreview(false);
    setNotice('Pan farther right, keep some of the last shot in view, then take another shot.');
  }

  function accept() {
    if (!stitch || stitch.weak || busy) return;
    stopCamera();
    onAcceptAction(stitch);
  }

  const last = shots[shots.length - 1];

  return (
    <div className="panorama-overlay" role="dialog" aria-modal="true" aria-labelledby="panorama-title">
      <section className="panorama-panel">
        <header className="panorama-header">
          <div>
            <p className="eyebrow">Make a level</p>
            <h2 id="panorama-title">Capture panorama</h2>
          </div>
          <Button variant="cream" onClick={cancel}>Cancel</Button>
        </header>
        <p className="panorama-lede">Rear camera only, no microphone. Take 2 to 4 shots while panning right. Keep about a third of the last shot in view so the frames overlap.</p>

        {cameraState === 'error' ? <div className="panorama-error">
          <p className="error-message" role="alert">{cameraError}</p>
          <p>You can still make a level by importing a JPEG panorama taken in your phone&apos;s Camera app.</p>
          <div className="button-row">
            <Button variant="amber" onClick={() => void startCamera()}>Try camera again</Button>
            <Button variant="cream" onClick={importInstead}>Import photo instead</Button>
          </div>
        </div> : <>
          <div className={`panorama-camera${preview ? ' panorama-camera--preview' : ''}`}>
            <div className="panorama-video-wrap">
              <video ref={video} className="panorama-video" autoPlay playsInline muted aria-label="Rear camera preview" />
              {cameraState === 'starting' && <p className="panorama-starting" role="status">Starting rear camera…</p>}
              {!preview && last && <div className="panorama-ghost" aria-label="Previous shot alignment reference">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={last.dataUrl} alt="Last shot alignment reference" />
                <span>Last shot</span>
              </div>}
              {!preview && <span className="panorama-guide-line" aria-hidden="true" />}
            </div>

            {preview && stitch ? <div className="panorama-preview">
              <div className="panorama-preview-scroll" tabIndex={0} aria-label="Panorama preview, scroll sideways">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={stitch.dataUrl} alt="Stitched panorama preview" />
              </div>
              <div className="panorama-meta">
                <strong>{stitch.shots} shots · {stitch.width} × {stitch.height}</strong>
                <span>{Math.round(stitch.overlap * 100)}% average overlap</span>
              </div>
              {stitch.weak && <p className="panorama-warning" role="alert">Weak overlap on the last shot. Retake it with more of the previous shot visible; the panorama cannot be accepted until the frames overlap clearly.</p>}
            </div> : <div className="panorama-camera-actions">
              <div className="panorama-progress" aria-live="polite">
                <span>{shots.length ? `Shot ${shots.length} of 4` : 'Ready for the first shot'}</span>
                <span className="panorama-dots" aria-hidden="true">{Array.from({ length: 4 }, (_, index) => <i key={index} className={index < shots.length ? 'is-filled' : ''} />)}</span>
              </div>
              <div className="button-row">
                <Button variant="amber" onClick={() => void capture()} disabled={busy || cameraState !== 'live' || shots.length >= 4}>{busy ? 'Capturing…' : shots.length >= 4 ? 'Four shots ready' : shots.length ? 'Take next shot' : 'Take first shot'}</Button>
                {shots.length >= 2 && <Button variant="cream" onClick={() => setPreview(true)} disabled={!stitch}>Preview panorama</Button>}
              </div>
            </div>}
          </div>

          {preview && stitch && <div className="button-row panorama-actions">
            <Button variant="amber" onClick={accept} disabled={busy || stitch.weak}>Use panorama</Button>
            <Button variant="cream" onClick={retakeLast} disabled={busy}>Retake last shot</Button>
            {shots.length < 4 && <Button variant="cream" onClick={addShot} disabled={busy}>Add another shot</Button>}
          </div>}
          {notice && <p className={`panorama-notice${stitch?.weak ? ' panorama-notice--warning' : ''}`} role="status">{notice}</p>}
        </>}
      </section>
    </div>
  );
}
