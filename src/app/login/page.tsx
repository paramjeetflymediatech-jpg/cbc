'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { Building2, ShieldCheck, AlertCircle, Loader2, KeyRound, CheckCircle2, FileText, Eye, EyeOff } from 'lucide-react';
import TurnstileWidget, { isTurnstileEnabled } from '@/components/ui/TurnstileWidget';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingEnquiryInfo, setPendingEnquiryInfo] = useState<{ patientName?: string; hospitalName?: string } | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  useEffect(() => {
    // 1. Check query param email
    const qEmail = searchParams.get('email');
    if (qEmail) setEmail(qEmail);

    // 2. Check localStorage for pending enquiry
    try {
      const stored = localStorage.getItem('cbc_pending_enquiry');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.email && !qEmail) {
          setEmail(parsed.email);
        }
        setPendingEnquiryInfo({
          patientName: parsed.patientName,
          hospitalName: parsed.hospitalName,
        });
      }
    } catch {
      // ignore
    }
  }, [searchParams]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (isTurnstileEnabled && !turnstileToken) {
      setErrorMessage('Please complete the security verification before signing in.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, turnstileToken }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || 'Login failed. Please check credentials.');
        setLoading(false);
        setTurnstileToken('');
        setTurnstileResetKey((prev) => prev + 1);
        return;
      }

      // Determine destination redirect url if user had a pending enquiry or redirect param
      const queryRedirect = searchParams.get('redirect');
      let targetDestination = queryRedirect || '';

      if (!targetDestination) {
        try {
          const stored = localStorage.getItem('cbc_pending_enquiry');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed.returnUrl) {
              targetDestination = parsed.returnUrl;
            }
          }
        } catch {
          // ignore
        }
      }

      // Redirect user according to role & pending destination
      if (data.user.role === 'HOSPITAL') {
        router.push('/hospital/dashboard');
      } else if (data.user.role === 'SUPER_ADMIN' || data.user.role === 'ADMIN') {
        router.push('/admin/dashboard');
      } else {
        // Patient role: return to previous form page if available, else go to patient dashboard
        if (targetDestination) {
          const separator = targetDestination.includes('?') ? '&' : '?';
          router.push(`${targetDestination}${separator}resume_form=1`);
        } else {
          router.push('/patient/dashboard');
        }
      }
    } catch {
      setErrorMessage('Network error during login.');
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  return (
    <div className="w-full max-w-md bg-white p-8 sm:p-10 rounded-2xl shadow-xl border border-gray-100 space-y-6">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-pink-50 text-[#ec2c6c] flex items-center justify-center mx-auto mb-3">
          <Building2 className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Sign In to CBC Portal</h1>
        <p className="text-xs text-gray-500">Access your hospital portal, patient dashboard, or admin panel</p>
      </div>

      {pendingEnquiryInfo && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1 text-xs text-amber-900">
          <div className="flex items-center space-x-1.5 font-bold">
            <CheckCircle2 className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>Saved Enquiry Ready</span>
          </div>
          <p className="text-[11px] text-amber-800 leading-tight">
            Log in to return to your form
            {pendingEnquiryInfo.hospitalName ? ` for ${pendingEnquiryInfo.hospitalName}` : ''} and confirm submission.
          </p>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl flex items-start space-x-2">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@hospital.com"
            className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#ec2c6c]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">
              Password
            </label>
            <a
              href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`}
              className="text-xs font-bold text-[#ec2c6c] hover:underline"
            >
              Forgot Password?
            </a>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-[#ec2c6c] pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <TurnstileWidget
          onVerify={setTurnstileToken}
          onExpire={() => setTurnstileToken('')}
          resetKey={turnstileResetKey}
          action="login"
        />

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="cbc-btn-primary w-full text-base py-3 flex items-center justify-center space-x-2 shadow-lg"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Signing In...</span>
              </>
            ) : (
              <span>Sign In To Portal</span>
            )}
          </button>
        </div>
      </form>

    
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Header />

      <main className="flex-1 flex items-center justify-center py-16 px-4">
        <Suspense
          fallback={
            <div className="w-full max-w-md bg-white p-12 rounded-2xl shadow-xl border border-gray-100 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#ec2c6c] animate-spin mx-auto" />
              <p className="text-xs text-gray-500 font-medium">Loading login...</p>
            </div>
          }
        >
          <LoginFormContent />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}
