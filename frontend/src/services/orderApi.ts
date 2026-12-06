import { api } from './api';

export type OrderStatus = 'new' | 'purchased' | 'in_progress' | 'done';

export interface MacroNutrients {
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
}

export interface PlanFactResult {
  actual_cost: number;
  hours_spent: number;
  cost_deviation: number;
  net_profit: number;
  hourly_rate: number | null;
}

export interface OrderDto {
  id: string;
  /** Короткий отображаемый номер, формируется из UUID заказа. */
  number: string;
  client_name: string;
  recipe_id: string;
  recipe_title: string;
  weight_grams: number;
  planned_cost: number;
  planned_price: number;
  planned_macros: MacroNutrients;
  status: OrderStatus;
  created_at: string;
  plan_fact?: PlanFactResult;
}

export interface CreateOrderItemPayload {
  recipe_id: string;
  weight_grams: number;
}

/**
 * Данные формы. Поля display нужны только интерфейсу и не отправляются на сервер.
 * В API передаются customer_name, total_price и items.
 */
export interface CreateOrderPayload {
  customer_name: string;
  total_price: number;
  items: CreateOrderItemPayload[];
  display: {
    recipe_title: string;
    weight_grams: number;
    planned_cost: number;
    planned_macros: MacroNutrients;
  };
}

export interface SavePlanFactPayload {
  actual_cost: number;
  /** В форме время вводится в часах; API получает минуты. */
  hours_spent: number;
}

interface ApiRecipeSnapshot {
  recipe_id?: string;
  name?: string;
  total_weight?: number | string;
  nutrition_total?: Partial<Record<keyof MacroNutrients, number | string>>;
}

interface ApiOrderItem {
  recipe_id: string | null;
  weight_grams: number | string | null;
  recipe_title_snapshot: string;
  unit_cost_snapshot: number | string;
  recipe_snapshot: ApiRecipeSnapshot;
}

interface ApiOrder {
  id: string;
  customer_name: string;
  total_price: number | string;
  planned_cost: number | string;
  actual_cost: number | string | null;
  actual_time_minutes: number | null;
  status: OrderStatus;
  items: ApiOrderItem[];
  created_at: string;
}

interface ApiPlanFactResult {
  order_id: string;
  order_price: number | string;
  planned_cost: number | string;
  actual_cost: number | string;
  actual_time_minutes: number;
  cost_deviation: number | string;
  planned_profit: number | string;
  actual_profit: number | string;
  hourly_rate: number | string | null;
}

const toNumber = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;
// Backend использует ROUND_HALF_UP, в том числе для отрицательной прибыли.
const roundHalfUp = (value: number): number => Math.sign(value) * Math.round(Math.abs(value));

const emptyMacros = (): MacroNutrients => ({
  calories: 0,
  proteins: 0,
  fats: 0,
  carbs: 0,
});

function mapApiOrder(order: ApiOrder): OrderDto {
  const items = order.items ?? [];
  const firstItem = items[0];
  const macros = items.reduce((total, item) => {
    const nutrition = item.recipe_snapshot?.nutrition_total;
    total.calories += toNumber(nutrition?.calories);
    total.proteins += toNumber(nutrition?.proteins);
    total.fats += toNumber(nutrition?.fats);
    total.carbs += toNumber(nutrition?.carbs);
    return total;
  }, emptyMacros());

  const titles = items
    .map((item) => item.recipe_title_snapshot || item.recipe_snapshot?.name || 'Рецепт')
    .filter(Boolean);
  const recipeTitle = titles.length > 1
    ? `${titles[0]} и ещё ${titles.length - 1}`
    : titles[0] ?? 'Без рецепта';

  const weight = items.reduce(
    (total, item) => total + toNumber(item.weight_grams ?? item.recipe_snapshot?.total_weight),
    0,
  );
  const plannedCost = toNumber(order.planned_cost);
  const plannedPrice = toNumber(order.total_price);
  const actualCost = order.actual_cost === null ? null : toNumber(order.actual_cost);
  const actualMinutes = order.actual_time_minutes;
  const plannedCostCents = Math.round(plannedCost * 100);
  const plannedPriceCents = Math.round(plannedPrice * 100);
  const actualCostCents = actualCost === null ? null : Math.round(actualCost * 100);

  const planFact = actualCostCents !== null && actualMinutes !== null
    ? {
        actual_cost: actualCostCents / 100,
        hours_spent: round2(actualMinutes / 60),
        cost_deviation: (actualCostCents - plannedCostCents) / 100,
        net_profit: (plannedPriceCents - actualCostCents) / 100,
        hourly_rate: actualMinutes > 0
          ? roundHalfUp((plannedPriceCents - actualCostCents) * 60 / actualMinutes) / 100
          : null,
      }
    : undefined;

  const compactId = order.id.replaceAll('-', '').slice(-6).toUpperCase();
  const date = new Date(order.created_at);

  return {
    id: order.id,
    number: compactId,
    client_name: order.customer_name,
    recipe_id: firstItem?.recipe_id ?? firstItem?.recipe_snapshot?.recipe_id ?? '',
    recipe_title: recipeTitle,
    weight_grams: weight,
    planned_cost: plannedCost,
    planned_price: plannedPrice,
    planned_macros: {
      calories: round2(macros.calories),
      proteins: round2(macros.proteins),
      fats: round2(macros.fats),
      carbs: round2(macros.carbs),
    },
    status: order.status,
    created_at: Number.isNaN(date.getTime()) ? order.created_at : date.toLocaleDateString('ru-RU'),
    plan_fact: planFact,
  };
}

function mapPlanFact(result: ApiPlanFactResult): PlanFactResult {
  return {
    actual_cost: toNumber(result.actual_cost),
    hours_spent: round2(result.actual_time_minutes / 60),
    cost_deviation: toNumber(result.cost_deviation),
    net_profit: toNumber(result.actual_profit),
    hourly_rate: result.hourly_rate === null ? null : toNumber(result.hourly_rate),
  };
}

export const ordersApi = {
  async getOrders(): Promise<OrderDto[]> {
    const data = await api.get<ApiOrder[]>('/orders');
    return data.map(mapApiOrder);
  },

  async createOrder(payload: CreateOrderPayload): Promise<OrderDto> {
    const data = await api.post<ApiOrder>('/orders', {
      customer_name: payload.customer_name,
      total_price: payload.total_price,
      items: payload.items,
    });
    return mapApiOrder(data);
  },

  async updateOrderStatus(orderId: string, status: OrderStatus): Promise<OrderDto> {
    const data = await api.patch<ApiOrder>(`/orders/${orderId}/status`, { status });
    return mapApiOrder(data);
  },

  async savePlanFact(orderId: string, payload: SavePlanFactPayload): Promise<PlanFactResult> {
    const actualTimeMinutes = Math.round(payload.hours_spent * 60);
    const data = await api.post<ApiPlanFactResult>(`/orders/${orderId}/plan-fact`, {
      actual_cost: payload.actual_cost,
      actual_time_minutes: actualTimeMinutes,
    });
    return mapPlanFact(data);
  },

  async deleteOrder(orderId: string): Promise<void> {
    await api.delete<void>(`/orders/${orderId}`);
  },
};
