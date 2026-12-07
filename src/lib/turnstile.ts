import { NextResponse } from 'next/server';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export interface TurnstileVerificationResult {
  success: boolean;
  skipped?: boolean;
  error?: string;
  errorCodes?: string[];
}

function getClientIp(req: Request): string | null {
  const cfConnectingIp = req.headers.get('cf-connecting-ip');
  if (cfConnectingIp) return cfConnectingIp.trim();

  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }

  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();

  return null;
}

/**
 * Verifies a Cloudflare Turnstile token against Cloudflare's siteverify endpoint.
 */
export async function verifyTurnstileToken(
  token: unknown,
  req?: Request
): Promise<TurnstileVerificationResult> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();

  if (!secretKey) {
    console.warn('[Turnstile] TURNSTILE_SECRET_KEY is not configured; skipping verification.');
    return { success: true, skipped: true };
  }

  if (typeof token !== 'string' || !token.trim()) {
    return {
      success: false,
      error: 'Please complete the security verification challenge and try again.',
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token.trim());

    const ip = req ? getClientIp(req) : null;
    if (ip) {
      formData.append('remoteip', ip);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.error(`[Turnstile] Verification HTTP error: ${res.status}`);
      return {
        success: false,
        error: 'Security verification service is temporarily unavailable. Please try again.',
      };
    }

    const data = (await res.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!data.success) {
      const errorCodes = Array.isArray(data['error-codes']) ? data['error-codes'] : [];
      console.warn('[Turnstile] Verification failed:', errorCodes);
      return {
        success: false,
        errorCodes,
        error: 'Security verification failed or expired. Please try again.',
      };
    }

    return { success: true };
  } catch (err) {
    console.error('[Turnstile] Verification exception:', err);
    return {
      success: false,
      error: 'Could not verify security challenge. Please try again.',
    };
  }
}

/**
 * Validates Turnstile token from a request and returns an error NextResponse if invalid,
 * or null when verification succeeds.
 */
export async function requireTurnstile(
  req: Request,
  token: unknown
): Promise<NextResponse | null> {
  const result = await verifyTurnstileToken(token, req);
  if (result.success) {
    return null;
  }

  return NextResponse.json(
    {
      error: result.error || 'Security verification failed. Please try again.',
      turnstileError: true,
    },
    { status: 400 }
  );
}
