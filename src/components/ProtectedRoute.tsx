import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AIChatWidget } from './AIChatWidget';

interface ProtectedRouteProps {
  children?: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center">
          <div className="h-12 w-12 rounded-full border-2 border-slate-800"></div>
          <div className="absolute h-12 w-12 rounded-full border-t-2 border-brand-500 animate-spin"></div>
        </div>
        <p className="mt-4 text-sm font-medium text-slate-400 animate-pulse-subtle">
          Securing connection...
        </p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      {children ? children : <Outlet />}
      <AIChatWidget />
    </>
  );
};
