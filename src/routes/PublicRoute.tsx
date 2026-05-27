// PublicRoute (T-40).
//
// Inverse of ProtectedRoute: if the user is already signed in, redirect
// to the dashboard. Used to wrap /login, /signup, /forgot-password etc.

import { Navigate, Outlet } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export function PublicRoute() {
  const { isAuthenticated, clerkLoaded } = useAuth();

  if (!clerkLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
