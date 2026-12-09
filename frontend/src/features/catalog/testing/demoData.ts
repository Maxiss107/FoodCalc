import type { Ingredient } from '../../ingredients/types/ingredient';

export interface DemoRecipeIngredient {
  ingredientId: string | number;
  isSubRecipe?: boolean;
  name: string;
  amount: number;
  unit: 'г' | 'мл' | 'шт';
  caloriesPer100g: number;
  proteinsPer100g: number;
  fatsPer100g: number;
  carbsPer100g: number;
}

export interface DemoRecipe {
  id: string;
  isSystemTemplate?: boolean;
  name: string;
  category: string;
  minutes: number;
  outputWeight: number;
  cost: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
  tone: string;
  ingredients: DemoRecipeIngredient[];
}

export const demoIngredients: Ingredient[] = [
  { id: 1, name: 'Куриная грудка', category: 'Мясо и рыба', unit: 'г', pricePerUnit: 320, stockAmount: 1200, caloriesPer100g: 165, proteinsPer100g: 31, fatsPer100g: 3.6, carbsPer100g: 0 },
  { id: 2, name: 'Помидор', category: 'Овощи', unit: 'г', pricePerUnit: 180, stockAmount: 600, caloriesPer100g: 18, proteinsPer100g: 0.9, fatsPer100g: 0.2, carbsPer100g: 3.9 },
  { id: 3, name: 'Рис белый', category: 'Крупы', unit: 'г', pricePerUnit: 120, stockAmount: 2000, caloriesPer100g: 130, proteinsPer100g: 2.7, fatsPer100g: 0.3, carbsPer100g: 28 },
  { id: 4, name: 'Яблоко', category: 'Фрукты', unit: 'г', pricePerUnit: 140, stockAmount: 850, caloriesPer100g: 52, proteinsPer100g: 0.3, fatsPer100g: 0.2, carbsPer100g: 14 },
  { id: 5, name: 'Творог 5%', category: 'Молочные', unit: 'г', pricePerUnit: 380, stockAmount: 400, caloriesPer100g: 121, proteinsPer100g: 17, fatsPer100g: 5, carbsPer100g: 1.8 },
  { id: 6, name: 'Брокколи', category: 'Овощи', unit: 'г', pricePerUnit: 290, stockAmount: 500, caloriesPer100g: 34, proteinsPer100g: 2.8, fatsPer100g: 0.4, carbsPer100g: 7 },
  { id: 7, name: 'Лосось', category: 'Мясо и рыба', unit: 'г', pricePerUnit: 1250, stockAmount: 350, caloriesPer100g: 208, proteinsPer100g: 20, fatsPer100g: 13, carbsPer100g: 0 },
  { id: 8, name: 'Овсяные хлопья', category: 'Крупы', unit: 'г', pricePerUnit: 95, stockAmount: 1500, caloriesPer100g: 342, proteinsPer100g: 12.3, fatsPer100g: 6.1, carbsPer100g: 62 },
  { id: 9, name: 'Мука пшеничная', category: 'Крупы', unit: 'г', pricePerUnit: 65, stockAmount: 1000, caloriesPer100g: 334, proteinsPer100g: 10.3, fatsPer100g: 1.1, carbsPer100g: 70.6 },
  { id: 10, name: 'Масло сливочное 82.5%', category: 'Молочные', unit: 'г', pricePerUnit: 780, stockAmount: 200, caloriesPer100g: 748, proteinsPer100g: 0.5, fatsPer100g: 82.5, carbsPer100g: 0.8 },
  { id: 11, name: 'Молоко 3.2%', category: 'Молочные', unit: 'мл', pricePerUnit: 95, stockAmount: 0, caloriesPer100g: 60, proteinsPer100g: 2.9, fatsPer100g: 3.2, carbsPer100g: 4.7 },
  { id: 12, name: 'Сливки 10%', category: 'Молочные', unit: 'мл', pricePerUnit: 320, stockAmount: 0, caloriesPer100g: 118, proteinsPer100g: 3, fatsPer100g: 10, carbsPer100g: 4.5 },
  { id: 13, name: 'Сыр российский', category: 'Молочные', unit: 'г', pricePerUnit: 450, stockAmount: 300, caloriesPer100g: 364, proteinsPer100g: 23.2, fatsPer100g: 29.5, carbsPer100g: 0 },
];

