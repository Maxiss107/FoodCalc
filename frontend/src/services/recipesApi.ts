
import { api } from './api';

export interface IngredientDto {
  id: string;
  owner_id: string;
  name: string;
  purchase_price: number;
  package_weight: number;
  stock_amount: number;
  price_per_gram: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
  created_at: string;
  updated_at: string;
}

export interface IngredientCreatePayload {
  name: string;
  purchase_price: number;
  package_weight: number;
  stock_amount?: number;
  calories?: number;
  proteins?: number;
  fats?: number;
  carbs?: number;
}

export type IngredientUpdatePayload = Partial<IngredientCreatePayload>;

export interface RecipeIngredientPayload {
  ingredient_id?: string;
  sub_recipe_id?: string;
  amount_grams: number;
}

export interface SaveRecipePayload {
  name: string;
  instructions?: string;
  is_semi_finished?: boolean;
  output_weight?: number | null;
  safety_margin_percent?: number;
  items: RecipeIngredientPayload[];
}

export interface RecipeIngredientDto {
  id: string;
  ingredient_id: string | null;
  ingredient_name: string | null;
  sub_recipe_id: string | null;
  sub_recipe_name: string | null;
  amount_grams: number;
  cost: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
}

export interface RecipeDto {
  id: string;
  owner_id: string;
  is_system_template?: boolean;
  name: string;
  instructions: string;
  is_semi_finished: boolean;
  output_weight: number | null;
  calculated_weight: number;
  total_weight: number;
  base_cost: number;
  safety_margin_percent: number;
  planned_cost: number;
  total_calories: number;
  total_proteins: number;
  total_fats: number;
  total_carbs: number;
  calories_per_100g: number;
  proteins_per_100g: number;
  fats_per_100g: number;
  carbs_per_100g: number;
  items: RecipeIngredientDto[];
  created_at: string;
  updated_at: string;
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
    return api.post<IngredientDto>(`/catalog/ingredients/${id}/copy`);
  },

  async copyRecipe(id: string) {
    return api.post<RecipeDto>(`/recipes/${id}/copy`);
  },
};
