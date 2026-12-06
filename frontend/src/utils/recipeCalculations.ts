import type { IngredientDto, RecipeDto } from '../services/recipesApi';

type DecimalValue = number | string;
type Fraction = { numerator: bigint; denominator: bigint };

const ZERO: Fraction = { numerator: 0n, denominator: 1n };
const ONE: Fraction = { numerator: 1n, denominator: 1n };
const HUNDRED: Fraction = { numerator: 100n, denominator: 1n };
const NUTRIENTS = ['calories', 'proteins', 'fats', 'carbs'] as const;

type Nutrient = typeof NUTRIENTS[number];

function fraction(numerator: bigint, denominator = 1n): Fraction {
  if (denominator === 0n) throw new Error('В расчёте указан нулевой вес.');
  if (numerator === 0n) return ZERO;
  if (denominator < 0n) {
    numerator = -numerator;
    denominator = -denominator;
  }
  let a = numerator < 0n ? -numerator : numerator;
  let b = denominator;
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return { numerator: numerator / a, denominator: denominator / a };
}

function decimal(value: DecimalValue): Fraction {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Для расчёта нужны корректные цены и граммовки.');
  }
  const match = /^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(String(value).trim());
  if (!match) throw new Error('Для расчёта нужны корректные цены и граммовки.');
  const digits = match[3] ?? '';
  const exponent = Number(match[4] ?? 0);
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 400 || digits.length > 400) {
    throw new Error('Число в расчёте превышает допустимую точность.');
  }
  const scale = digits.length - exponent;
  const sign = match[1] === '-' ? -1n : 1n;
  const numerator = sign * BigInt(match[2] + digits);
  return scale >= 0
    ? fraction(numerator, 10n ** BigInt(scale))
    : fraction(numerator * 10n ** BigInt(-scale));
}

function add(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

function multiply(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.numerator, left.denominator * right.denominator);
}

function divide(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.denominator, left.denominator * right.numerator);
}

/** Промежуточное округление Python Decimal: 28 значащих цифр, ROUND_HALF_EVEN. */
function decimalContext(value: Fraction): Fraction {
  if (value.numerator === 0n) return ZERO;
  const absolute = value.numerator < 0n ? -value.numerator : value.numerator;
  let exponent = absolute.toString().length - value.denominator.toString().length;
  if (exponent >= 0
    ? absolute < value.denominator * 10n ** BigInt(exponent)
    : absolute * 10n ** BigInt(-exponent) < value.denominator) {
    exponent -= 1;
  }
  const scale = 27 - exponent;
  const power = 10n ** BigInt(Math.abs(scale));
  const numerator = scale >= 0 ? absolute * power : absolute;
  const denominator = scale >= 0 ? value.denominator : value.denominator * power;
  let significant = numerator / denominator;
  const doubledRemainder = (numerator % denominator) * 2n;
  if (doubledRemainder > denominator
    || (doubledRemainder === denominator && significant % 2n !== 0n)) {
    significant += 1n;
  }
  const signed = value.numerator < 0n ? -significant : significant;
  return scale >= 0 ? fraction(signed, power) : fraction(signed * power);
}

/** Окончательное округление до двух знаков ROUND_HALF_UP. */
function rounded(value: Fraction): number {
  const absolute = value.numerator < 0n ? -value.numerator : value.numerator;
  const scaled = absolute * 100n;
  let cents = scaled / value.denominator;
  if ((scaled % value.denominator) * 2n >= value.denominator) cents += 1n;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Результат расчёта превышает допустимую сумму.');
  }
  return Number(value.numerator < 0n ? -cents : cents) / 100;
}

/** Точная пропорция для цен за единицу и КБЖУ сырья, без промежуточного округления. */
export function calculatePortion(
  value: DecimalValue,
  amount: DecimalValue,
  totalWeight: DecimalValue,
): number {
  const weight = decimal(totalWeight);
  // Полуфабрикат без выхода даёт нулевой вклад, как RecipeIngredient в backend.
  if (weight.numerator <= 0n) return 0;
  return rounded(divide(multiply(decimal(value), decimal(amount)), weight));
}

/** Обычный рецепт: Decimal(price / package_weight), затем Decimal(rate * amount). */
export function calculateIngredientCost(
  price: DecimalValue, amount: DecimalValue, packageWeight: DecimalValue,
): number {
  const weight = decimal(packageWeight);
  if (weight.numerator <= 0n) return 0;
  const rate = decimalContext(divide(decimal(price), weight));
  return rounded(decimalContext(multiply(rate, decimal(amount))));
}

