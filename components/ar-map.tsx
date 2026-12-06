'use client';

import { useEffect, useRef, useState } from 'react';
import type { Level } from '../lib/game';
import { Button, Dialog } from './ui';

export function ArMap({ level }: { level: Level }) {
  const [open, setOpen] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;

    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === 'frame-leap:ar-close') setOpen(false);
    };

    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [open]);

  function sendLevel() {
    frameRef.current?.contentWindow?.postMessage(
      { type: 'frame-leap:ar-level', level },
      window.location.origin,
    );
  }

  return (
    <>
      <Button variant="cream" onClick={() => setOpen(true)}>Open AR map</Button>
      <Dialog open={open} onOpenChange={setOpen} title="AR map">
        <p>Print the tracking card or open it on another screen.</p>
        <a href="/ar/card.png" target="_blank" rel="noreferrer">Open tracking card</a>
        {open && (
          <iframe
            ref={frameRef}
            src="/ar/map.html"
            title="MindAR course map"
            allow="camera 'self'"
            onLoad={sendLevel}
            style={{ display: 'block', width: '100%', height: 'min(50vh, 24rem)', minHeight: 220, border: '3px solid #21231d' }}
          />
        )}
        <Button variant="cream" onClick={() => setOpen(false)}>Close map</Button>
      </Dialog>
    </>
  );
}
