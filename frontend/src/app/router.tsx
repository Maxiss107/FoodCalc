import { createBrowserRouter, Navigate } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout';
import { LoginPage } from '../features/auth/pages/LoginPage';
import CatalogPage from '../features/catalog/pages/CatalogPage';
import { RecipeConstructorPage } from '../features/recipes/pages/RecipeConstructorPage';
import { OrdersBoardPage } from '../features/orders/pages/OrdersBoardPage';
import { PurchasesPage } from '../features/purchases/pages/PurchasesPage';
import { ProtectedRoute } from './ProtectedRoute';
import { RegisterPage } from '../features/auth/pages/RegisterPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to="/login" replace />,
  },
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/register',
    element: <RegisterPage />,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            path: '/catalog',
            element: <CatalogPage />,
          },
          {
            path: '/ingredients',
            element: <Navigate to="/catalog?tab=ingredients" replace />,
          },
          {
            path: '/recipes',
            element: <Navigate to="/catalog?tab=recipes" replace />,
          },
          {
            path: '/recipes/new',
            element: <RecipeConstructorPage />,
          },
          {
            path: '/recipes/:id/edit',
            element: <RecipeConstructorPage />,
          },
          {
            path: '/orders',
            element: <OrdersBoardPage />,
          },
          {
            path: '/purchases',
            element: <PurchasesPage />,
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <div className="p-6 text-xl text-red-600">404 — Страница не найдена</div>,
  },
]);
