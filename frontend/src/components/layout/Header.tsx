import { useEffect, useState } from 'react';
import { api } from '../../services/api';

interface HeaderProps {
  onMenuClick?: () => void;
}

interface UserProfile {
  name?: string;
  email?: string;
}

export function Header({ onMenuClick }: HeaderProps) {
  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const raw = localStorage.getItem('user_profile');
      return raw ? (JSON.parse(raw) as UserProfile) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (import.meta.env.VITE_MOCK_AUTH === 'true') return;

    api
      .get<{ id: string; email: string; name?: string }>('/auth/me')
      .then((me) => {
        const nextProfile = { name: me.name, email: me.email };
        setProfile(nextProfile);
        localStorage.setItem('user_profile', JSON.stringify(nextProfile));
      })
      .catch((err) => console.error('Ошибка загрузки профиля:', err));
  }, []);

  const displayEmail = profile.email || 'user@foodcalc.ru';
  const displayName =
    profile.name?.trim() ||
    (profile.email ? profile.email.split('@')[0] : 'Мастер кухни');
  const avatarLetter = displayName.charAt(0).toUpperCase() || 'М';

  return (
    <header
      style={{ height: 'var(--header-height)' }}
      className="sticky top-0 z-10 flex items-center justify-between px-6 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] shrink-0"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onMenuClick}
          className="lg:hidden px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-sm text-[var(--text-main)] hover:bg-gray-50"
          aria-label="Открыть меню"
        >
          ☰
        </button>

        <span className="text-sm text-[var(--text-muted)] hidden sm:inline">
          Рабочее пространство мастера
        </span>
      </div>

      <div className="flex items-center gap-3">
        <div className="text-right hidden sm:block">
          <div className="text-sm font-semibold text-[var(--text-main)]">
            {displayName}
          </div>
          <div className="text-xs text-[var(--text-muted)]">
            {displayEmail}
          </div>
        </div>
        <div className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent-primary)]/20 flex items-center justify-center text-sm font-bold">
          {avatarLetter}
        </div>
      </div>
    </header>
  );
}
