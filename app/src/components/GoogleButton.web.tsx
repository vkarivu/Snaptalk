import { useEffect, useRef } from 'react';
import { googleWebClientId } from '@/lib/google';

export const googleReady = !!googleWebClientId;

let script: Promise<void> | undefined;
const load = () =>
  (script ??= new Promise((resolve, reject) => {
    if (window.location.protocol === 'http:') {
      // Google asks for this when testing on http://localhost. On HTTPS the browser's default is right.
      const meta = document.createElement('meta');
      meta.name = 'referrer';
      meta.content = 'no-referrer-when-downgrade';
      document.head.append(meta);
    }
    const el = document.createElement('script');
    el.src = 'https://accounts.google.com/gsi/client';
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => { script = undefined; reject(new Error('blocked')); };
    document.head.append(el);
  }));

/** Google's own button, which hands back an ID token without leaving the page. */
export function GoogleButton({ onToken, onError }: { onToken(idToken: string): Promise<void>; onError(text: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onToken, onError });
  handlers.current = { onToken, onError };
  useEffect(() => {
    let gone = false;
    load().then(() => {
      if (gone || !box.current) return;
      const { id } = (window as any).google.accounts;
      id.initialize({ client_id: googleWebClientId, callback: (r: { credential: string }) => void handlers.current.onToken(r.credential) });
      id.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: 320 });
    }).catch(() => handlers.current.onError('Google sign-in could not load. Check your connection or ad blocker, then reload.'));
    return () => { gone = true; };
  }, []);
  return <div ref={box} style={{ minHeight: 44, display: 'flex', justifyContent: 'center' }} />;
}
