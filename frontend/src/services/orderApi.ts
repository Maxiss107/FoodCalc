import { api } from './api';

export type OrderStatus = 'new' | 'done';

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
}

export interface OrderDto {
  id: string;
  number: number;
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

export interface CreateOrderPayload {
  client_name: string;
  recipe_id: string;
  recipe_title: string;
  weight_grams: number;
  planned_cost: number;
  planned_price: number;
  planned_macros: MacroNutrients;
}

export interface SavePlanFactPayload {
  actual_cost: number;
  hours_spent: number;
}

export const ordersApi = {
  async getOrders() {
    return api.get<OrderDto[]>('/orders');
  },

  async createOrder(payload: CreateOrderPayload) {
    return api.post<OrderDto>('/orders', payload);
  },

  async updateOrderStatus(orderId: string, status: OrderStatus) {
    return api.patch<OrderDto>(`/orders/${orderId}/status`, { status });
  },

  async savePlanFact(orderId: string, payload: SavePlanFactPayload) {
    return api.post<OrderDto>(`/orders/${orderId}/plan-fact`, payload);
  },

  async deleteOrder(orderId: string) {
    return api.delete(`/orders/${orderId}`);
  },
};
