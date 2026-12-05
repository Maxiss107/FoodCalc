
import { api } from './api';

export interface IngredientDto {
  id: string;
  owner_id?: string;
  name: string;
  purchase_price: number;
  package_weight: number;
  stock_amount?: number;
  price_per_gram?: number;
  unit?: 'г' | 'мл' | 'шт';
  calories?: number;
  proteins?: number;
  fats?: number;
  carbs?: number;
  created_at?: string;
  updated_at?: string;
}

export interface IngredientCreatePayload {
  name: string;
  purchase_price: number;
  package_weight: number;
  stock_amount: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
}

export type IngredientUpdatePayload = Partial<IngredientCreatePayload>;

export interface RecipeIngredientPayload {
  ingredient_id: string;
  amount: number;
}

export interface SaveRecipePayload {
  title: string;
  output_weight: number;
  ingredients: RecipeIngredientPayload[];
}

export interface RecipeDto {
  id: string;
  title: string;
  category?: string;
  cooking_time?: number;
  output_weight: number;
  total_cost?: number;
  calories_per_100g?: number;
  proteins_per_100g?: number;
  fats_per_100g?: number;
  carbs_per_100g?: number;
  ingredients: Array<{
    ingredient_id: string;
    ingredient_name?: string;
    amount: number;
    unit?: 'г' | 'мл' | 'шт';
    calories_per_100g?: number;
    proteins_per_100g?: number;
    fats_per_100g?: number;
    carbs_per_100g?: number;
  }>;
}

export const recipesApi = {
  async getIngredients() {
    return api.get<IngredientDto[]>('/catalog/ingredients');
  },

  async createIngredient(payload: IngredientCreatePayload) {
    return api.post<IngredientDto>('/catalog/ingredients', payload);
  },

  async updateIngredient(
    id: string | number,
    payload: IngredientUpdatePayload,
  ) {
    return api.patch<IngredientDto>(`/catalog/ingredients/${id}`, payload);
  },

  async updateIngredientStock(id: string | number, stockAmount: number) {
    return api.patch<IngredientDto>(`/catalog/ingredients/${id}`, {
      stock_amount: stockAmount,
    });
  },

  async deleteIngredient(id: string | number) {
    return api.delete(`/catalog/ingredients/${id}`);
  },

  async getRecipes() {
    return api.get<RecipeDto[]>('/recipes');
  },

  async getRecipeById(id: string) {
    return api.get<RecipeDto>(`/recipes/${id}`);
  },

  async createRecipe(payload: SaveRecipePayload) {
    return api.post<RecipeDto>('/recipes', payload);
  },

  async updateRecipe(id: string, payload: SaveRecipePayload) {
    return api.patch<RecipeDto>(`/recipes/${id}`, payload);
  },

  async deleteRecipe(id: string) {
    return api.delete(`/recipes/${id}`);
  },
  async copyIngredient(id: string) {
    return api.post<IngredientDto>(`/catalog/ingredients/${id}/copy`, {});
  },

  async copyRecipe(id: string) {
    return api.post<RecipeDto>(`/recipes/${id}/copy`, {});
  },
};
