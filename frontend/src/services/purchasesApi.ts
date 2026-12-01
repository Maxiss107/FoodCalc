import { api } from './api';

export type DeficitStatus = 'in_stock' | 'buy_more' | 'buy_from_scratch';

export interface ShoppingItemDto {
  id: string;
  ingredient_name: string;
  unit: 'г' | 'мл' | 'шт';
  required_amount: number;
  stock_amount: number;
  to_buy_amount: number;
  price_per_unit: number; 
  status: DeficitStatus;
}

export interface OrderOptionDto {
  id: string;
  label: string;
}

export const purchasesApi = {
  async getOrdersForShopping() {
    return api.get<OrderOptionDto[]>('/orders?status=new');
  },

  async getShoppingListByOrder(orderId: string) {
    return api.get<ShoppingItemDto[]>(`/orders/${orderId}/shopping-list`);
  },
};
