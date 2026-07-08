import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  Lock,
  Eye,
  EyeOff,
  Activity,
  AlertCircle,
  CheckCircle2,
  KeyRound,
} from 'lucide-react';

export const ResetPassword: React.FC = () => {
  const navigate = useNavigate();
  
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Check if we are in a recovery session or have access token
  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      // If there is no session, we cannot update the password.
      // But Supabase client automatically processes hashes in URL, so a session is usually set on mount.
      if (!session) {
        console.warn('No active recovery session found. Make sure you clicked the email reset link.');
      }
    };
    checkSession();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!password || !confirmPassword) {
      setError('Please fill in all fields');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: password,
      });

      if (updateError) {
        setError(updateError.message);
      } else {
        setSuccess(true);
        setTimeout(() => {
          navigate('/dashboard');
        }, 1500);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4 relative overflow-hidden">
      {/* Decorative backgrounds */}
      <div className="absolute top-[-30%] right-[-10%] w-[60rem] h-[60rem] rounded-full bg-brand-500/5 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-30%] left-[-10%] w-[60rem] h-[60rem] rounded-full bg-teal-500/5 blur-[120px] pointer-events-none" />

      {/* HEADER */}
      <div className="text-center mb-8 z-10">
        <div className="flex items-center justify-center gap-2 mb-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-brand-500 to-teal-400 flex items-center justify-center shadow-lg shadow-brand-500/25">
            <Activity className="h-6 w-6 text-black" />
          </div>
          <h1 className="text-2xl font-bold text-white">SplitFlow</h1>
        </div>
        <p className="text-slate-400">Account Recovery & Reset</p>
      </div>

      {/* CARD */}
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 z-10 glass-panel shadow-2xl animate-slide-up">
        <div className="flex items-center gap-3 mb-6 text-left border-b border-slate-800/80 pb-4">
          <div className="p-2 rounded-xl bg-brand-500/10 text-brand-400">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Set New Password</h2>
            <p className="text-xs text-slate-500">Provide a secure password for your account</p>
          </div>
        </div>

        {/* ERROR */}
        {error && (
          <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex gap-2">
            <AlertCircle className="text-red-400 w-5 h-5 shrink-0 mt-0.5" />
            <span className="text-red-300 text-sm text-left">{error}</span>
          </div>
        )}

        {/* SUCCESS */}
        {success && (
          <div className="mb-4 p-3 bg-green-500/10 border border-green-500/20 rounded-xl flex gap-2">
            <CheckCircle2 className="text-green-400 w-5 h-5 shrink-0 mt-0.5" />
            <span className="text-green-300 text-sm text-left">
              Password updated successfully! Access granted, redirecting to Dashboard...
            </span>
          </div>
        )}

        {/* FORM */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* PASSWORD */}
          <div>
            <label className="text-sm font-semibold text-slate-300 block text-left">New Password</label>
            <div className="relative mt-1.5">
              <Lock className="absolute left-3.5 top-3 w-5 h-5 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-11 pr-10 py-2.5 bg-slate-900/60 border border-slate-800 focus-ring rounded-xl text-white placeholder-slate-600 sm:text-sm font-medium"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* CONFIRM PASSWORD */}
          <div>
            <label className="text-sm font-semibold text-slate-300 block text-left">Confirm Password</label>
            <div className="relative mt-1.5">
              <Lock className="absolute left-3.5 top-3 w-5 h-5 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full pl-11 pr-3 py-2.5 bg-slate-900/60 border border-slate-800 focus-ring rounded-xl text-white placeholder-slate-600 sm:text-sm font-medium"
                placeholder="Confirm password"
              />
            </div>
          </div>

          {/* SUBMIT */}
          <button
            type="submit"
            disabled={loading || success}
            className="w-full py-3 bg-gradient-to-r from-brand-400 to-teal-400 text-black font-bold rounded-xl hover:from-brand-500 hover:to-teal-500 transition-all shadow-lg shadow-brand-500/10 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <div className="h-5 w-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin mx-auto"></div>
            ) : (
              'Save & Continue'
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
