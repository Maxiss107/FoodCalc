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

interface FormState {
  name: string;
  category: string;
  purchasePrice: string;
  packageWeight: string;
  stockAmount: string;
  unit: IngredientUnit;
  caloriesPer100g: string;
  proteinsPer100g: string;
  fatsPer100g: string;
  carbsPer100g: string;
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

function toFormState(values: IngredientFormValues): FormState {
  return {
    name: values.name,
    category: values.category,
    purchasePrice: values.purchasePrice === 0 && !values.name ? '' : String(values.purchasePrice),
    packageWeight: String(values.packageWeight),
    stockAmount: values.stockAmount === 0 && !values.name ? '' : String(values.stockAmount),
    unit: values.unit,
    caloriesPer100g: values.caloriesPer100g === 0 && !values.name ? '' : String(values.caloriesPer100g),
    proteinsPer100g: values.proteinsPer100g === 0 && !values.name ? '' : String(values.proteinsPer100g),
    fatsPer100g: values.fatsPer100g === 0 && !values.name ? '' : String(values.fatsPer100g),
    carbsPer100g: values.carbsPer100g === 0 && !values.name ? '' : String(values.carbsPer100g),
  };
}

export default function IngredientForm({
  initialValues = emptyForm,
  onSubmit,
  onCancel,
}: Props) {
  const [form, setForm] = useState<FormState>(() => toFormState(initialValues));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChange = (field: keyof FormState, value: string) => {
    setErrorMessage(null);
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const purchasePrice = Number(form.purchasePrice) || 0;
    const packageWeight = Number(form.packageWeight) || 0;
    const stockAmount = Number(form.stockAmount) || 0;
    const caloriesPer100g = Number(form.caloriesPer100g) || 0;
    const proteinsPer100g = Number(form.proteinsPer100g) || 0;
    const fatsPer100g = Number(form.fatsPer100g) || 0;
    const carbsPer100g = Number(form.carbsPer100g) || 0;
    const numericValues = [
      purchasePrice,
      packageWeight,
      stockAmount,
      caloriesPer100g,
      proteinsPer100g,
      fatsPer100g,
      carbsPer100g,
    ];

    if (!numericValues.every(Number.isFinite)) {
      setErrorMessage('Проверьте числовые значения. Они должны быть конечными числами.');
      return;
    }

    if (!form.name.trim()) {
      setErrorMessage('Введите название ингредиента.');
      return;
    }

    if (purchasePrice <= 0) {
      setErrorMessage('Цена закупки должна быть больше 0 ₽.');
      return;
    }

    if (packageWeight <= 0) {
      setErrorMessage('Вес упаковки должен быть больше 0 г.');
      return;
    }

    if (stockAmount < 0) {
      setErrorMessage('Остаток на кухне не может быть отрицательным.');
      return;
    }

    if (proteinsPer100g < 0 || fatsPer100g < 0 || carbsPer100g < 0) {
      setErrorMessage('Белки, жиры и углеводы не могут быть отрицательными.');
      return;
    }

    if (proteinsPer100g + fatsPer100g + carbsPer100g > 100) {
      setErrorMessage('Сумма белков, жиров и углеводов не может превышать 100 г на 100 г продукта.');
      return;
    }

    if (caloriesPer100g <= 0) {
      setErrorMessage('Калорийность продукта должна быть больше 0 ккал.');
      return;
    }

    const theoreticalCalories = proteinsPer100g * 4 + fatsPer100g * 9 + carbsPer100g * 4;
    const minAllowedCalories = Math.floor(theoreticalCalories * 0.9);

    if (theoreticalCalories > 0 && caloriesPer100g < minAllowedCalories) {
      setErrorMessage(
        `Калорийность слишком низкая для указанных значений БЖУ. Минимальное значение — ${minAllowedCalories} ккал.`
      );
      return;
    }

    onSubmit({
      name: form.name.trim(),
      category: form.category,
      purchasePrice,
      packageWeight,
      stockAmount,
      unit: form.unit,
      caloriesPer100g,
      proteinsPer100g,
      fatsPer100g,
      carbsPer100g,
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {errorMessage && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-600">
          {errorMessage}
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Название</span>
        <input
          type="text"
          value={form.name}
          onChange={(e) => handleChange('name', e.target.value)}
          placeholder="Например, куриная грудка"
          className="border rounded-xl px-3 py-2.5"
        />
      </label>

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

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Цена закупки (₽)</span>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={form.purchasePrice}
            onChange={(e) => handleChange('purchasePrice', e.target.value)}
            className="border rounded-xl px-3 py-2.5"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Вес упаковки (г)</span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            placeholder="1000"
            value={form.packageWeight}
            onChange={(e) => handleChange('packageWeight', e.target.value)}
            className="border rounded-xl px-3 py-2.5"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Остаток на кухне</span>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={form.stockAmount}
            onChange={(e) => handleChange('stockAmount', e.target.value)}
            className="border rounded-xl px-3 py-2.5"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Единица измерения</span>
          <select
            value={form.unit}
            onChange={(e) => handleChange('unit', e.target.value as IngredientUnit)}
            className="border rounded-xl px-3 py-2.5"
          >
            <option value="г">Граммы</option>
            <option value="мл">Миллилитры</option>
            <option value="шт">Штуки</option>
          </select>
        </label>
      </div>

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
                placeholder="0"
                value={form[field]}
                onChange={(e) => handleChange(field, e.target.value)}
                className="w-full min-w-0 border rounded-lg px-2 py-2"
              />
            </label>
          ))}
        </div>
      </div>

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
