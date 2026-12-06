import { useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../services/api';
import { recipesApi, type IngredientDto, type RecipeDto } from '../../../services/recipesApi';
import { getDemoRecipes } from '../../catalog/testing/demoData';
import type { CreateOrderPayload, MacroNutrients } from '../../../services/orderApi';
import { calculateWeightedRecipe } from '../../../utils/recipeCalculations';

interface RecipeOption {
  id: string;
  title: string;
  totalWeight: number;
  plannedCost: number;
  caloriesPer100g: number;
  proteinsPer100g: number;
  fatsPer100g: number;
  carbsPer100g: number;
}

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateOrderPayload) => Promise<void>;
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;
const emptyMacros: MacroNutrients = { calories: 0, proteins: 0, fats: 0, carbs: 0 };

function mapApiRecipe(recipe: RecipeDto): RecipeOption {
  return {
    id: recipe.id,
    title: recipe.name,
    totalWeight: Number(recipe.total_weight || recipe.calculated_weight || 0),
    plannedCost: Number(recipe.planned_cost || 0),
    caloriesPer100g: Number(recipe.calories_per_100g || 0),
    proteinsPer100g: Number(recipe.proteins_per_100g || 0),
    fatsPer100g: Number(recipe.fats_per_100g || 0),
    carbsPer100g: Number(recipe.carbs_per_100g || 0),
  };
}

function getMockRecipeOptions(): RecipeOption[] {
  return getDemoRecipes().map((recipe) => ({
    id: recipe.id,
    title: recipe.name,
    totalWeight: recipe.outputWeight,
    plannedCost: recipe.cost,
    caloriesPer100g: recipe.calories,
    proteinsPer100g: recipe.proteins,
    fatsPer100g: recipe.fats,
    carbsPer100g: recipe.carbs,
  }));
}

