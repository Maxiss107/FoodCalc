import type { SaveRecipePayload } from '../../../services/recipesApi';
import { sumDecimals } from '../../../utils/recipeCalculations';

export const MAX_WEIGHT = 99_999_999.99;

export interface RecipeFormInput {
  title: string;
  instructions: string;
  isSemiFinished: boolean;
  safetyMarginPercent: number;
  outputWeight: number | null;
  rows: ReadonlyArray<{ ingredientId: string; amount: number }>;
  availableComponentIds: readonly string[];
}

export class RecipeValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeValidationError';
  }
}

const hasValidPrecision = (value: number) => /^\d+(?:\.\d{1,2})?$/.test(String(value));
const isValidWeight = (value: number) =>
  Number.isFinite(value) && value >= 0.01 && value <= MAX_WEIGHT && hasValidPrecision(value);

export function buildRecipePayload(input: RecipeFormInput): SaveRecipePayload {
  const { title, instructions, isSemiFinished, safetyMarginPercent, outputWeight, rows, availableComponentIds } = input;

  if (!title.trim() || title.trim().length > 255) {
    throw new RecipeValidationError('Введите название рецепта длиной от 1 до 255 символов.');
  }
  if (availableComponentIds.length === 0) {
    throw new RecipeValidationError('Сначала добавьте хотя бы один ингредиент в каталог.');
  }
  if (rows.length === 0) {
    throw new RecipeValidationError('Добавьте хотя бы один ингредиент в рецепт.');
  }
  if (rows.some((row) => !Number.isFinite(row.amount) || row.amount <= 0)) {
    throw new RecipeValidationError('Укажите количество больше 0 для каждого ингредиента.');
  }
  if (rows.some((row) => !isValidWeight(row.amount))) {
    throw new RecipeValidationError('Укажите для каждого компонента вес от 0,01 до 99 999 999,99 г, не более двух знаков после запятой.');
  }
  const availableIds = new Set(availableComponentIds);
  if (rows.some((row) => !availableIds.has(row.ingredientId))) {
    throw new RecipeValidationError('Один из компонентов недоступен. Выберите компонент из загруженного каталога.');
  }
  if (new Set(rows.map((row) => row.ingredientId)).size !== rows.length) {
    throw new RecipeValidationError('Каждый компонент можно добавить только один раз. Объедините его количество в одной строке.');
  }
  // null сохраняет автоматический выход; вычисляем сумму только для проверки.
  const resolvedOutputWeight = outputWeight ?? sumDecimals(rows.map((row) => row.amount));
  if (!Number.isFinite(resolvedOutputWeight) || resolvedOutputWeight <= 0) {
    throw new RecipeValidationError('Итоговый выход блюда должен быть больше 0 г.');
  }
  if (!isValidWeight(resolvedOutputWeight)) {
    throw new RecipeValidationError('Укажите выход блюда от 0,01 до 99 999 999,99 г, не более двух знаков после запятой.');
  }
  if (!Number.isFinite(safetyMarginPercent) || safetyMarginPercent < 0 || safetyMarginPercent > 100 || !hasValidPrecision(safetyMarginPercent)) {
    throw new RecipeValidationError('Запас на изменение цен должен быть от 0 до 100%, не более двух знаков после запятой.');
  }

  return {
    name: title.trim(),
    instructions,
    is_semi_finished: isSemiFinished,
    output_weight: outputWeight,
    safety_margin_percent: safetyMarginPercent,
    items: rows.map((row) => row.ingredientId.startsWith('recipe:')
      ? {
          sub_recipe_id: row.ingredientId.slice('recipe:'.length),
          amount_grams: row.amount,
        }
      : {
          ingredient_id: row.ingredientId,
          amount_grams: row.amount,
        }),
  };
}
