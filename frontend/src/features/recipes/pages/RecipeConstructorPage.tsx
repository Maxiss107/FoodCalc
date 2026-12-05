import { useState, useMemo, useEffect, type SyntheticEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../../../services/api';
import { recipesApi } from '../../../services/recipesApi';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';

interface AvailableIngredient {
  id: string;
  name: string;
  pricePerUnit: number;
  unit: 'г' | 'мл' | 'шт';
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
  isSubRecipe?: boolean;
}

interface RecipeRow {
  rowId: string;
  ingredientId: string;
  amount: number;
}

const MOCK_INGREDIENTS: AvailableIngredient[] = [
  { id: '1', name: 'Куриное филе', pricePerUnit: 320, unit: 'г', calories: 165, proteins: 31, fats: 3.6, carbs: 0 },
  { id: '2', name: 'Рис', pricePerUnit: 120, unit: 'г', calories: 344, proteins: 6.7, fats: 0.7, carbs: 78.9 },
  { id: '3', name: 'Сливки 10%', pricePerUnit: 320, unit: 'мл', calories: 118, proteins: 3, fats: 10, carbs: 4.5 },
  { id: '4', name: 'Сыр российский', pricePerUnit: 450, unit: 'г', calories: 364, proteins: 23.2, fats: 29.5, carbs: 0 },
  { id: '5', name: 'Мука пшеничная', pricePerUnit: 65, unit: 'г', calories: 334, proteins: 10.3, fats: 1.1, carbs: 70.6 },
];

export function RecipeConstructorPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [isSemiFinished, setIsSemiFinished] = useState(false);
  const [safetyMarginPercent, setSafetyMarginPercent] = useState(0);
  const [customOutputWeight, setCustomOutputWeight] = useState<number | null>(null);
  const [ingredients, setIngredients] = useState<AvailableIngredient[]>(MOCK_INGREDIENTS);
  const [rows, setRows] = useState<RecipeRow[]>([
    { rowId: 'r1', ingredientId: '1', amount: 250 },
    { rowId: 'r2', ingredientId: '2', amount: 100 },
  ]);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedModalOpen, setIsSavedModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (import.meta.env.VITE_MOCK_AUTH === 'true') return;

    let cancelled = false;

    async function loadEditorData() {
      try {
        const [ingredientData, recipeData] = await Promise.all([
          recipesApi.getIngredients(),
          recipesApi.getRecipes(),
        ]);
        if (cancelled) return;

        const ingredientOptions: AvailableIngredient[] = ingredientData.map((item) => ({
          id: item.id,
          name: item.name,
          pricePerUnit: Number(item.price_per_gram) * 1000,
          unit: 'г',
          calories: Number(item.calories ?? 0),
          proteins: Number(item.proteins ?? 0),
          fats: Number(item.fats ?? 0),
          carbs: Number(item.carbs ?? 0),
          isSubRecipe: false,
        }));

        const semiFinishedOptions: AvailableIngredient[] = recipeData
          .filter((recipe) => recipe.is_semi_finished && recipe.id !== id)
          .map((recipe) => ({
            id: `recipe:${recipe.id}`,
            name: `${recipe.name} (полуфабрикат)`,
            pricePerUnit: Number(recipe.total_weight) > 0
              ? Number(recipe.planned_cost) * 1000 / Number(recipe.total_weight)
              : 0,
            unit: 'г',
            calories: Number(recipe.calories_per_100g ?? 0),
            proteins: Number(recipe.proteins_per_100g ?? 0),
            fats: Number(recipe.fats_per_100g ?? 0),
            carbs: Number(recipe.carbs_per_100g ?? 0),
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
          const first = ingredientOptions[0] ?? semiFinishedOptions[0];
          setRows([{ rowId: 'initial-row', ingredientId: first.id, amount: 100 }]);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof ApiError
            ? error.message
            : 'Не удалось загрузить ингредиенты и рецепты.');
        }
      }
    }

    void loadEditorData();
    return () => { cancelled = true; };
  }, [id]);

  const totals = useMemo(() => {
    let cost = 0;
    let calories = 0;
    let proteins = 0;
    let fats = 0;
    let carbs = 0;
    let rawWeight = 0;

    rows.forEach((row) => {
      const ing = ingredients.find((item) => item.id === row.ingredientId);
      if (!ing || row.amount <= 0) return;

      const factor = ing.unit === 'шт' ? row.amount : row.amount / 1000;
      const macroFactor = ing.unit === 'шт' ? row.amount : row.amount / 100;

      if (ing.unit === 'г' || ing.unit === 'мл') {
        rawWeight += row.amount;
      }

      cost += ing.pricePerUnit * factor;
      calories += ing.calories * macroFactor;
      proteins += ing.proteins * macroFactor;
      fats += ing.fats * macroFactor;
      carbs += ing.carbs * macroFactor;
    });

    return {
      cost: Math.round(cost),
      calories: Math.round(calories),
      proteins: Math.round(proteins * 10) / 10,
      fats: Math.round(fats * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      rawWeight: Math.round(rawWeight),
    };
  }, [rows, ingredients]);

  const outputWeight = customOutputWeight !== null ? customOutputWeight : totals.rawWeight;

  const handleAddRow = () => {
    const defaultIng = ingredients.at(0);
    if (!defaultIng) return;
    setRows((prev) => [
      ...prev,
      {
        rowId: String(Date.now()),
        ingredientId: defaultIng.id,
        amount: 100,
      },
    ]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const handleChangeIngredient = (rowId: string, ingredientId: string) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, ingredientId } : r))
    );
  };

  const handleChangeAmount = (rowId: string, amount: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, amount: Math.max(0, amount) } : r))
    );
  };

  const handleSave = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage('Введите название рецепта.');
      setIsSaving(false);
      return;
    }
    if (rows.length === 0 || rows.some((row) => row.amount <= 0)) {
      setErrorMessage('Добавьте компоненты и укажите положительную граммовку.');
      setIsSaving(false);
      return;
    }

    const payload = {
      name: title.trim(),
      instructions,
      is_semi_finished: isSemiFinished,
      output_weight: outputWeight > 0 ? outputWeight : null,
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

    try {
      if (import.meta.env.VITE_MOCK_AUTH !== 'true') {
        if (isEditMode && id) {
          await recipesApi.updateRecipe(id, payload);
        } else {
          await recipesApi.createRecipe(payload);
        }
      }
      setIsSavedModalOpen(true);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Не удалось сохранить рецепт. Проверьте подключение к серверу.');
      }
    } finally {
      setIsSaving(false);
    }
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

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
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
              required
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
                step="0.1"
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

          <div className="divide-y divide-gray-100">
            {rows.map((row) => {
              const ing = ingredients.find((i) => i.id === row.ingredientId) ?? ingredients[0];
              if (!ing) return null;
              const rowCost = Math.round(ing.pricePerUnit * row.amount / 1000);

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
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.pricePerUnit.toFixed(2)} ₽/кг)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      step="any"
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
                    {rowCost} ₽
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.rowId)}
                      disabled={rows.length === 1 || isSaving}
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
              disabled={isSaving}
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
                min={1}
                disabled={isSaving}
                placeholder="0"
                value={outputWeight === 0 ? '' : outputWeight}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCustomOutputWeight(val > 0 ? val : null);
                }}
                className="w-24 h-9 px-3 rounded-lg border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] text-right placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38] disabled:opacity-60"
              />
              <span className="text-sm text-gray-500">г</span>
              {customOutputWeight !== null && customOutputWeight !== totals.rawWeight && (
                <button
                  type="button"
                  onClick={() => setCustomOutputWeight(null)}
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
              {totals.cost} ₽
            </div>
          </div>

          <div className="mb-6">
            <div className="text-sm font-semibold text-[#1E293B] mb-3">
              Пищевая ценность (на весь выход)
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Калории</span>
                <span className="font-semibold text-[#1E293B]">{totals.calories} ккал</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Белки</span>
                <span className="font-semibold text-[#1E293B]">{totals.proteins} г</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-gray-100">
                <span className="text-gray-500">Жиры</span>
                <span className="font-semibold text-[#1E293B]">{totals.fats} г</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-gray-500">Углеводы</span>
                <span className="font-semibold text-[#1E293B]">{totals.carbs} г</span>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full h-12 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] disabled:opacity-60 text-white font-semibold text-sm shadow-md shadow-orange-500/20 transition-all cursor-pointer"
          >
            {isSaving ? 'Сохраняем...' : 'Сохранить рецепт'}
          </button>
        </div>
      </form>

      <ConfirmModal
        isOpen={isSavedModalOpen}
        onClose={() => setIsSavedModalOpen(false)}
        onConfirm={() => {
          setIsSavedModalOpen(false);
          navigate('/recipes');
        }}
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
