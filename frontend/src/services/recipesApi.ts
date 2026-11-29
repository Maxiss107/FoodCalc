import { api } from './api';

export interface IngredientDto {
  id: string;
  name: string;
  purchase_price: number;
  package_weight: number;
  unit?: 'г' | 'мл' | 'шт';
  calories?: number;
  proteins?: number;
  fats?: number;
  carbs?: number;
}

export interface RecipeIngredientInput {
  ingredient_id: string;
  amount: number;
}

export interface RecipePayload {
  title: string;
  output_weight: number;
  ingredients: RecipeIngredientInput[];
}

export interface RecipeResponse extends RecipePayload {
  id: string;
  planned_cost?: number;
}

export const recipesApi = {
  async getIngredients() {
    return api.get<IngredientDto[]>('/catalog/ingredients');
  },

  async getRecipeById(id: string) {
    return api.get<RecipeResponse>(`/recipes/${id}`);
  },

  async createRecipe(payload: RecipePayload) {
    return api.post<RecipeResponse>('/recipes', payload);
  },

  async updateRecipe(id: string, payload: RecipePayload) {
    return api.put<RecipeResponse>(`/recipes/${id}`, payload);
  },
};