export const demoRecipes: DemoRecipe[] = [
  {
    id: 'rec-1',
    name: 'Торт «Наполеон»',
    category: 'Десерты',
    minutes: 90,
    outputWeight: 1000,
    cost: 254,
    calories: 342,
    proteins: 5.3,
    fats: 22.2,
    carbs: 30.1,
    tone: 'peach',
    ingredients: [
      { ingredientId: 9, name: 'Мука пшеничная', amount: 400, unit: 'г', caloriesPer100g: 334, proteinsPer100g: 10.3, fatsPer100g: 1.1, carbsPer100g: 70.6 },
      { ingredientId: 10, name: 'Масло сливочное 82.5%', amount: 250, unit: 'г', caloriesPer100g: 748, proteinsPer100g: 0.5, fatsPer100g: 82.5, carbsPer100g: 0.8 },
      { ingredientId: 11, name: 'Молоко 3.2%', amount: 350, unit: 'мл', caloriesPer100g: 60, proteinsPer100g: 2.9, fatsPer100g: 3.2, carbsPer100g: 4.7 },
    ],
  },
  {
    id: 'rec-2',
    name: 'Паста с курицей в сливочном соусе',
    category: 'Обеды',
    minutes: 25,
    outputWeight: 450,
    cost: 157,
    calories: 194,
    proteins: 19.9,
    fats: 11.5,
    carbs: 1.5,
    tone: 'blue',
    ingredients: [
      { ingredientId: 1, name: 'Куриная грудка', amount: 200, unit: 'г', caloriesPer100g: 165, proteinsPer100g: 31, fatsPer100g: 3.6, carbsPer100g: 0 },
      { ingredientId: 12, name: 'Сливки 10%', amount: 150, unit: 'мл', caloriesPer100g: 118, proteinsPer100g: 3, fatsPer100g: 10, carbsPer100g: 4.5 },
      { ingredientId: 13, name: 'Сыр российский', amount: 100, unit: 'г', caloriesPer100g: 364, proteinsPer100g: 23.2, fatsPer100g: 29.5, carbsPer100g: 0 },
    ],
  },
  {
    id: 'rec-3',
    name: 'Овсяноблин с творогом',
    category: 'Завтраки',
    minutes: 15,
    outputWeight: 260,
    cost: 63,
    calories: 151,
    proteins: 10.8,
    fats: 3.8,
    carbs: 19.5,
    tone: 'green',
    ingredients: [
      { ingredientId: 8, name: 'Овсяные хлопья', amount: 60, unit: 'г', caloriesPer100g: 342, proteinsPer100g: 12.3, fatsPer100g: 6.1, carbsPer100g: 62 },
      { ingredientId: 5, name: 'Творог 5%', amount: 120, unit: 'г', caloriesPer100g: 121, proteinsPer100g: 17, fatsPer100g: 5, carbsPer100g: 1.8 },
      { ingredientId: 4, name: 'Яблоко', amount: 80, unit: 'г', caloriesPer100g: 52, proteinsPer100g: 0.3, fatsPer100g: 0.2, carbsPer100g: 14 },
    ],
  },
];
const SESSION_RECIPES_KEY = 'culinary_demo_recipes_session';

export function getDemoRecipes(): DemoRecipe[] {
  try {
    const raw = sessionStorage.getItem(SESSION_RECIPES_KEY);
    if (raw) return JSON.parse(raw) as DemoRecipe[];
  } catch {
    ;
  }
  return demoRecipes;
}

export function upsertDemoRecipe(recipe: DemoRecipe): void {
  const current = getDemoRecipes();
  const exists = current.some((r) => r.id === recipe.id);
  const updated = exists
    ? current.map((r) => (r.id === recipe.id ? recipe : r))
    : [recipe, ...current];
  try {
    sessionStorage.setItem(SESSION_RECIPES_KEY, JSON.stringify(updated));
  } catch {
    ;
  }
}

export function removeDemoRecipe(recipeId: string): void {
  const updated = getDemoRecipes().filter((r) => r.id !== recipeId);
  try {
    sessionStorage.setItem(SESSION_RECIPES_KEY, JSON.stringify(updated));
  } catch {
    ;
  }
}


