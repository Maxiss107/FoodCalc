
import { Sparkles, Pencil, Trash2, Plus, Minus } from 'lucide-react';
import type { Ingredient } from '../types/ingredient';

interface Props {
  ingredient: Ingredient;
  onSelect?: (ingredient: Ingredient) => void;
  onEdit?: (ingredient: Ingredient) => void;
  onDelete?: (ingredient: Ingredient) => void;
  onStockChange?: (ingredient: Ingredient, delta: number) => void;
}

const tones = [
  'bg-orange-50 text-[#EC7E27]',
  'bg-sky-50 text-sky-600',
  'bg-violet-50 text-violet-600',
  'bg-emerald-50 text-emerald-600',
];

function getToneIndex(id: string | number): number {
  const value = String(id);
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % tones.length;
}

export default function IngredientCard({
  ingredient,
  onSelect,
  onEdit,
  onDelete,
  onStockChange,
}: Props) {
  const unit = ingredient.unit || 'г';
  const priceLabel = unit === 'шт' ? 'шт' : unit === 'мл' ? 'л' : 'кг';

  return (
    <article
      onClick={() => onSelect?.(ingredient)}
      className="group bg-white rounded-2xl border border-gray-200 p-4 hover:border-[#F28C38]/60 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-3"
    >
      {/* Верхняя часть: иконка, название, цена и кнопки */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              tones[getToneIndex(ingredient.id)]
            }`}
          >
            <Sparkles size={19} fill="currentColor" strokeWidth={1.2} />
          </div>

          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#1E293B] truncate group-hover:text-[#EC7E27] transition-colors">
              {ingredient.name}
            </h3>
            <div className="text-xs text-gray-500 mt-0.5 flex flex-wrap items-center gap-x-2">
              <span className="font-semibold text-[#1E293B]">
                {ingredient.pricePerUnit} ₽ / {priceLabel}
              </span>
              <span>·</span>

              {/* Управление остатком */}
              <span className="flex items-center gap-1.5">
                Остаток: <b>{ingredient.stockAmount} {unit}</b>

                {onStockChange && (
                  <span className="inline-flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStockChange(ingredient, -1);
                      }}
                      disabled={ingredient.stockAmount <= 0}
                      aria-label="Уменьшить остаток"
                      className="w-6 h-6 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <Minus size={12} />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStockChange(ingredient, 1);
                      }}
                      aria-label="Увеличить остаток"
                      className="w-6 h-6 rounded-md border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-emerald-50 hover:text-emerald-600 transition cursor-pointer"
                    >
                      <Plus size={12} />
                    </button>
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Кнопки редактирования и удаления */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(ingredient)}
              title="Редактировать ингредиент"
              aria-label="Редактировать"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-orange-50 hover:text-[#EC7E27] transition cursor-pointer"
            >
              <Pencil size={15} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(ingredient)}
              title="Удалить ингредиент"
              aria-label="Удалить"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Нижняя часть: полное КБЖУ на 100 г */}
      <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span className="font-semibold text-[#1E293B]">
          {ingredient.caloriesPer100g} ккал / 100 {unit === 'шт' ? 'шт' : 'г'}
        </span>
        <span>
          Б: <b className="text-gray-700">{ingredient.proteinsPer100g}</b> · Ж:{' '}
          <b className="text-gray-700">{ingredient.fatsPer100g}</b> · У:{' '}
          <b className="text-gray-700">{ingredient.carbsPer100g}</b>
        </span>
      </div>
    </article>
  );
}
