import { api } from './api';

export interface IngredientDto {
  id: string;
  name: string;
  purchase_price: number;
  package_weight: number;
  stock_amount?: number;
  unit?: 'г' | 'мл' | 'шт';
  calories?: number;
  proteins?: number;
  fats?: number;
  carbs?: number;
}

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
    return api.put<RecipeDto>(`/recipes/${id}`, payload);
  },

  async deleteRecipe(id: string) {
    return api.delete(`/recipes/${id}`);
  },
};
