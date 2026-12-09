const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
const ACCESS_TOKEN_KEY = 'foodcalc_access_token';
const REFRESH_TOKEN_KEY = 'foodcalc_refresh_token';

let sessionEpoch = 0;
let pendingRefresh: Promise<string | null> | null = null;

function writeTokens(access: string, refresh: string, remember: boolean): void {
  clearStoredTokens();
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem(ACCESS_TOKEN_KEY, access);
  storage.setItem(REFRESH_TOKEN_KEY, refresh);
}

function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}

export const tokenStorage = {
  get(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY);
  },
  getRefresh(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
  },
  setTokens(access: string, refresh: string, remember: boolean) {
    sessionEpoch += 1;
    pendingRefresh = null;
    writeTokens(access, refresh, remember);
  },
  isRemembered(): boolean {
    return localStorage.getItem(ACCESS_TOKEN_KEY) !== null;
  },
  clear() {
    sessionEpoch += 1;
    pendingRefresh = null;
    clearStoredTokens();
  },
};

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

function getErrorMessage(data: unknown, status: number): string {
  if (data && typeof data === 'object' && 'detail' in data) {
    const detail = data.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;

    if (Array.isArray(detail)) {
      const fieldNames: Record<string, string> = {
        name: 'Название',
        items: 'Состав',
        ingredient_id: 'Ингредиент',
        sub_recipe_id: 'Полуфабрикат',
        recipe_id: 'Рецепт',
        amount_grams: 'Количество',
        weight_grams: 'Вес',
        output_weight: 'Выход блюда',
        safety_margin_percent: 'Запас на изменение цен',
        customer_name: 'Имя клиента',
        total_price: 'Цена',
        actual_cost: 'Фактические расходы',
        actual_time_minutes: 'Затраченное время',
      };
      const messages = detail.flatMap((issue: unknown) => {
        if (typeof issue === 'string') return issue.trim() ? [issue] : [];
        if (!issue || typeof issue !== 'object' || !('msg' in issue)
            || typeof issue.msg !== 'string') return [];
        const location = 'loc' in issue && Array.isArray(issue.loc)
          ? issue.loc.flatMap((part: unknown) => {
              if (typeof part === 'number') return [`строка ${part + 1}`];
              if (typeof part !== 'string' || part === 'body' || part === 'payload') return [];
              return [fieldNames[part] ?? part];
            }).join(' / ')
          : '';
        return [location ? `${location}: ${issue.msg}` : issue.msg];
      });
      if (messages.length > 0) return [...new Set(messages)].join('\n');
    }
  }
  return `Ошибка запроса (${status})`;
}

const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh'];

function isAuthEndpoint(endpoint: string): boolean {
  return AUTH_ENDPOINTS.includes(endpoint.split('?')[0]);
}

function endSession(expectedEpoch: number, expectedRefresh: string): void {
  if (sessionEpoch !== expectedEpoch || tokenStorage.getRefresh() !== expectedRefresh) {
    return;
  }
  tokenStorage.clear();
  if (!window.location.pathname.startsWith('/login')) {
    window.location.assign('/login');
  }
}

/** Параллельные 401 ждут один общий рефреш, а не плодят запросы. */
function refreshAccessToken(): Promise<string | null> {
  if (!pendingRefresh) {
    const startEpoch = sessionEpoch;
    const refreshPromise = performRefresh(startEpoch).finally(() => {
      if (pendingRefresh === refreshPromise) {
        pendingRefresh = null;
      }
    });
    pendingRefresh = refreshPromise;
  }
  return pendingRefresh;
}

async function performRefresh(startEpoch: number): Promise<string | null> {
  const refreshToken = tokenStorage.getRefresh();
  if (!refreshToken) return null;

  const isStaleSession = () =>
    sessionEpoch !== startEpoch || tokenStorage.getRefresh() !== refreshToken;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: refreshToken }),
    });
  } catch {
    // Сетевая ошибка — сессию не трогаем, попробуем при следующем запросе.
    return null;
  }

  if (isStaleSession()) {
    // Пользователь вышел или сменил аккаунт во время refresh — старый ответ игнорируем.
    return null;
  }

  if (!response.ok) {
    // Refresh истёк или отозван — завершаем сессию и уходим на вход.
    if (response.status === 400 || response.status === 401) {
      endSession(startEpoch, refreshToken);
    }
    return null;
  }

  const data = (await response.json().catch(() => null)) as {
    access?: unknown;
    refresh?: unknown;
  } | null;
  if (isStaleSession() || !data || typeof data.access !== 'string') return null;

  const nextRefresh = typeof data.refresh === 'string' ? data.refresh : refreshToken;
  // Новая пара кладётся туда, где лежала старая ("Запомнить меня").
  writeTokens(data.access, nextRefresh, tokenStorage.isRemembered());
  return data.access;
}

async function request<T>(
  endpoint: string,
  options: RequestOptions = {},
  retried = false,
): Promise<T> {
  const requestEpoch = sessionEpoch;
  const token = tokenStorage.get();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  // DELETE may return a JSON Content-Type with no response body.
  const hasNoContent = response.status === 204 || response.status === 205;
  const data = isJson && !hasNoContent ? await response.json() : null;

  if (!response.ok) {
    // 401 на защищённом запросе — один раз обновляем токен и повторяем в рамках той же сессии.
    if (
      response.status === 401 &&
      !retried &&
      !isAuthEndpoint(endpoint) &&
      sessionEpoch === requestEpoch
    ) {
      const freshToken = await refreshAccessToken();
      if (freshToken && sessionEpoch === requestEpoch) {
        return request<T>(endpoint, options, true);
      }
    }
    throw new ApiError(response.status, getErrorMessage(data, response.status), data);
  }

  return data as T;
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: 'POST', body }),
  put: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: 'PUT', body }),
  patch: <T>(endpoint: string, body?: unknown) =>
    request<T>(endpoint, { method: 'PATCH', body }),
  delete: <T>(endpoint: string) => request<T>(endpoint, { method: 'DELETE' }),
};
