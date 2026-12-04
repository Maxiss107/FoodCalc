
import { useState } from 'react';

type IngredientUnit = 'г' | 'мл' | 'шт';

export interface IngredientFormValues {
  name: string;
  category: string;
  purchasePrice: number;
  packageWeight: number;
  stockAmount: number;
  unit: IngredientUnit;
  caloriesPer100g: number;
  proteinsPer100g: number;
  fatsPer100g: number;
  carbsPer100g: number;
}

interface Props {
  initialValues?: IngredientFormValues;
  onSubmit: (values: IngredientFormValues) => void;
  onCancel: () => void;
}

const emptyForm: IngredientFormValues = {
  name: '',
  category: 'Овощи',
  purchasePrice: 0,
  packageWeight: 1000,
  stockAmount: 0,
  unit: 'г',
  caloriesPer100g: 0,
  proteinsPer100g: 0,
  fatsPer100g: 0,
  carbsPer100g: 0,
};

export default function IngredientForm({
  initialValues = emptyForm,
  onSubmit,
  onCancel,
}: Props) {
  const [form, setForm] = useState(initialValues);

  const handleChange = (
    field: keyof IngredientFormValues,
    value: string
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]:
        field === 'name' || field === 'category' || field === 'unit'
          ? value
          : Number(value),
    }));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!form.name.trim()) {
      alert('Введите название ингредиента');
      return;
    }

    if (form.purchasePrice < 0 || form.packageWeight <= 0 ||
        form.stockAmount < 0) {
      alert('Проверьте цену, вес упаковки и остаток');
      return;
    }

    onSubmit({
      ...form,
      name: form.name.trim(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">

      {/* Название */}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Название</span>
        <input
          type="text"
          value={form.name}
          onChange={(e) => handleChange('name', e.target.value)}
          placeholder="Например, куриная грудка"
          required
          className="border rounded-xl px-3 py-2.5"
        />
      </label>

      {/* Категория */}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Категория</span>
        <select
          value={form.category}
          onChange={(e) => handleChange('category', e.target.value)}
          className="border rounded-xl px-3 py-2.5"
        >
          <option>Овощи</option>
          <option>Фрукты</option>
          <option>Молочные</option>
          <option>Мясо и рыба</option>
          <option>Крупы</option>
        </select>
      </label>

      {/* Цена и вес упаковки */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Цена закупки (₽)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.purchasePrice}
            onChange={(e) => handleChange('purchasePrice', e.target.value)}
            required
            className="border rounded-xl px-3 py-2.5"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Вес упаковки (г)</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={form.packageWeight}
            onChange={(e) => handleChange('packageWeight', e.target.value)}
            required
            className="border rounded-xl px-3 py-2.5"
          />
        </label>
      </div>

      {/* Остаток и единица измерения */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Остаток на кухне</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.stockAmount}
            onChange={(e) => handleChange('stockAmount', e.target.value)}
            className="border rounded-xl px-3 py-2.5"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Единица измерения</span>
          <select
            value={form.unit}
            onChange={(e) => handleChange('unit', e.target.value)}
            className="border rounded-xl px-3 py-2.5"
          >
            <option value="г">Граммы</option>
            <option value="мл">Миллилитры</option>
            <option value="шт">Штуки</option>
          </select>
        </label>
      </div>

      {/* КБЖУ */}
      <div>
        <h4 className="text-sm font-semibold mb-2">
          Пищевая ценность на 100 г
        </h4>

        <div className="grid grid-cols-4 gap-2">
          {([
            ['caloriesPer100g', 'Ккал'],
            ['proteinsPer100g', 'Белки'],
            ['fatsPer100g', 'Жиры'],
            ['carbsPer100g', 'Углеводы'],
          ] as const).map(([field, label]) => (
            <label key={field} className="flex flex-col gap-1">
              <span className="text-xs text-gray-500">{label}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form[field]}
                onChange={(e) => handleChange(field, e.target.value)}
                className="w-full min-w-0 border rounded-lg px-2 py-2"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Кнопки */}
      <div className="flex justify-end gap-2 pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl border"
        >
          Отмена
        </button>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-[#EC7E27] text-white font-semibold"
        >
          Сохранить
        </button>
      </div>

    </form>
  );
}