export function NewOrderModal({ isOpen, onClose, onSubmit }: NewOrderModalProps) {
  const [recipes, setRecipes] = useState<RecipeOption[]>([]);
  const [calculationSources, setCalculationSources] = useState<{
    recipes: RecipeDto[];
    ingredients: IngredientDto[];
  } | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [clientName, setClientName] = useState('');
  const [weightInput, setWeightInput] = useState('100');
  const [customPrice, setCustomPrice] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [recipesError, setRecipesError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoadingRecipes, setIsLoadingRecipes] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    async function loadRecipes() {
      setIsLoadingRecipes(true);
      setRecipesError(null);

      try {
        let options: RecipeOption[];
        let sources: typeof calculationSources = null;

        if (import.meta.env.VITE_MOCK_AUTH === 'true') {
          options = getMockRecipeOptions();
        } else {
          const [apiRecipes, ingredients] = await Promise.all([
            recipesApi.getRecipes(),
            recipesApi.getIngredients(),
          ]);
          sources = { recipes: apiRecipes, ingredients };
          options = apiRecipes
            .filter((recipe) => !recipe.is_semi_finished)
            .map(mapApiRecipe);
        }

        if (cancelled) return;

        setCalculationSources(sources);
        setRecipes(options);
        setSelectedRecipeId((current) =>
          options.some((recipe) => recipe.id === current)
            ? current
            : options[0]?.id ?? ''
        );
      } catch (error) {
        if (cancelled) return;
        setCalculationSources(null);
        setRecipes([]);
        setSelectedRecipeId('');
        setRecipesError(
          error instanceof ApiError
            ? error.message
            : 'Не удалось загрузить рецепты. Проверьте подключение к серверу.'
        );
      } finally {
        if (!cancelled) setIsLoadingRecipes(false);
      }
    }

    void loadRecipes();

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const selectedRecipe = useMemo(
    () => recipes.find((recipe) => recipe.id === selectedRecipeId),
    [recipes, selectedRecipeId]
  );

  const numericWeight = Number(weightInput) || 0;
  const { plannedCost, macros: plannedMacros, error: previewError } = useMemo(() => {
    const empty = { plannedCost: 0, macros: emptyMacros, error: null as string | null };
    if (!selectedRecipe || !Number.isFinite(numericWeight) || numericWeight <= 0) {
      return empty;
    }

    if (import.meta.env.VITE_MOCK_AUTH === 'true') {
      const factor = selectedRecipe.totalWeight > 0
        ? numericWeight / selectedRecipe.totalWeight
        : 0;
      return {
        plannedCost: roundMoney(selectedRecipe.plannedCost * factor),
        macros: {
          calories: roundMoney(selectedRecipe.caloriesPer100g * numericWeight / 100),
          proteins: roundMoney(selectedRecipe.proteinsPer100g * numericWeight / 100),
          fats: roundMoney(selectedRecipe.fatsPer100g * numericWeight / 100),
          carbs: roundMoney(selectedRecipe.carbsPer100g * numericWeight / 100),
        },
        error: null,
      };
    }

    try {
      if (!calculationSources) {
        throw new Error('Не удалось получить состав рецепта для расчёта заказа.');
      }
      return {
        ...calculateWeightedRecipe(
          selectedRecipe.id,
          numericWeight,
          calculationSources.recipes,
          calculationSources.ingredients,
        ),
        error: null,
      };
    } catch (error) {
      return {
        ...empty,
        error: error instanceof Error
          ? error.message
          : 'Не удалось рассчитать себестоимость и КБЖУ заказа.',
      };
    }
  }, [selectedRecipe, numericWeight, calculationSources]);

  const defaultPrice = plannedCost;
  const totalPrice = customPrice === null ? defaultPrice : Number(customPrice) || 0;

  const handleRecipeChange = (recipeId: string) => {
    setSelectedRecipeId(recipeId);
    setSubmitError(null);
  };

  const handleWeightChange = (raw: string) => {
    setWeightError(null);
    setSubmitError(null);
    setWeightInput(raw === '' ? '' : String(Math.max(0, Number(raw) || 0)));
  };

  const handleFormSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || isLoadingRecipes) return;
    setSubmitError(null);

    if (!clientName.trim()) return;
    if (!selectedRecipe) {
      setSubmitError('Сначала создайте рецепт в каталоге.');
      return;
    }
    if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
      setWeightError('Укажите вес заказа больше 0 г.');
      return;
    }
    if (selectedRecipe.totalWeight <= 0) {
      setSubmitError('У выбранного рецепта не указан вес выхода. Откройте рецепт и задайте его.');
      return;
    }
    if (previewError) {
      setSubmitError(previewError);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        customer_name: clientName.trim(),
        total_price: roundMoney(totalPrice),
        items: [{
          recipe_id: selectedRecipe.id,
          weight_grams: numericWeight,
        }],
        display: {
          recipe_title: selectedRecipe.title,
          weight_grams: numericWeight,
          planned_cost: plannedCost,
          planned_macros: plannedMacros,
        },
      });

      setClientName('');
      setWeightInput('100');
      setCustomPrice(null);
      setWeightError(null);
      setSubmitError(null);
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : 'Не удалось создать заказ. Проверьте данные и подключение к серверу.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Новый заказ" maxWidth="lg">
      <form onSubmit={handleFormSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Имя клиента
          </label>
          <input
            type="text"
            required
            disabled={isSubmitting}
            value={clientName}
            onChange={(event) => setClientName(event.target.value)}
            placeholder="Например: Клиент #4"
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] focus:bg-white focus:outline-none focus:border-[#F28C38]"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Рецепт из каталога
          </label>
          <select
            required
            disabled={isSubmitting || isLoadingRecipes || recipes.length === 0}
            value={selectedRecipeId}
            onChange={(event) => handleRecipeChange(event.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-white text-sm text-[#1E293B] focus:outline-none focus:border-[#F28C38] disabled:opacity-60"
          >
            {recipes.length === 0 && (
              <option value="">
                {isLoadingRecipes ? 'Загружаем рецепты...' : 'Нет доступных рецептов'}
              </option>
            )}
            {recipes.map((recipe) => (
              <option key={recipe.id} value={recipe.id}>
                {recipe.title}
              </option>
            ))}
          </select>
          {recipesError && <p className="text-xs text-rose-600 mt-1">{recipesError}</p>}
          {!isLoadingRecipes && !recipesError && recipes.length === 0 && (
            <p className="text-xs text-gray-500 mt-1">
              Сначала сохраните готовый рецепт в каталоге. Полуфабрикаты выбираются внутри конструктора рецепта.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Вес заказа (г)
            </label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              placeholder="Например, 1000"
              disabled={isSubmitting || isLoadingRecipes || !selectedRecipe}
              value={weightInput}
              onChange={(event) => handleWeightChange(event.target.value)}
              className={`w-full h-11 px-3.5 rounded-xl border bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none ${
                weightError
                  ? 'border-rose-400 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#F28C38]'
              }`}
            />
            {weightError && <p className="text-xs text-rose-600 mt-1">{weightError}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Цена для клиента (₽)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              required
              placeholder="0"
              disabled={isSubmitting || isLoadingRecipes || !selectedRecipe || !!previewError}
              value={customPrice !== null ? customPrice : defaultPrice.toFixed(2)}
              onChange={(event) => setCustomPrice(event.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              По умолчанию цена равна рассчитанной себестоимости — при необходимости измените её.
            </p>
          </div>
        </div>

        {previewError && !isLoadingRecipes && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
            {previewError}
          </div>
        )}

        {selectedRecipe && !isLoadingRecipes && !previewError && (
          <div className="rounded-xl bg-[#FFF6EE] border border-[#F58220]/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-gray-600">
                  Снимок заказа ({numericWeight} г)
                </div>
                <div className="text-[11px] text-gray-400">
                  Стоимость и КБЖУ фиксируются при создании заказа
                </div>
              </div>
              <div className="text-lg font-bold text-[#EC7E27]">{plannedCost.toFixed(2)} ₽</div>
            </div>

            <div className="pt-2 border-t border-[#F58220]/15 grid grid-cols-4 gap-2 text-center text-xs">
              <div className="bg-white/80 rounded-lg py-1.5 px-1">
                <div className="text-[10px] text-gray-400">Калории</div>
                <div className="font-bold text-[#1E293B]">{plannedMacros.calories} ккал</div>
              </div>
              <div className="bg-white/80 rounded-lg py-1.5 px-1">
                <div className="text-[10px] text-gray-400">Белки</div>
                <div className="font-bold text-[#1E293B]">{plannedMacros.proteins} г</div>
              </div>
              <div className="bg-white/80 rounded-lg py-1.5 px-1">
                <div className="text-[10px] text-gray-400">Жиры</div>
                <div className="font-bold text-[#1E293B]">{plannedMacros.fats} г</div>
              </div>
              <div className="bg-white/80 rounded-lg py-1.5 px-1">
                <div className="text-[10px] text-gray-400">Углеводы</div>
                <div className="font-bold text-[#1E293B]">{plannedMacros.carbs} г</div>
              </div>
            </div>
          </div>
        )}

        {submitError && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
            {submitError}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="h-11 px-5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isLoadingRecipes || !selectedRecipe || !Number.isFinite(numericWeight) || numericWeight <= 0 || !!previewError}
            className="h-11 px-6 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] disabled:opacity-50 text-white font-semibold text-sm shadow-sm cursor-pointer"
          >
            {isSubmitting ? 'Создаём...' : 'Создать заказ'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
