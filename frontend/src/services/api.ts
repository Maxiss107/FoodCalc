const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
const ACCESS_TOKEN_KEY = 'foodcalc_access_token';
const REFRESH_TOKEN_KEY = 'foodcalc_refresh_token';

export const tokenStorage = {
  get(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY) || sessionStorage.getItem(ACCESS_TOKEN_KEY);
  },
  getRefresh(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY) || sessionStorage.getItem(REFRESH_TOKEN_KEY);
  },
  setTokens(access: string, refresh: string, remember: boolean) {
    this.clear();
    const storage = remember ? localStorage : sessionStorage;
    storage.setItem(ACCESS_TOKEN_KEY, access);
    storage.setItem(REFRESH_TOKEN_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(REFRESH_TOKEN_KEY);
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

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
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
