import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, PackageOpen, Trash2, Clock } from 'lucide-react';

import CatalogTabs, { type CatalogTab } from '../components/CatalogTabs';
import IngredientList from '../../ingredients/components/IngredientList';
import type { Ingredient } from '../../ingredients/types/ingredient';
import {
  demoIngredients,
  getDemoRecipes,
  removeDemoRecipe,
  type DemoRecipe,
} from '../testing/demoData';
import { recipesApi } from '../../../services/recipesApi';
import { ApiError } from '../../../services/api';
import { calculatePortion } from '../../../utils/recipeCalculations';
import { Modal } from '../../../components/ui/Modal';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';

import './catalog.css';
import AddIngredientModal from '../../ingredients/components/AddIngredientModal';
import type { IngredientFormValues } from '../../ingredients/components/IngredientForm';

interface CatalogPageProps {
  ingredients?: Ingredient[];
  onAddIngredient?: () => void;
  onEditIngredient?: (item: Ingredient) => void;
  onDeleteIngredient?: (item: Ingredient) => void;
}

const ingredientCategories = [
  'Овощи',
  'Фрукты',
  'Молочные',
  'Мясо и рыба',
  'Крупы',
];

const recipeCategories = [
  'Завтраки',
  'Обеды',
  'Ужины',
  'Десерты',
  'Перекусы',
];

const moneyFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function CatalogPage({
  ingredients: initialIngredients,
  onAddIngredient,
  onEditIngredient,
  onDeleteIngredient,
}: CatalogPageProps) {
  const navigate = useNavigate();
  const isMockMode = import.meta.env.VITE_MOCK_AUTH === 'true';
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: CatalogTab = searchParams.get('tab') === 'recipes' ? 'recipes' : 'ingredients';
  const [items, setItems] = useState<Ingredient[]>(() =>
    initialIngredients ?? (isMockMode ? demoIngredients : [])
  );
  const [recipes, setRecipes] = useState<DemoRecipe[]>(() => isMockMode ? getDemoRecipes() : []);
  const [isLoadingIngredients, setIsLoadingIngredients] = useState(!isMockMode);
  const [isLoadingRecipes, setIsLoadingRecipes] = useState(!isMockMode);
  const [ingredientsError, setIngredientsError] = useState<string | null>(null);
  const [recipesError, setRecipesError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const cancelCatalogLoadRef = useRef<(() => void) | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [filterTab, setFilterTab] = useState(activeTab);

  const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null);
  const [ingredientToDelete, setIngredientToDelete] = useState<Ingredient | null>(null);
  const [isDeletingIngredient, setIsDeletingIngredient] = useState(false);
  const [ingredientDeleteError, setIngredientDeleteError] = useState<string | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<DemoRecipe | null>(null);
  const [recipeToDelete, setRecipeToDelete] = useState<DemoRecipe | null>(null);
  const [isDeletingRecipe, setIsDeletingRecipe] = useState(false);
  const [recipeDeleteError, setRecipeDeleteError] = useState<string | null>(null);
  const recipeDeleteInFlightRef = useRef(false);
  const [isCopyingRecipe, setIsCopyingRecipe] = useState(false);
  const [recipeCopyError, setRecipeCopyError] = useState<string | null>(null);
  const recipeCopyInFlightRef = useRef(false);

  const [isIngredientModalOpen, setIsIngredientModalOpen] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(null);

  // Query-only navigation keeps this page mounted. Reset filters before rendering
  // the other tab, including Sidebar links and browser Back/Forward navigation.
  if (filterTab !== activeTab) {
    setFilterTab(activeTab);
    setSearch('');
    setCategory('');
  }

  const editingInitialValues: IngredientFormValues | undefined = editingIngredient
    ? {
        name: editingIngredient.name,
        category: editingIngredient.category,
        purchasePrice: editingIngredient.purchasePrice ?? editingIngredient.pricePerUnit,
        packageWeight: editingIngredient.packageWeight ?? 1000,
        stockAmount: editingIngredient.stockAmount,
        unit: editingIngredient.unit ?? 'г',
        caloriesPer100g: editingIngredient.caloriesPer100g,
        proteinsPer100g: editingIngredient.proteinsPer100g,
        fatsPer100g: editingIngredient.fatsPer100g,
        carbsPer100g: editingIngredient.carbsPer100g,
    }
    : undefined;

  useEffect(() => {
    if (isMockMode) return;
    let cancelled = false;
    const cancelLoad = () => { cancelled = true; };
    cancelCatalogLoadRef.current = cancelLoad;

    recipesApi
      .getIngredients()
      .then((data) => {
        if (cancelled) return;
        const updatedItems: Ingredient[] = data.map((item) => ({
          id: item.id,
          apiId: item.id,
          name: item.name,
          category: 'Общее',
          unit: 'г',
          pricePerUnit:
            Number(item.package_weight) > 0
              ? calculatePortion(item.purchase_price, 1000, item.package_weight)
              : Number(item.purchase_price),
          purchasePrice: Number(item.purchase_price),
          packageWeight: Number(item.package_weight),
          stockAmount: Number(item.stock_amount ?? 0),
          caloriesPer100g: Number(item.calories ?? 0),
          proteinsPer100g: Number(item.proteins ?? 0),
          fatsPer100g: Number(item.fats ?? 0),
          carbsPer100g: Number(item.carbs ?? 0),
        }));
        setItems(updatedItems);
        setSelectedIngredient((current) => current
          ? updatedItems.find((item) => item.id === current.id) ?? null
          : null
        );
      })
      .catch((error: unknown) => {
        if (!cancelled) setIngredientsError(
          error instanceof Error ? error.message : 'Не удалось загрузить ингредиенты.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingIngredients(false);
      });

    recipesApi
      .getRecipes()
      .then((data) => {
        if (cancelled) return;
        const tones = ['peach', 'blue', 'green'];
        const updatedRecipes: DemoRecipe[] = data.map((rec, idx) => ({
          id: String(rec.id),
          isSystemTemplate: Boolean(rec.is_system_template),
          name: rec.name,
          category: 'Общее',
          minutes: 30,
          outputWeight: Number(rec.total_weight ?? rec.calculated_weight ?? 0),
          cost: Number(rec.planned_cost ?? 0),
          calories: Math.round(rec.calories_per_100g ?? 0),
          proteins: Number(rec.proteins_per_100g ?? 0),
          fats: Number(rec.fats_per_100g ?? 0),
          carbs: Number(rec.carbs_per_100g ?? 0),
          tone: tones[idx % tones.length],
          ingredients: (rec.items ?? []).map((item) => {
            const amount = Number(item.amount_grams);
            const per100g = (value: number) => amount > 0 ? (Number(value) * 100) / amount : 0;
            return {
              ingredientId: item.ingredient_id ?? `recipe:${item.sub_recipe_id ?? item.id}`,
              isSubRecipe: Boolean(item.sub_recipe_id),
              name: item.ingredient_name ?? item.sub_recipe_name ?? 'Компонент без названия',
              amount,
              unit: 'г' as const,
              caloriesPer100g: per100g(item.calories),
              proteinsPer100g: per100g(item.proteins),
              fatsPer100g: per100g(item.fats),
              carbsPer100g: per100g(item.carbs),
            };
          }),
        }));
        setRecipes(updatedRecipes);
        setSelectedRecipe((current) => current
          ? updatedRecipes.find((recipe) => recipe.id === current.id) ?? null
          : null
        );
      })
      .catch((error: unknown) => {
        if (!cancelled) setRecipesError(
          error instanceof Error ? error.message : 'Не удалось загрузить рецепты.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRecipes(false);
      });

    return cancelLoad;
  }, [isMockMode, reloadKey]);

  const normalizedSearch = search.trim().toLocaleLowerCase('ru-RU');

  const filteredIngredients = useMemo(
    () =>
      items.filter((ingredient) => {
        const matchesName = ingredient.name
          .toLocaleLowerCase('ru-RU')
          .includes(normalizedSearch);
        const matchesCategory = import.meta.env.VITE_MOCK_AUTH === 'true'
          ? !category || ingredient.category === category
          : true;
        return matchesName && matchesCategory;
      }),
    [items, normalizedSearch, category]
  );

  const filteredRecipes = useMemo(
    () =>
      recipes.filter((recipe) => {
        const matchesName = recipe.name
          .toLocaleLowerCase('ru-RU')
          .includes(normalizedSearch);
        const matchesCategory = import.meta.env.VITE_MOCK_AUTH === 'true'
          ? !category || recipe.category === category
          : true;
        return matchesName && matchesCategory;
      }),
    [recipes, normalizedSearch, category]
  );

  const categories = isMockMode
    ? activeTab === 'ingredients' ? ingredientCategories : recipeCategories
    : [];

  const handleTabChange = (tab: CatalogTab) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', tab);
      return next;
    });
    setSearch('');
    setCategory('');
  };

  const handleRetryLoad = () => {
    // Устаревший ответ не должен вернуть прежнее состояние каталога.
    cancelCatalogLoadRef.current?.();
    setIngredientsError(null);
    setRecipesError(null);
    setIsLoadingIngredients(true);
    setIsLoadingRecipes(true);
    setReloadKey((current) => current + 1);
  };

  const isLoading = activeTab === 'ingredients' ? isLoadingIngredients : isLoadingRecipes;
  const loadError = activeTab === 'ingredients' ? ingredientsError : recipesError;

  const handleAddClick = () => {
    setEditingIngredient(null);
    setIsIngredientModalOpen(true);
};

  const handleEditClick = (item: Ingredient) => {
    setEditingIngredient(item);
    setIsIngredientModalOpen(true);

    setSelectedIngredient(null);
};

  const handleStockChange = async (ingredient: Ingredient, delta: number) => {
  const newStockAmount = Math.max(0, ingredient.stockAmount + delta);

  if (import.meta.env.VITE_MOCK_AUTH !== 'true' && ingredient.apiId) {
    try {
      await recipesApi.updateIngredientStock(ingredient.apiId, newStockAmount);
    } catch (err) {
      console.error('Ошибка изменения остатка:', err);
      return;
    }
  }

  const updatedIngredient = {
    ...ingredient,
    stockAmount: newStockAmount,
  };

  setItems((prev) =>
    prev.map((item) =>
      item.id === ingredient.id ? updatedIngredient : item
    )
  );

  setSelectedIngredient((prev) =>
    prev?.id === ingredient.id ? updatedIngredient : prev
  );
};

  const handleRequestDeleteIngredient = (item: Ingredient) => {
    setIngredientDeleteError(null);
    setIngredientToDelete(item);
  };

  const handleConfirmDeleteIngredient = async () => {
    if (!ingredientToDelete || isDeletingIngredient) return;
    const target = ingredientToDelete;

    if (!isMockMode && !target.apiId) {
      setIngredientDeleteError('Не удалось определить ID ингредиента. Обновите каталог и попробуйте снова.');
      return;
    }

    setIsDeletingIngredient(true);
    setIngredientDeleteError(null);
    try {
      if (!isMockMode && target.apiId) {
        await recipesApi.deleteIngredient(target.apiId);
      }
    } catch (err) {
      setIngredientDeleteError(
        err instanceof ApiError
          ? err.status === 404
            ? `${err.message} Обновите каталог и попробуйте снова.`
            : err.message
          : 'Не удалось связаться с сервером. Попробуйте ещё раз.'
      );
      return;
    } finally {
      setIsDeletingIngredient(false);
    }

    setItems((prev) => prev.filter((item) => item.id !== target.id));
    setSelectedIngredient((current) => current?.id === target.id ? null : current);
    setIngredientToDelete(null);

    // The backend also removes this ingredient from recipe compositions.
    if (!isMockMode) handleRetryLoad();
    onDeleteIngredient?.(target);
  };

  const handleCopyRecipe = async (recipe: DemoRecipe) => {
    if (recipeCopyInFlightRef.current) return;
    recipeCopyInFlightRef.current = true;
    setIsCopyingRecipe(true);
    setRecipeCopyError(null);
    try {
      const copied = await recipesApi.copyRecipe(recipe.id);
      setSelectedRecipe(null);
      navigate(`/recipes/${copied.id}/edit`);
    } catch (err) {
      setRecipeCopyError(
        err instanceof ApiError
          ? err.message
          : 'Не удалось скопировать рецепт. Попробуйте ещё раз.'
      );
    } finally {
      recipeCopyInFlightRef.current = false;
      setIsCopyingRecipe(false);
    }
  };

  const handleRequestDeleteRecipe = (recipe: DemoRecipe) => {
    if (recipeDeleteInFlightRef.current || isDeletingRecipe) return;
    setRecipeDeleteError(null);
    setSelectedRecipe(null);
    setRecipeToDelete(recipe);
  };

  const handleCloseDeleteRecipe = () => {
    if (recipeDeleteInFlightRef.current || isDeletingRecipe) return;
    setRecipeToDelete(null);
    setRecipeDeleteError(null);
  };

  const handleConfirmDeleteRecipe = async () => {
    if (!recipeToDelete || recipeDeleteInFlightRef.current || isDeletingRecipe) return;
    const target = recipeToDelete;

    recipeDeleteInFlightRef.current = true;
    setIsDeletingRecipe(true);
    setRecipeDeleteError(null);

    try {
      if (isMockMode) {
        removeDemoRecipe(target.id);
      } else {
        await recipesApi.deleteRecipe(target.id);
      }

      setRecipes((current) => current.filter((recipe) => recipe.id !== target.id));
      setSelectedRecipe((current) => current?.id === target.id ? null : current);
      setRecipeToDelete(null);
      if (!isMockMode) handleRetryLoad();
    } catch (error) {
      setRecipeDeleteError(
        error instanceof ApiError
          ? error.status === 404
            ? `${error.message} Обновите каталог и попробуйте снова.`
            : error.message
          : 'Не удалось связаться с сервером. Попробуйте ещё раз.'
      );
    } finally {
      recipeDeleteInFlightRef.current = false;
      setIsDeletingRecipe(false);
    }
  };

  const handleSaveIngredient = async (values: IngredientFormValues) => {
  const payload = {
    name: values.name,
    purchase_price: values.purchasePrice,
    package_weight: values.packageWeight,
    stock_amount: values.stockAmount,
    calories: values.caloriesPer100g,
    proteins: values.proteinsPer100g,
    fats: values.fatsPer100g,
    carbs: values.carbsPer100g,
  };

  const pricePerUnit = calculatePortion(
    values.purchasePrice, 1000, values.packageWeight
  );

  if (editingIngredient) {
    let apiId = editingIngredient.apiId;

    if (import.meta.env.VITE_MOCK_AUTH !== 'true') {
      if (!apiId) {
        throw new Error('Не найден API ID редактируемого ингредиента');
      }

      try {
        const saved = await recipesApi.updateIngredient(apiId, payload);
        apiId = saved.id;
      } catch (err) {
        console.error('Ошибка редактирования ингредиента:', err);
        throw err;
      }
    }

    const updatedIngredient: Ingredient = {
      ...editingIngredient,
      ...values,
      apiId,
      pricePerUnit,
    };

    setItems((prev) =>
      prev.map((item) =>
        item.id === editingIngredient.id ? updatedIngredient : item
      )
    );

    setSelectedIngredient((prev) =>
      prev?.id === editingIngredient.id ? updatedIngredient : prev
    );

    onEditIngredient?.(updatedIngredient);
  } else {
    let apiId: string | undefined;

    if (import.meta.env.VITE_MOCK_AUTH !== 'true') {
      try {
        const saved = await recipesApi.createIngredient(payload);
        apiId = saved.id;
      } catch (err) {
        console.error('Ошибка создания ингредиента:', err);
        throw err;
      }
    }

    const newIngredient: Ingredient = {
      id: apiId ?? Date.now(),
      apiId,
      ...values,
      pricePerUnit,
    };

    setItems((prev) => [...prev, newIngredient]);
    onAddIngredient?.();
  }
  // Рецепты и полуфабрикаты пересчитываются сервером по актуальной цене ингредиента.
  if (!isMockMode) handleRetryLoad();
};
  return (
    <main className="max-w-6xl mx-auto flex flex-col h-[calc(100vh-110px)]">
      {/* Фиксированная шапка каталога (не уезжает при прокрутке списка) */}
      <div className="shrink-0">
        <div className="mb-5">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1E293B]">
            {activeTab === 'ingredients'
              ? 'Каталог ингредиентов'
              : 'Каталог рецептов'}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {activeTab === 'ingredients'
              ? 'Управляйте базой продуктов, ценами закупки и складскими остатками'
              : 'Готовые технологические карты с расчётом себестоимости и КБЖУ'}
          </p>
        </div>

        {/* Строка поиска и главная кнопка */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-4">
          <label className="relative flex-1 flex items-center">
            <Search size={17} className="absolute left-3.5 text-gray-400 pointer-events-none" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={
                activeTab === 'ingredients'
                  ? 'Найти ингредиент...'
                  : 'Найти рецепт...'
              }
              aria-label={
                activeTab === 'ingredients'
                  ? 'Поиск ингредиентов'
                  : 'Поиск рецептов'
              }
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-gray-200 bg-white text-sm text-[#1E293B] placeholder:text-gray-400 focus:outline-none focus:border-[#F28C38] focus:ring-2 focus:ring-[#F28C38]/15 transition"
            />
          </label>

          {activeTab === 'ingredients' ? (
            <button
              type="button"
              onClick={handleAddClick}
              className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm shadow-orange-500/20 transition cursor-pointer shrink-0"
            >
              <Plus size={17} />
              <span>Добавить ингредиент</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/recipes/new')}
              className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm shadow-orange-500/20 transition cursor-pointer shrink-0"
            >
              <Plus size={17} />
              <span>Создать рецепт</span>
            </button>
          )}
        </div>

                {/* Нейтральные плашки категорий */}
                {(import.meta.env.VITE_MOCK_AUTH === 'true' || activeTab === 'recipes') && (
          <div className="flex flex-wrap items-center gap-2 mb-5">
            {categories.map((item) => {
              const isActive = category === item;
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() =>
                    setCategory((currentCategory) =>
                      currentCategory === item ? '' : item
                    )
                  }
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer ${
                    isActive
                      ? 'bg-[#1E293B] text-white border-[#1E293B] shadow-2xs'
                      : 'bg-gray-100/90 text-gray-600 border-gray-200/80 hover:bg-gray-200/70 hover:text-[#1E293B]'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        )}


        {/* Переключатель вкладок */}
        <div className="mb-4">
          <CatalogTabs activeTab={activeTab} onChange={handleTabChange} />
        </div>

        {/* Заголовок секции */}
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-[#1E293B]">
            {activeTab === 'ingredients' ? 'Все ингредиенты' : 'Мои рецепты'}
          </h2>
          <span className="text-xs font-medium text-gray-400">
            {activeTab === 'ingredients'
              ? `${filteredIngredients.length} позиций`
              : `${filteredRecipes.length} рецептов`}
          </span>
        </div>
      </div>

      {/* Локальная прокручиваемая область для карточек (ползунок только здесь) */}
      <div className="flex-1 overflow-y-auto pr-1.5 pb-4">
        {isLoading ? (
          <p role="status" className="py-8 text-center text-sm text-gray-500">
            {activeTab === 'ingredients' ? 'Загружаем ингредиенты...' : 'Загружаем рецепты...'}
          </p>
        ) : loadError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            <p className="font-semibold">
              {activeTab === 'ingredients' ? 'Не удалось загрузить ингредиенты' : 'Не удалось загрузить рецепты'}
            </p>
            <p className="mt-1 whitespace-pre-line">{loadError}</p>
            <button type="button" onClick={handleRetryLoad} className="mt-3 underline cursor-pointer">
              Повторить загрузку
            </button>
          </div>
        ) : activeTab === 'ingredients' ? (
          <IngredientList
            ingredients={filteredIngredients}
            onSelect={(item) => setSelectedIngredient(item)}
            onEdit={handleEditClick}
            onDelete={handleRequestDeleteIngredient}
            onStockChange={handleStockChange}
          />
        ) : filteredRecipes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 flex flex-col items-center justify-center text-center text-gray-500 gap-2">
            <PackageOpen size={28} className="text-gray-400" />
            <strong className="text-sm font-semibold text-[#1E293B]">
              {recipes.length === 0 ? 'В каталоге пока нет рецептов' : 'Рецепты не найдены'}
            </strong>
            <span className="text-xs text-gray-400">
              {recipes.length === 0
                ? 'Нажмите «Создать рецепт», чтобы добавить первый.'
                : 'Попробуйте изменить поисковый запрос или выбранную категорию.'}
            </span>
          </div>
        ) : (
          <div className="recipe-grid">
            {filteredRecipes.map((recipe) => (
              <article
                className="recipe-card cursor-pointer relative group"
                key={recipe.id}
                onClick={() => setSelectedRecipe(recipe)}
              >
                {!recipe.isSystemTemplate && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRequestDeleteRecipe(recipe);
                    }}
                    title="Удалить рецепт"
                    aria-label="Удалить рецепт"
                    className="absolute top-3 right-3 z-10 w-8 h-8 rounded-lg bg-white/90 border border-gray-200/80 flex items-center justify-center text-gray-400 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                )}

                <div className={`recipe-art ${recipe.tone}`}>
                  <div className="plate">
                    <span />
                    <i />
                    <b />
                  </div>
                </div>

                <div className="recipe-info">
                  <h3>{recipe.name}</h3>

                  <div className="recipe-meta">
                    <span>{recipe.minutes} мин</span>
                    <strong>{recipe.calories} ккал / 100 г</strong>
                  </div>

                  <button
                    type="button"
                    disabled={isCopyingRecipe}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (recipe.isSystemTemplate) {
                        handleCopyRecipe(recipe);
                      } else {
                        navigate(`/recipes/${recipe.id}/edit`);
                      }
                    }}
                  >
                    {recipe.isSystemTemplate ? 'Скопировать' : 'Редактировать'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {/* Модалка детального просмотра карточки ингредиента при клике */}
      <Modal
        isOpen={Boolean(selectedIngredient)}
        onClose={() => setSelectedIngredient(null)}
        title={selectedIngredient?.name ?? 'Карточка ингредиента'}
        maxWidth="md"
      >
        {selectedIngredient && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span className="px-2.5 py-1 rounded-full bg-gray-100 font-medium text-gray-700">
                Категория: {selectedIngredient.category}
              </span>
              <span>ID #{selectedIngredient.id}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#FFF6EE] border border-[#F58220]/20 p-3.5">
                <div className="text-xs text-gray-500">Цена закупки</div>
                <div className="text-xl font-bold text-[#EC7E27] mt-0.5">
                  {selectedIngredient.pricePerUnit} ₽ /{' '}
                  {selectedIngredient.unit === 'шт'
                    ? 'шт'
                    : selectedIngredient.unit === 'мл'
                    ? 'л'
                    : 'кг'}
                </div>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] border border-gray-200 p-3.5">
                <div className="text-xs text-gray-500">Остаток на складе</div>
                <div className="text-xl font-bold text-[#1E293B] mt-0.5">
                  {selectedIngredient.stockAmount} {selectedIngredient.unit || 'г'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Пищевая ценность на 100 {selectedIngredient.unit === 'шт' ? 'шт' : 'г'}
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-xl bg-gray-50 border border-gray-100 p-2.5">
                  <div className="text-[11px] text-gray-400">Калории</div>
                  <div className="font-bold text-[#1E293B] mt-0.5">
                    {selectedIngredient.caloriesPer100g} ккал
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-100 p-2.5">
                  <div className="text-[11px] text-gray-400">Белки</div>
                  <div className="font-bold text-[#1E293B] mt-0.5">
                    {selectedIngredient.proteinsPer100g} г
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-100 p-2.5">
                  <div className="text-[11px] text-gray-400">Жиры</div>
                  <div className="font-bold text-[#1E293B] mt-0.5">
                    {selectedIngredient.fatsPer100g} г
                  </div>
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-100 p-2.5">
                  <div className="text-[11px] text-gray-400">Углеводы</div>
                  <div className="font-bold text-[#1E293B] mt-0.5">
                    {selectedIngredient.carbsPer100g} г
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  const target = selectedIngredient;
                  setSelectedIngredient(null);
                  handleRequestDeleteIngredient(target);
                }}
                className="h-10 px-4 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
              >
                Удалить
              </button>
              <button
                type="button"
                onClick={() => handleEditClick(selectedIngredient)}
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white text-xs font-semibold shadow-sm transition cursor-pointer"
              >
                Редактировать
              </button>
            </div>
          </div>
        )}
      </Modal>
      {/* Модалка детального просмотра карточки рецепта */}
      <Modal
        isOpen={Boolean(selectedRecipe)}
        onClose={() => setSelectedRecipe(null)}
        title={selectedRecipe?.name ?? 'Карточка рецепта'}
        maxWidth="lg"
      >
        {selectedRecipe && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
              <span className="px-2.5 py-1 rounded-full bg-gray-100 font-medium text-gray-700">
                Категория: {selectedRecipe.category}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-gray-600">
                <Clock size={14} />
                Среднее время: {selectedRecipe.minutes} мин · Выход: {selectedRecipe.outputWeight} г
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#FFF6EE] border border-[#F58220]/20 p-3.5">
                <div className="text-xs text-gray-500">Себестоимость блюда</div>
                <div className="text-2xl font-bold text-[#EC7E27] mt-0.5">
                  {moneyFormatter.format(selectedRecipe.cost)} ₽
                </div>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] border border-gray-200 p-3.5">
                <div className="text-xs text-gray-500 mb-1.5">КБЖУ на 100 г блюда</div>
                <div className="grid grid-cols-4 gap-1 text-center text-xs">
                  <div>
                    <div className="text-[10px] text-gray-400">Ккал</div>
                    <div className="font-bold text-[#1E293B]">{selectedRecipe.calories}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-400">Белки</div>
                    <div className="font-bold text-[#1E293B]">{selectedRecipe.proteins} г</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-400">Жиры</div>
                    <div className="font-bold text-[#1E293B]">{selectedRecipe.fats} г</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-gray-400">Углеводы</div>
                    <div className="font-bold text-[#1E293B]">{selectedRecipe.carbs} г</div>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Состав ингредиентов
              </div>
              <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
                {selectedRecipe.ingredients.map((ing, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#1E293B]">{ing.name}</span>
                      <span className="text-gray-400 ml-2">
                        ({ing.caloriesPer100g} ккал · Б:{ing.proteinsPer100g} Ж:{ing.fatsPer100g} У:{ing.carbsPer100g} на 100 г)
                      </span>
                    </div>
                    <div className="font-bold text-[#1E293B] shrink-0">
                      {ing.amount} {ing.unit}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              {!selectedRecipe.isSystemTemplate && (
                <button
                  type="button"
                  onClick={() => handleRequestDeleteRecipe(selectedRecipe)}
                  className="h-10 px-4 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  Удалить
                </button>
              )}
              <button
                type="button"
                disabled={isCopyingRecipe}
                onClick={() => {
                  if (selectedRecipe.isSystemTemplate) {
                    handleCopyRecipe(selectedRecipe);
                  } else {
                    const targetId = selectedRecipe.id;
                    setSelectedRecipe(null);
                    navigate(`/recipes/${targetId}/edit`);
                  }
                }}
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white text-xs font-semibold shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                {selectedRecipe.isSystemTemplate ? 'Скопировать' : 'Редактировать'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Модалка подтверждения удаления ингредиента */}
      <ConfirmModal
        isOpen={Boolean(ingredientToDelete)}
        onClose={() => {
          setIngredientToDelete(null);
          setIngredientDeleteError(null);
        }}
        onConfirm={handleConfirmDeleteIngredient}
        variant="danger"
        title="Удалить ингредиент?"
        description={
          ingredientToDelete
            ? `Продукт «${ingredientToDelete.name}» будет удалён из вашего каталога.${
                isMockMode ? '' : ' Если он используется в рецептах, он также будет удалён из их состава.'
              }`
            : ''
        }
        confirmText={isDeletingIngredient ? 'Удаляем…' : 'Удалить'}
        cancelText="Отмена"
        isPending={isDeletingIngredient}
        errorMessage={ingredientDeleteError}
      />

      {/* Модалка подтверждения удаления рецепта */}
      <ConfirmModal
        isOpen={Boolean(recipeToDelete)}
        onClose={handleCloseDeleteRecipe}
        onConfirm={handleConfirmDeleteRecipe}
        variant="danger"
        title="Удалить рецепт?"
        description={
          recipeToDelete
            ? `Рецепт «${recipeToDelete.name}» будет удалён из вашего каталога.`
            : ''
        }
        confirmText={isDeletingRecipe ? 'Удаляем…' : 'Удалить'}
        cancelText="Отмена"
        isPending={isDeletingRecipe}
        errorMessage={recipeDeleteError}
      />

      {/* Модалка ошибки копирования рецепта */}
      <ConfirmModal
        isOpen={Boolean(recipeCopyError)}
        onClose={() => setRecipeCopyError(null)}
        onConfirm={() => setRecipeCopyError(null)}
        variant="error"
        title="Ошибка копирования"
        description={recipeCopyError ?? ''}
        confirmText="Понятно"
      />

      {/* Модалка добавления/редактирования ингредиента */}
      <AddIngredientModal
        isOpen={isIngredientModalOpen}
        onClose={() => setIsIngredientModalOpen(false)}
        onSave={handleSaveIngredient}
        key={editingIngredient?.id ?? 'new'}
        initialValues={editingInitialValues}
      />
    </main>
  );
}
