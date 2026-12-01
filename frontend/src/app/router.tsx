import { createBrowserRouter, Navigate } from 'react-router-dom';
import { PurchasesPage } from '../features/purchases/pages/PurchasesPage';
import { MainLayout } from '../layouts/MainLayout';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { RecipeConstructorPage } from '../features/recipes/pages/RecipeConstructorPage';
import { ProtectedRoute } from './ProtectedRoute';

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
    element: <div className="p-6 text-xl font-semibold">Экран регистрации</div>,
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {
            path: '/catalog',
            element: <Navigate to="/ingredients" replace />,
          },
          {
            path: '/ingredients',
            element: <div className="text-2xl font-bold">Каталог ингредиентов</div>,
          },
          {
            path: '/recipes',
            element: <div className="text-2xl font-bold">Каталог рецептов</div>,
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
            element: <div className="text-2xl font-bold">Доска заказов и план-факт</div>,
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
