
import { PackageOpen } from 'lucide-react';
import IngredientCard from './IngredientCard';
import type { Ingredient } from '../types/ingredient';

interface Props {
  ingredients: Ingredient[];
  onSelect?: (item: Ingredient) => void;
  onEdit?: (item: Ingredient) => void;
  onDelete?: (item: Ingredient) => void;
  onStockChange?: (item: Ingredient, delta: number) => void;
}

export default function IngredientList({
  ingredients,
  onSelect,
  onEdit,
  onDelete,
  onStockChange,
}: Props) {
  if (!ingredients.length) {
    return (
      <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 flex flex-col items-center justify-center text-center text-gray-500 gap-2">
        <PackageOpen size={28} className="text-gray-400" />
        <strong className="text-sm font-semibold text-[#1E293B]">
          Ингредиенты не найдены
        </strong>
        <span className="text-xs text-gray-400">
          Попробуйте изменить поисковый запрос или выбранную категорию.
        </span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {ingredients.map((item) => (
        <IngredientCard
          key={item.id}
          ingredient={item}
          onSelect={onSelect}
          onEdit={onEdit}
          onDelete={onDelete}
          onStockChange={onStockChange}
        />
      ))}
    </div>
  );
}
