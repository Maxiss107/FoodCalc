import { useState, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { ApiError } from '../../../services/api';
import { authApi } from '../../../services/authApi';

export function RegisterForm() {
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    if (password.length < 6) {
      setErrorMessage('Пароль должен содержать минимум 6 символов');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Пароли не совпадают');
      return;
    }

    setIsLoading(true);
    try {
      if (import.meta.env.VITE_MOCK_AUTH === 'true') {
        localStorage.setItem('access_token', 'mock-jwt-token');
        localStorage.setItem(
          'user_profile',
          JSON.stringify({ name: name.trim(), email: email.trim() })
        );
        navigate('/catalog');
        return;
      }

      const data = await authApi.register({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      if (data.access) {
        localStorage.setItem('access_token', data.access);
      }
      navigate('/catalog');
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Не удалось зарегистрироваться. Проверьте подключение к серверу.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMessage && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-600">
          {errorMessage}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-[#1E293B] mb-1.5">
          Имя или название кухни
        </label>
        <div className="relative flex items-center">
          <User size={18} className="absolute left-3.5 text-gray-400 pointer-events-none" />
          <input
            type="text"
            required
            disabled={isLoading}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Мастер кухни"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/20 transition disabled:opacity-60"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[#1E293B] mb-1.5">
          Электронная почта
        </label>
        <div className="relative flex items-center">
          <Mail size={18} className="absolute left-3.5 text-gray-400 pointer-events-none" />
          <input
            type="email"
            required
            disabled={isLoading}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/20 transition disabled:opacity-60"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[#1E293B] mb-1.5">
          Пароль
        </label>
        <div className="relative flex items-center">
          <Lock size={18} className="absolute left-3.5 text-gray-400 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={6}
            disabled={isLoading}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••"
            className="w-full h-11 pl-10 pr-10 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/20 transition disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 text-gray-400 hover:text-gray-600 cursor-pointer"
            aria-label="Показать пароль"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[#1E293B] mb-1.5">
          Повторите пароль
        </label>
        <div className="relative flex items-center">
          <Lock size={18} className="absolute left-3.5 text-gray-400 pointer-events-none" />
          <input
            type={showConfirm ? 'text' : 'password'}
            required
            minLength={6}
            disabled={isLoading}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••••"
            className="w-full h-11 pl-10 pr-10 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/20 transition disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowConfirm((prev) => !prev)}
            className="absolute right-3 text-gray-400 hover:text-gray-600 cursor-pointer"
            aria-label="Показать пароль"
          >
            {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="w-full h-12 mt-2 rounded-full bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] disabled:opacity-60 text-white font-semibold text-sm shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
      >
        <span>{isLoading ? 'Создаём аккаунт...' : 'Создать аккаунт'}</span>
        <ArrowRight size={18} />
      </button>
    </form>
  );
}
