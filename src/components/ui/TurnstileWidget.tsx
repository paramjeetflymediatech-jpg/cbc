'use client';

import React, { useEffect, useRef } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          action?: string;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
    __cbcTurnstileOnLoad?: () => void;
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__cbcTurnstileOnLoad';

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';
export const isTurnstileEnabled = Boolean(TURNSTILE_SITE_KEY);

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }

  if (window.turnstile) {
    return Promise.resolve();
  }

  if (turnstileScriptPromise) {
    return turnstileScriptPromise;
  }

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
    );

    if (existingScript) {
      if (window.turnstile) {
        resolve();
        return;
      }
      const prevOnLoad = window.__cbcTurnstileOnLoad;
      window.__cbcTurnstileOnLoad = () => {
        prevOnLoad?.();
        resolve();
      };
      existingScript.addEventListener('load', () => {
        if (window.turnstile) resolve();
      });
      existingScript.addEventListener('error', () => {
        turnstileScriptPromise = null;
        reject(new Error('Failed to load Cloudflare Turnstile script'));
      });
      return;
    }

    window.__cbcTurnstileOnLoad = () => {
      resolve();
    };

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load Cloudflare Turnstile script'));
    };

    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

interface TurnstileWidgetProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  resetKey?: number;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
  action?: string;
  className?: string;
}

export default function TurnstileWidget({
  onVerify,
  onExpire,
  onError,
  resetKey = 0,
  theme = 'light',
  size = 'flexible',
  action,
  className = '',
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });

  useEffect(() => {
    callbacksRef.current = { onVerify, onExpire, onError };
  }, [onVerify, onExpire, onError]);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;

    let isCancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (isCancelled || !containerRef.current || !window.turnstile) return;

        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }

        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          theme,
          size,
          action,
          callback: (token: string) => {
            callbacksRef.current.onVerify(token);
          },
          'expired-callback': () => {
            callbacksRef.current.onVerify('');
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            callbacksRef.current.onVerify('');
            callbacksRef.current.onError?.();
          },
        });
      })
      .catch((err) => {
        console.error('[Turnstile] Widget initialization failed:', err);
        if (!isCancelled) {
          callbacksRef.current.onError?.();
        }
      });

    return () => {
      isCancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [theme, size, action]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors
      }
      callbacksRef.current.onVerify('');
    }
  }, [resetKey]);

  if (!TURNSTILE_SITE_KEY) {
    return null;
  }

  return (
    <div className={`min-h-[65px] w-full ${className}`}>
      <div ref={containerRef} />
    </div>
  );
}
