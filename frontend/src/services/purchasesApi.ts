import { api } from './api';

export type DeficitStatus = 'in_stock' | 'partial' | 'out_of_stock';

export interface ShoppingItemDto {
  id: string;
  ingredient_name: string;
  unit: 'г' | 'мл' | 'шт';
  required_amount: number;
  stock_amount: number;
  to_buy_amount: number;
  package_weight: number;
  purchase_price: number;
  status: DeficitStatus;
  status_label?: string;
  packs_to_buy: number;
  leftover_grams: number;
  estimated_cost: number;
}

export interface ShoppingListDto {
  items: ShoppingItemDto[];
  total_estimated_cost: number;
}

export interface OrderOptionDto {
  id: string;
  label: string;
}

interface ShoppingListResponse {
  items: {
    ingredient_id: string | null;
    ingredient_name: string;
    required_grams: string;
    stock_amount: string;
    deficit_grams: string;
    package_weight: string;
    purchase_price: string;
    status: DeficitStatus;
    status_label: string;
    packs_to_buy: number;
    leftover_grams: string;
    estimated_cost: string;
  }[];
  total_estimated_cost: string;
}

export const purchasesApi = {
  async getOrdersForShopping(): Promise<OrderOptionDto[]> {
    const orders = await api.get<{ id: string; customer_name: string }[]>('/orders?status=new');
    return orders.map((order) => ({ id: order.id, label: order.customer_name }));
  },

  async getShoppingListByOrder(orderId: string): Promise<ShoppingListDto> {
    const response = await api.post<ShoppingListResponse>(`/orders/${orderId}/shopping-list`, {});
    return {
      items: response.items.map((item) => ({
        id: item.ingredient_id ?? `name:${item.ingredient_name}`,
        ingredient_name: item.ingredient_name,
        unit: 'г',
        required_amount: Number(item.required_grams),
        stock_amount: Number(item.stock_amount),
        to_buy_amount: Number(item.deficit_grams),
        package_weight: Number(item.package_weight),
        purchase_price: Number(item.purchase_price),
        status: item.status,
        status_label: item.status_label,
        packs_to_buy: item.packs_to_buy,
        leftover_grams: Number(item.leftover_grams),
        estimated_cost: Number(item.estimated_cost),
      })),
      total_estimated_cost: Number(response.total_estimated_cost),
    };
  },
};