/** Строка полуфабриката: Decimal(amount / output_weight), затем Decimal(value * factor). */
export function calculateSubRecipePortion(
  value: DecimalValue, amount: DecimalValue, outputWeight: DecimalValue,
): number {
  const weight = decimal(outputWeight);
  if (weight.numerator <= 0n) return 0;
  const factor = decimalContext(divide(decimal(amount), weight));
  return rounded(decimalContext(multiply(decimal(value), factor)));
}

export function sumDecimals(values: DecimalValue[]): number {
  return rounded(values.reduce((total, value) => add(total, decimal(value)), ZERO));
}

export function applySafetyMargin(baseCost: DecimalValue, percent: DecimalValue): number {
  return rounded(multiply(decimal(baseCost), add(ONE, divide(decimal(percent), HUNDRED))));
}

export interface WeightedRecipeCalculation {
  plannedCost: number;
  macros: Record<Nutrient, number>;
}

/**
 * Предпросмотр весового заказа по правилам Recipe._weighted_snapshot_fields.
 * Используем исходные цены упаковок и весь состав полуфабрикатов: planned_cost,
 * price_per_gram и КБЖУ на 100 г из DTO уже округлены и теряют точность при масштабировании.
 */
export function calculateWeightedRecipe(
  recipeId: string,
  weightGrams: number,
  recipes: RecipeDto[],
  ingredients: IngredientDto[],
): WeightedRecipeCalculation {
  const recipesById = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const ingredientsById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  const recipe = recipesById.get(recipeId);
  if (!recipe) throw new Error('Рецепт недоступен. Обновите список рецептов.');
  const requestedWeight = decimal(weightGrams);
  const recipeWeight = decimal(recipe.total_weight);
  if (requestedWeight.numerator <= 0n) throw new Error('Укажите вес заказа больше 0 г.');
  if (recipeWeight.numerator <= 0n) throw new Error('У выбранного рецепта не указан вес выхода.');

  const amounts = new Map<string, Fraction>();
  function collect(current: RecipeDto, factor: Fraction, ancestors: Set<string>) {
    if (ancestors.has(current.id)) throw new Error('В составе рецепта обнаружен цикл.');
    const path = new Set(ancestors).add(current.id);
    for (const item of current.items) {
      const amount = multiply(decimal(item.amount_grams), factor);
      if (amount.numerator < 0n) throw new Error('В рецепте указана некорректная граммовка.');
      if (item.ingredient_id) {
        if (!ingredientsById.has(item.ingredient_id)) {
          throw new Error('Не удалось загрузить ингредиент рецепта. Обновите каталог.');
        }
        amounts.set(item.ingredient_id, add(amounts.get(item.ingredient_id) ?? ZERO, amount));
      } else {
        const child = item.sub_recipe_id ? recipesById.get(item.sub_recipe_id) : undefined;
        if (!child) throw new Error('Не удалось загрузить полуфабрикат. Обновите каталог.');
        const childWeight = decimal(child.total_weight);
        collect(child, childWeight.numerator > 0n ? divide(amount, childWeight) : ZERO, path);
      }
    }
  }
  collect(recipe, divide(requestedWeight, recipeWeight), new Set());

  let baseCost = ZERO;
  const nutrition: Record<Nutrient, Fraction> = {
    calories: ZERO, proteins: ZERO, fats: ZERO, carbs: ZERO,
  };
  for (const [ingredientId, amount] of amounts) {
    const ingredient = ingredientsById.get(ingredientId)!;
    const packageWeight = decimal(ingredient.package_weight);
    const price = decimal(ingredient.purchase_price);
    if (packageWeight.numerator <= 0n || price.numerator < 0n) {
      throw new Error('Проверьте цену и вес упаковки ингредиентов рецепта.');
    }
    baseCost = add(baseCost, divide(multiply(price, amount), packageWeight));
    for (const nutrient of NUTRIENTS) {
      nutrition[nutrient] = add(
        nutrition[nutrient],
        divide(multiply(decimal(ingredient[nutrient] ?? 0), amount), HUNDRED),
      );
    }
  }

  // Запас полуфабриката не переносится в заказ: применяется запас конечного блюда.
  const multiplier = add(ONE, divide(decimal(recipe.safety_margin_percent), HUNDRED));
  return {
    plannedCost: rounded(multiply(baseCost, multiplier)),
    macros: {
      calories: rounded(nutrition.calories),
      proteins: rounded(nutrition.proteins),
      fats: rounded(nutrition.fats),
      carbs: rounded(nutrition.carbs),
    },
  };
}
