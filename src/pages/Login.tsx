import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signIn } from '../services/auth';
import { supabase } from '../lib/supabase';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Activity,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';

export const Login: React.FC = () => {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [fpLoading, setFpLoading] = useState(false);
  const [fpEmailSent, setFpEmailSent] = useState(false);

  // LOGIN
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { user, error: authError } = await signIn(email, password);

      if (authError) {
        setError(authError.message);
      } else if (user) {
        setSuccess(true);
        setTimeout(() => {
          navigate('/dashboard');
        }, 1000);
      }
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  // FORGOT PASSWORD
  const handleForgotPassword = async () => {
    if (!email) {
      setError('Enter your email first');
      return;
    }

    setError(null);
    setFpLoading(true);
    setFpEmailSent(false);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        setError(error.message);
      } else {
        setFpEmailSent(true);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to send reset email');
    } finally {
      setFpLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4">

      {/* HEADER */}
      <div className="text-center mb-8">
        <div className="flex items-center justify-center gap-2 mb-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-brand-500 to-teal-400 flex items-center justify-center">
            <Activity className="h-6 w-6 text-black" />
          </div>
          <h1 className="text-2xl font-bold text-white">SplitFlow</h1>
        </div>
        <p className="text-slate-400">Smart expense splitting</p>
      </div>

      {/* CARD */}
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6">

        {/* ERROR */}
        {error && (
          <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex gap-2">
            <AlertCircle className="text-red-400 w-5 h-5" />
            <span className="text-red-300 text-sm">{error}</span>
          </div>
        )}

        {/* SUCCESS LOGIN */}
        {success && (
          <div className="mb-4 p-3 bg-green-500/10 border border-green-500/20 rounded-lg flex gap-2">
            <CheckCircle2 className="text-green-400 w-5 h-5" />
            <span className="text-green-300 text-sm">
              Login successful! Redirecting...
            </span>
          </div>
        )}

        {/* RESET EMAIL SENT */}
        {fpEmailSent && (
          <div className="mb-4 p-3 bg-green-500/10 border border-green-500/20 rounded-lg flex gap-2">
            <CheckCircle2 className="text-green-400 w-5 h-5" />
            <span className="text-green-300 text-sm">
              Reset link sent! Check your email.
            </span>
          </div>
        )}

        {/* FORM */}
        <form onSubmit={handleSubmit} className="space-y-4">

          {/* EMAIL */}
          <div>
            <label className="text-sm text-slate-300">Email</label>
            <div className="relative mt-1">
              <Mail className="absolute left-3 top-3 w-5 h-5 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white"
                placeholder="Enter email"
              />
            </div>
          </div>

          {/* PASSWORD */}
          <div>
            <label className="text-sm text-slate-300">Password</label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-3 w-5 h-5 text-slate-500" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-10 pr-10 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white"
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-2.5 text-slate-400"
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>

          {/* FORGOT PASSWORD */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleForgotPassword}
              className="text-sm text-brand-400 hover:text-brand-300"
            >
              {fpLoading ? 'Sending...' : 'Forgot password?'}
            </button>
          </div>

          {/* SUBMIT */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 bg-gradient-to-r from-brand-400 to-teal-400 text-black font-bold rounded-lg"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

        </form>

        {/* SIGNUP */}
        <p className="text-center text-sm text-slate-400 mt-4">
          Don’t have an account?{' '}
          <Link to="/signup" className="text-brand-400">
            Sign up
          </Link>
        </p>

      </div>
    </div>
  );
};