import { useState, useMemo, useEffect, useRef, type SyntheticEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../../services/api';
import { recipesApi } from '../../../services/recipesApi';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';
import { buildRecipePayload, MAX_WEIGHT, RecipeValidationError } from '../utils/recipePayload';
import {
  applySafetyMargin,
  calculateIngredientCost,
  calculatePortion,
  calculateSubRecipePortion,
  sumDecimals,
} from '../../../utils/recipeCalculations';

interface AvailableIngredient {
  id: string;
  name: string;
  pricePerUnit: number;
  price: number | string;
  priceWeight: number | string;
  nutritionWeight: number | string;
  unit: 'г' | 'мл' | 'шт';
  calories: number | string;
  proteins: number | string;
  fats: number | string;
  carbs: number | string;
  isSubRecipe?: boolean;
}

interface RecipeRow {
  rowId: string;
  ingredientId: string;
  amount: number;
}

const MOCK_INGREDIENTS: AvailableIngredient[] = [
  { id: '1', name: 'Куриное филе', pricePerUnit: 320, price: 320, priceWeight: 1000, nutritionWeight: 100, unit: 'г', calories: 165, proteins: 31, fats: 3.6, carbs: 0 },
  { id: '2', name: 'Рис', pricePerUnit: 120, price: 120, priceWeight: 1000, nutritionWeight: 100, unit: 'г', calories: 344, proteins: 6.7, fats: 0.7, carbs: 78.9 },
  { id: '3', name: 'Сливки 10%', pricePerUnit: 320, price: 320, priceWeight: 1000, nutritionWeight: 100, unit: 'мл', calories: 118, proteins: 3, fats: 10, carbs: 4.5 },
  { id: '4', name: 'Сыр российский', pricePerUnit: 450, price: 450, priceWeight: 1000, nutritionWeight: 100, unit: 'г', calories: 364, proteins: 23.2, fats: 29.5, carbs: 0 },
  { id: '5', name: 'Мука пшеничная', pricePerUnit: 65, price: 65, priceWeight: 1000, nutritionWeight: 100, unit: 'г', calories: 334, proteins: 10.3, fats: 1.1, carbs: 70.6 },
];

export function RecipeConstructorPage() {
  const { id } = useParams<{ id: string }>();
  // При смене рецепта создаём отдельную форму со своими состоянием и запросами.
  return <RecipeConstructorForm key={id ?? 'new'} id={id} />;
}

function RecipeConstructorForm({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const isEditMode = Boolean(id);
  const isMockMode = import.meta.env.VITE_MOCK_AUTH === 'true';

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isSemiFinished, setIsSemiFinished] = useState(false);
  const [safetyMarginPercent, setSafetyMarginPercent] = useState(0);
  const [customOutputWeight, setCustomOutputWeight] = useState<number | null>(null);
  const [ingredients, setIngredients] = useState<AvailableIngredient[]>(() =>
    isMockMode ? MOCK_INGREDIENTS : []
  );
  const [rows, setRows] = useState<RecipeRow[]>(() =>
    isMockMode
      ? [
          { rowId: 'r1', ingredientId: '1', amount: 250 },
          { rowId: 'r2', ingredientId: '2', amount: 100 },
        ]
      : []
  );
  const [isLoadingData, setIsLoadingData] = useState(!isMockMode);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const savedRecipeIdRef = useRef<string | null>(null);
  const saveInFlightRef = useRef(false);

  useEffect(() => {
    if (isMockMode) return;

    let cancelled = false;

    async function loadEditorData() {
      setIsLoadingData(true);
      setHasLoadError(false);
      try {
        const [ingredientData, recipeData] = await Promise.all([
          recipesApi.getIngredients(),
          recipesApi.getRecipes(),
        ]);
        if (cancelled) return;

        const ingredientOptions: AvailableIngredient[] = ingredientData.map((item) => ({
          id: item.id,
          name: item.name,
          // price_per_gram в API округлён до копеек и не подходит для расчёта.
          pricePerUnit: calculatePortion(item.purchase_price, 1000, item.package_weight),
          price: item.purchase_price,
          priceWeight: item.package_weight,
          nutritionWeight: 100,
          unit: 'г',
          calories: item.calories ?? 0,
          proteins: item.proteins ?? 0,
          fats: item.fats ?? 0,
          carbs: item.carbs ?? 0,
          isSubRecipe: false,
        }));

        const semiFinishedOptions: AvailableIngredient[] = recipeData
          .filter((recipe) => recipe.is_semi_finished && recipe.id !== id)
          .map((recipe) => ({
            id: `recipe:${recipe.id}`,
            name: `${recipe.name} (полуфабрикат)`,
            // Запас полуфабриката не входит в себестоимость родительского рецепта.
            pricePerUnit: calculatePortion(recipe.base_cost, 1000, recipe.total_weight),
            price: recipe.base_cost,
            priceWeight: recipe.total_weight,
            nutritionWeight: recipe.total_weight,
            unit: 'г',
            calories: recipe.total_calories,
            proteins: recipe.total_proteins,
            fats: recipe.total_fats,
            carbs: recipe.total_carbs,
            isSubRecipe: true,
          }));

        setIngredients([...ingredientOptions, ...semiFinishedOptions]);

        if (id) {
          const recipe = await recipesApi.getRecipeById(id);
          if (cancelled) return;
          setTitle(recipe.name);
          setInstructions(recipe.instructions ?? '');
          setIsSemiFinished(recipe.is_semi_finished);
          setSafetyMarginPercent(Number(recipe.safety_margin_percent ?? 0));
          setCustomOutputWeight(recipe.output_weight == null ? null : Number(recipe.output_weight));
          setRows(recipe.items.map((item, index) => ({
            rowId: `edit-${item.id ?? index}`,
            ingredientId: item.ingredient_id ?? `recipe:${item.sub_recipe_id}`,
            amount: Number(item.amount_grams),
          })));
        } else if (ingredientOptions.length + semiFinishedOptions.length > 0) {
          setCustomOutputWeight(null);
          const first = ingredientOptions[0] ?? semiFinishedOptions[0];
          setRows([{ rowId: 'initial-row', ingredientId: first.id, amount: 100 }]);
        } else {
          setCustomOutputWeight(null);
          // Не оставляем тестовые ID (например, "1") в реальном режиме:
          // backend ожидает UUID существующих ингредиентов.
          setRows([]);
        }
      } catch (error) {
        if (!cancelled) {
          setHasLoadError(true);
          setErrorMessage(error instanceof ApiError
            ? error.message
            : 'Не удалось загрузить ингредиенты и рецепты.');
        }
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    }

    void loadEditorData();
    return () => { cancelled = true; };
  }, [id, isMockMode]);

  const totals = useMemo(() => {
    const validRows = rows.filter((row) =>
      Number.isFinite(row.amount) && row.amount > 0 && row.amount <= MAX_WEIGHT
    );
    const rawWeight = sumDecimals(validRows.map((row) => row.amount));
    try {
      // Как в backend: округляем каждую строку, суммируем, затем применяем запас.
      const portions = validRows.flatMap((row) => {
        const ing = ingredients.find((item) => item.id === row.ingredientId);
        if (!ing) return [];
        const nutritionPortion = ing.isSubRecipe ? calculateSubRecipePortion : calculatePortion;
        return [{
          rowId: row.rowId,
          cost: ing.isSubRecipe
            ? calculateSubRecipePortion(ing.price, row.amount, ing.priceWeight)
            : calculateIngredientCost(ing.price, row.amount, ing.priceWeight),
          calories: nutritionPortion(ing.calories, row.amount, ing.nutritionWeight),
          proteins: nutritionPortion(ing.proteins, row.amount, ing.nutritionWeight),
          fats: nutritionPortion(ing.fats, row.amount, ing.nutritionWeight),
          carbs: nutritionPortion(ing.carbs, row.amount, ing.nutritionWeight),
        }];
      });
      const margin = Number.isFinite(safetyMarginPercent)
        && safetyMarginPercent >= 0 && safetyMarginPercent <= 100
        ? safetyMarginPercent : 0;
      return {
        cost: applySafetyMargin(sumDecimals(portions.map((portion) => portion.cost)), margin),
        calories: sumDecimals(portions.map((portion) => portion.calories)),
        proteins: sumDecimals(portions.map((portion) => portion.proteins)),
        fats: sumDecimals(portions.map((portion) => portion.fats)),
        carbs: sumDecimals(portions.map((portion) => portion.carbs)),
        rawWeight,
        rowCosts: new Map(portions.map((portion) => [portion.rowId, portion.cost])),
        calculationError: null,
      };
    } catch (error) {
      return {
        cost: 0, calories: 0, proteins: 0, fats: 0, carbs: 0, rawWeight,
        rowCosts: new Map<string, number>(),
        calculationError: error instanceof Error ? error.message : 'Не удалось рассчитать рецепт.',
      };
    }
  }, [rows, ingredients, safetyMarginPercent]);

  const outputWeight = customOutputWeight !== null ? customOutputWeight : totals.rawWeight;
  const canAddRow = ingredients.some((item) =>
    !rows.some((row) => row.ingredientId === item.id)
  );

  const handleAddRow = () => {
    setRows((prev) => {
      const unusedIngredient = ingredients.find((item) =>
        !prev.some((row) => row.ingredientId === item.id)
      );
      if (!unusedIngredient) return prev;
      return [
        ...prev,
        {
          rowId: `new-${unusedIngredient.id}-${Date.now()}`,
          ingredientId: unusedIngredient.id,
          amount: 100,
        },
      ];
    });
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const handleChangeIngredient = (rowId: string, ingredientId: string) => {
    if (rows.some((row) => row.rowId !== rowId && row.ingredientId === ingredientId)) {
      setErrorMessage('Этот компонент уже добавлен. Измените его количество в существующей строке.');
      return;
    }
    setRows((prev) => {
      if (prev.some((row) => row.rowId !== rowId && row.ingredientId === ingredientId)) return prev;
      return prev.map((row) => row.rowId === rowId ? { ...row, ingredientId } : row);
    });
  };

  const handleChangeAmount = (rowId: string, amount: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, amount } : r))
    );
  };

  const handleSave = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saveInFlightRef.current || isSaving || isSavedModalOpen) return;
    setErrorMessage(null);

    if (isMockMode) {
      setErrorMessage('Сохранение недоступно в демонстрационном режиме.');
      return;
    }
    if (isLoadingData) {
      setErrorMessage('Дождитесь загрузки ингредиентов и рецептов.');
      return;
    }
    if (hasLoadError) {
      setErrorMessage('Данные редактора загрузились не полностью. Обновите страницу перед сохранением.');
      return;
    }
    if (totals.calculationError) {
      setErrorMessage(totals.calculationError);
      return;
    }
    try {
      const payload = buildRecipePayload({
        title,
        instructions,
        isSemiFinished,
        safetyMarginPercent,
        outputWeight: customOutputWeight,
        rows,
        availableComponentIds: ingredients.map((item) => item.id),
      });
      saveInFlightRef.current = true;
      setIsSaving(true);
      const existingId = id ?? savedRecipeIdRef.current;
      const savedRecipe = existingId
        ? await recipesApi.updateRecipe(existingId, payload)
        : await recipesApi.createRecipe(payload);
      // Повторная отправка после успешного создания не создаёт вторую запись.
      savedRecipeIdRef.current = savedRecipe.id;
      setIsSavedModalOpen(true);
    } catch (error) {
      if (error instanceof ApiError || error instanceof RecipeValidationError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Не удалось сохранить рецепт. Проверьте подключение к серверу.');
      }
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSavedClose = () => {
    setIsSavedModalOpen(false);
    navigate('/catalog?tab=recipes', { replace: true });
  };
  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#1E293B]">
          {isEditMode ? 'Редактирование рецепта' : 'Конструктор рецепта'}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Соберите состав блюда и сразу увидите себестоимость и КБЖУ
        </p>
      </div>

      {isMockMode && (
        <p className="mb-4 text-sm text-amber-700">
          Сохранение недоступно в демонстрационном режиме.
        </p>
      )}
      {hasLoadError && (
        <p role="alert" className="mb-4 text-sm text-red-600">
          Данные редактора загрузились не полностью. Обновите страницу, чтобы повторить загрузку.
        </p>
      )}

      <form onSubmit={handleSave} noValidate className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-gray-200 p-6 shadow-2xs">
          <h2 className="text-lg font-bold text-[#1E293B] mb-4">
            Состав рецепта
          </h2>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Название блюда
            </label>
            <input
              type="text"
              maxLength={255}
              disabled={isSaving}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Паста с курицей в сливочном соусе"
              className="w-full h-11 px-4 rounded-xl border border-gray-200 bg-[#F8FAFC] text-[#1E293B] focus:bg-white focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/20 transition disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={isSemiFinished}
                disabled={isSaving}
                onChange={(event) => setIsSemiFinished(event.target.checked)}
              />
              Это полуфабрикат
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              Запас на изменение цен, %
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={safetyMarginPercent}
                disabled={isSaving}
                onChange={(event) => setSafetyMarginPercent(Number(event.target.value))}
                className="w-20 h-9 px-2 rounded-lg border border-gray-200"
              />
            </label>
          </div>

          <label className="block mb-5 text-sm font-medium text-gray-700">
            Инструкция приготовления
            <textarea
              rows={3}
              value={instructions}
              disabled={isSaving}
              onChange={(event) => setInstructions(event.target.value)}
              className="mt-1 w-full p-3 rounded-xl border border-gray-200"
              placeholder="Опишите этапы приготовления"
            />
          </label>

          <div className="hidden sm:grid sm:grid-cols-12 gap-3 pb-2.5 border-b border-gray-100 text-xs font-semibold text-gray-400 uppercase tracking-wider">
            <div className="col-span-6">Ингредиент</div>
            <div className="col-span-3">Количество</div>
            <div className="col-span-2 text-right">Цена</div>
            <div className="col-span-1" />
          </div>

          {isLoadingData && (
            <p className="py-4 text-sm text-gray-500">Загружаем ингредиенты и рецепты...</p>
          )}
          {!isLoadingData && ingredients.length === 0 && (
            <p className="py-4 text-sm text-amber-700">
              В каталоге пока нет ингредиентов. Сначала добавьте их на странице каталога.
            </p>
          )}

          {!isLoadingData && ingredients.length > 0 && rows.length === 0 && (
            <div className="py-8 text-center text-sm text-gray-400 border-b border-gray-100">
              В рецепте пока нет ингредиентов. Нажмите «+ Добавить ингредиент» ниже.
            </div>
          )}

          <div className="divide-y divide-gray-100">
            {rows.map((row) => {
              const ing = ingredients.find((i) => i.id === row.ingredientId) ?? ingredients[0];
              if (!ing) return null;
              const rowCost = totals.rowCosts.get(row.rowId) ?? 0;

              return (
                <div key={row.rowId} className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  <div className="sm:col-span-6">
                    <select
                      disabled={isSaving}
                      value={row.ingredientId}
                      onChange={(e) => handleChangeIngredient(row.rowId, e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-gray-200 bg-white text-sm text-[#1E293B] focus:outline-none focus:border-[#F28C38] disabled:opacity-60"
                    >
                      {ingredients.map((item) => (
                        <option
                          key={item.id}
                          value={item.id}
                          disabled={rows.some((other) => other.rowId !== row.rowId && other.ingredientId === item.id)}
                        >
                          {item.name} ({item.pricePerUnit.toFixed(2)} ₽/{item.unit === 'шт' ? 'шт' : 'кг'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3 flex items-center gap-2">
                    <input
                      type="number"
                      min={0.01}
                      max={MAX_WEIGHT}
                      step="0.01"
                      disabled={isSaving}
                      placeholder="0"
                      value={row.amount === 0 ? '' : row.amount}
                      onChange={(e) => {
                        const raw = e.target.value;
                        handleChangeAmount(row.rowId, raw === '' ? 0 : Number(raw));
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] text-right placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] disabled:opacity-60"
                    />
                    <span className="text-sm text-gray-500 w-6 shrink-0">{ing.unit}</span>
                  </div>

                  <div className="sm:col-span-2 text-right text-sm font-semibold text-[#1E293B]">
                    {totals.calculationError ? '—' : rowCost.toFixed(2)} ₽
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.rowId)}
                      disabled={isSaving}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-30 transition cursor-pointer"
                      aria-label="Удалить ингредиент"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <button
              type="button"
              disabled={isSaving || isLoadingData || hasLoadError || !canAddRow}
              onClick={handleAddRow}
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#EC7E27] hover:text-[#d96507] disabled:opacity-50 cursor-pointer"
            >
              <span className="text-lg leading-none">+</span>
              <span>Добавить ингредиент</span>
            </button>

            <div className="flex items-center gap-2.5">
              <span className="text-sm text-gray-500">Выход блюда:</span>
              <input
                type="number"
                min={0.01}
                max={MAX_WEIGHT}
                step="0.01"
                disabled={isSaving}
                placeholder="0"
                value={customOutputWeight === null && outputWeight === 0 ? '' : outputWeight}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCustomOutputWeight(raw === '' ? null : Number(raw));
                }}
                className="w-24 h-9 px-3 rounded-lg border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] text-right placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] disabled:opacity-60"
              />
              <span className="text-sm text-gray-500">г</span>
              {customOutputWeight !== null && (
                <button
                  type="button"
                  onClick={() => setCustomOutputWeight(null)}
                  disabled={isSaving}
                  title="Вернуть сумму веса ингредиентов"
                  className="text-xs text-[#EC7E27] hover:underline cursor-pointer"
                >
                  авто ({totals.rawWeight} г)
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-200 p-6 shadow-2xs sticky top-24">
          <h2 className="text-lg font-bold text-[#1E293B]">
            Расчёт рецепта
          </h2>
          <p className="text-xs text-gray-400 mt-0.5 mb-5">
            Обновляется автоматически
          </p>

          <div className="rounded-2xl bg-[#FFF6EE] border border-[#F58220]/20 p-4 mb-6">
            <div className="text-xs font-medium text-gray-500">
              Себестоимость блюда
            </div>
            <div className="text-3xl font-bold text-[#EC7E27] mt-1">
              {totals.calculationError ? '—' : totals.cost.toFixed(2)} ₽
            </div>
          </div>
          {totals.calculationError && (
            <p role="alert" className="mb-4 text-sm text-red-600">{totals.calculationError}</p>
          )}

          <div className="mb-6">
            <div className="text-sm font-semibold text-[#1E293B] mb-3">
              Пищевая ценность (на весь выход)
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Калории</span>
                <span className="font-semibold text-[#1E293B]">{totals.calculationError ? '—' : totals.calories} ккал</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Белки</span>
                <span className="font-semibold text-[#1E293B]">{totals.calculationError ? '—' : totals.proteins} г</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Жиры</span>
                <span className="font-semibold text-[#1E293B]">{totals.calculationError ? '—' : totals.fats} г</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-gray-500">Углеводы</span>
                <span className="font-semibold text-[#1E293B]">{totals.calculationError ? '—' : totals.carbs} г</span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving || isLoadingData || hasLoadError || isMockMode || ingredients.length === 0}
            className="w-full h-12 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-orange-500/20 transition-all cursor-pointer"
          >
            {isLoadingData ? 'Загружаем данные...' : isSaving ? 'Сохраняем...' : 'Сохранить рецепт'}
          </button>
        </div>
      </form>

      <ConfirmModal
        isOpen={isSavedModalOpen}
        onClose={handleSavedClose}
        onConfirm={handleSavedClose}
        variant="success"
        title="Готово!"
        description="Рецепт успешно сохранён в ваш каталог."
        confirmText="Перейти к рецептам"
      />

      <ConfirmModal
        isOpen={Boolean(errorMessage)}
        onClose={() => setErrorMessage(null)}
        onConfirm={() => setErrorMessage(null)}
        variant="error"
        title="Ошибка сохранения"
        description={errorMessage || ''}
        confirmText="Понятно"
      />
    </div>
  );
}
