'use client';

import React, { useState } from 'react';
import TurnstileWidget, { isTurnstileEnabled } from '@/components/ui/TurnstileWidget';

export default function HomeContactSection() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
  });
  const [loading, setLoading] = useState(false);
  const [requireLogin, setRequireLogin] = useState(false);
  const [isResumed, setIsResumed] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  React.useEffect(() => {
    try {
      const stored = localStorage.getItem('cbc_pending_enquiry');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.patientName || parsed.email || parsed.phone || parsed.message) {
          setFormData({
            name: parsed.patientName || '',
            email: parsed.email || '',
            phone: parsed.phone && parsed.phone !== 'N/A' ? parsed.phone : '',
            message: parsed.message || '',
          });
          setIsResumed(true);
        }
      }
    } catch {}
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.phone) {
      setStatusMsg({ type: 'error', text: 'Please enter your Name and Mobile Number.' });
      return;
    }

    if (isTurnstileEnabled && !turnstileToken) {
      setStatusMsg({ type: 'error', text: 'Please complete the security verification before submitting.' });
      return;
    }

    setLoading(true);
    setStatusMsg(null);
    setRequireLogin(false);

    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientName: formData.name,
          phone: formData.phone,
          email: formData.email || 'patient@clinicbychoice.com',
          city: '',
          message: formData.message,
          isGeneralContact: true,
          turnstileToken,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.requireLogin || res.status === 409) {
          setRequireLogin(true);
          try {
            localStorage.setItem(
              'cbc_pending_enquiry',
              JSON.stringify({
                formType: 'home_contact',
                patientName: formData.name,
                phone: formData.phone,
                email: formData.email,
                message: formData.message,
                isGeneralContact: true,
                returnUrl: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/',
              })
            );
          } catch (storageErr) {
            console.warn(storageErr);
          }
          setStatusMsg({
            type: 'error',
            text: data.error || 'An account with this email already exists. Please log in first to submit your message.',
          });
        } else {
          setStatusMsg({
            type: 'error',
            text: data.error || 'Failed to submit consultation request. Please try again.',
          });
        }
      } else {
        setStatusMsg({
          type: 'success',
          text: 'Thank you! Your message has been sent to our team. We will contact you shortly.',
        });
        setFormData({ name: '', email: '', phone: '', message: '' });
        setIsResumed(false);
        try {
          localStorage.removeItem('cbc_pending_enquiry');
        } catch {}
      }
    } catch {
      setStatusMsg({
        type: 'error',
        text: 'Network error while submitting consultation request. Please try again.',
      });
    } finally {
      setLoading(false);
      setTurnstileToken('');
      setTurnstileResetKey((prev) => prev + 1);
    }
  };

  return (
    <section
      className="relative py-12 lg:py-3 bg-none lg:bg-[url('/images/contact-doctor1.png')] bg-no-repeat lg:bg-[left_center] lg:bg-contain min-h-fit lg:min-h-[600px] flex items-center bg-gray-50 lg:bg-transparent"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Spacer so Doctor background image shows clearly on desktop */}
          <div className="hidden lg:block lg:col-span-6 min-h-[480px]"></div>

          {/* Right Side Form Card */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end z-10">
            <div className="bg-white p-6 sm:p-10 rounded-3xl shadow-2xl w-full max-w-xl border border-gray-100">
              <span className="text-xs sm:text-sm font-extrabold tracking-widest uppercase text-gray-900 block mb-1">
                CONTACT US
              </span>

              <h2 className="text-3xl sm:text-4xl font-extrabold text-gray-900 leading-tight">
                Have questions? Get in touch!
              </h2>

              <p className="text-gray-600 text-sm sm:text-base font-semibold mt-2 mb-6">
                We encourage you to schedule a consultation
              </p>

              {isResumed && !requireLogin && !statusMsg && (
                <div className="p-4 bg-pink-50 border border-pink-200 text-[#b02151] rounded-2xl text-xs space-y-1 mb-6">
                  <span className="font-extrabold block">Saved Information Restored</span>
                  <p className="text-gray-600 text-[11px]">
                    Your message has been loaded. Please review and click <strong>Send Message</strong> below to submit.
                  </p>
                </div>
              )}

              {statusMsg && (
                <div
                  className={`p-4 rounded-xl text-sm font-bold mb-6 space-y-2 ${statusMsg.type === 'success' ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                >
                  <p>{statusMsg.text}</p>
                  {requireLogin && (
                    <div className="pt-1">
                      <a
                        href={`/login?email=${encodeURIComponent(formData.email)}&redirect=${encodeURIComponent(typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/')}`}
                        className="inline-block bg-[#b02151] hover:bg-[#921941] text-white text-xs font-extrabold px-4 py-2 rounded-lg shadow-sm"
                      >
                        Log In & Continue Submission →
                      </a>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Name</label>
                    <input
                      type="text"
                      required
                      placeholder="Name*"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full border border-gray-300 rounded-full px-4 py-2.5 text-sm text-gray-900 focus:outline-none focus:border-[#fd1d74] transition-colors bg-white"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Email</label>
                    <input
                      type="email"
                      placeholder="Email Address"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full border border-gray-300 rounded-full px-4 py-2.5 text-sm text-gray-900 focus:outline-none focus:border-[#fd1d74] transition-colors bg-white"
                    />
                  </div>
                </div>

                {/* Phone Number */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    required
                    placeholder="Mobile No*"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full border border-gray-300 rounded-full px-4 py-2.5 text-sm text-gray-900 focus:outline-none focus:border-[#fd1d74] transition-colors bg-white"
                  />
                </div>

                {/* Message */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Message</label>
                  <textarea
                    rows={4}
                    placeholder="Message"
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full border border-gray-300 rounded-2xl p-4 text-sm text-gray-900 focus:outline-none focus:border-[#fd1d74] transition-colors resize-none bg-white"
                  ></textarea>
                </div>

                {/* Cloudflare Turnstile */}
                <TurnstileWidget
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken('')}
                  resetKey={turnstileResetKey}
                  action="home_contact"
                />

                {/* Submit Button */}
                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="bg-[#b02151] hover:bg-[#921941] text-white font-extrabold text-sm px-8 py-3 rounded-md uppercase tracking-wider transition-colors shadow-md disabled:opacity-50"
                  >
                    {loading ? 'Sending...' : 'Send Message'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
