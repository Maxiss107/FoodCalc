import { useState, useMemo, type SyntheticEvent } from 'react';
import { Modal } from '../../../components/ui/Modal';
import type { CreateOrderPayload } from '../../../services/orderApi';

interface RecipeOption {
  id: string;
  title: string;
  costPer100g: number;
  pricePer100g: number;
  caloriesPer100g: number;
  proteinsPer100g: number;
  fatsPer100g: number;
  carbsPer100g: number;
}

const MOCK_RECIPES: RecipeOption[] = [
  { id: 'rec-1', title: 'Торт «Наполеон»', costPer100g: 45, pricePer100g: 160, caloriesPer100g: 350, proteinsPer100g: 5.4, fatsPer100g: 21.2, carbsPer100g: 34.5 },
  { id: 'rec-2', title: 'Торт «Медовик»', costPer100g: 40, pricePer100g: 150, caloriesPer100g: 320, proteinsPer100g: 4.8, fatsPer100g: 14.5, carbsPer100g: 42.8 },
  { id: 'rec-3', title: 'Паста с курицей в сливочном соусе', costPer100g: 42, pricePer100g: 130, caloriesPer100g: 175, proteinsPer100g: 12.6, fatsPer100g: 7.4, carbsPer100g: 14.5 },
  { id: 'rec-4', title: 'Чизкейк Нью-Йорк', costPer100g: 48, pricePer100g: 175, caloriesPer100g: 290, proteinsPer100g: 6.2, fatsPer100g: 19.8, carbsPer100g: 22.1 },
];

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateOrderPayload) => Promise<void>;
}

export function NewOrderModal({ isOpen, onClose, onSubmit }: NewOrderModalProps) {
  const [clientName, setClientName] = useState('');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(MOCK_RECIPES.at(0)?.id ?? 'rec-1');
  const [weightInput, setWeightInput] = useState<string>('100');
  const [customPrice, setCustomPrice] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedRecipe = useMemo(
    () => MOCK_RECIPES.find((r) => r.id === selectedRecipeId) || MOCK_RECIPES[0],
    [selectedRecipeId]
  );

  const numericWeight = Number(weightInput) || 0;
  const factor = numericWeight / 100;

  const plannedCost = Math.round(selectedRecipe.costPer100g * factor);
  const defaultPrice = Math.round(selectedRecipe.pricePer100g * factor);
  const plannedPrice = customPrice !== null ? Number(customPrice) || 0 : defaultPrice;

  const plannedMacros = {
    calories: Math.round(selectedRecipe.caloriesPer100g * factor),
    proteins: Math.round(selectedRecipe.proteinsPer100g * factor * 10) / 10,
    fats: Math.round(selectedRecipe.fatsPer100g * factor * 10) / 10,
    carbs: Math.round(selectedRecipe.carbsPer100g * factor * 10) / 10,
  };

  const handleRecipeChange = (recipeId: string) => {
    setSelectedRecipeId(recipeId);
    setCustomPrice(null);
  };

  const handleWeightChange = (raw: string) => {
    setWeightError(null);
    if (raw === '') {
      setWeightInput('');
      setCustomPrice(null);
      return;
    }
    const cleanNumber = Math.max(0, Number(raw));
    setWeightInput(cleanNumber === 0 ? '' : String(cleanNumber));
    setCustomPrice(null);
  };

  const handlePriceChange = (raw: string) => {
    if (raw === '') {
      setCustomPrice('');
      return;
    }
    const cleanNumber = Math.max(0, Number(raw));
    setCustomPrice(cleanNumber === 0 ? '' : String(cleanNumber));
  };

  const handleFormSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!clientName.trim()) return;

    if (numericWeight <= 0) {
      setWeightError('Укажите вес заказа больше 0 г');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        client_name: clientName.trim(),
        recipe_id: selectedRecipe.id,
        recipe_title: selectedRecipe.title,
        weight_grams: numericWeight,
        planned_cost: plannedCost,
        planned_price: plannedPrice,
        planned_macros: plannedMacros,
      });
      setClientName('');
      setWeightInput('100');
      setCustomPrice(null);
      setWeightError(null);
      onClose();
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
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Например: Клиент #4"
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm text-[#1E293B] focus:bg-white focus:outline-none focus:border-[#F28C38]"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Рецепт из каталога (на 100 г)
          </label>
          <select
            disabled={isSubmitting}
            value={selectedRecipeId}
            onChange={(e) => handleRecipeChange(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-white text-sm text-[#1E293B] focus:outline-none focus:border-[#F28C38]"
          >
            {MOCK_RECIPES.map((rec) => (
              <option key={rec.id} value={rec.id}>
                {rec.title} ({rec.caloriesPer100g} ккал · Б:{rec.proteinsPer100g} Ж:{rec.fatsPer100g} У:{rec.carbsPer100g})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4 items-start">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Вес заказа (г)
            </label>
            <input
              type="number"
              min={1}
              step="any"
              placeholder="0"
              disabled={isSubmitting}
              value={weightInput}
              onChange={(e) => handleWeightChange(e.target.value)}
              className={`w-full h-11 px-3.5 rounded-xl border bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none ${
                weightError
                  ? 'border-rose-400 focus:border-rose-500'
                  : 'border-gray-200 focus:border-[#F28C38]'
              }`}
            />
            {weightError && (
              <p className="text-xs text-rose-600 mt-1">{weightError}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Плановая стоимость (₽)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              placeholder="0"
              disabled={isSubmitting}
              value={customPrice !== null ? customPrice : defaultPrice === 0 ? '' : String(defaultPrice)}
              onChange={(e) => handlePriceChange(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#FFF6EE] border border-[#F58220]/20 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-gray-600">
                Снимок заказа ({numericWeight} г)
              </div>
              <div className="text-[11px] text-gray-400">
                Себестоимость и КБЖУ зафиксируются за заказом
              </div>
            </div>
            <div className="text-lg font-bold text-[#EC7E27]">{plannedCost} ₽</div>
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

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={isSubmitting || numericWeight <= 0}
            className="h-11 px-6 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] disabled:opacity-50 text-white font-semibold text-sm shadow-sm cursor-pointer"
          >
            {isSubmitting ? 'Создаём...' : 'Создать заказ'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
