import { Navigate, Outlet } from 'react-router-dom';
import { tokenStorage } from '../services/api';

export function ProtectedRoute() {
  const token = tokenStorage.get();

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
