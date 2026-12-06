import { useState, type SyntheticEvent } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { ApiError } from '../../../services/api';
import type { OrderDto, SavePlanFactPayload } from '../../../services/orderApi';

interface PlanFactModalProps {
  order: OrderDto | null;
  onClose: () => void;
  onSave: (orderId: string, payload: SavePlanFactPayload) => Promise<void>;
}

const moneyFormatter = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function PlanFactModal({ order, onClose, onSave }: PlanFactModalProps) {
  const [actualCost, setActualCost] = useState<string>(() =>
    String(order?.plan_fact?.actual_cost ?? order?.planned_cost ?? '')
  );
  const [hoursSpent, setHoursSpent] = useState<string>(() =>
    String(order?.plan_fact?.hours_spent ?? 1.5)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!order) return null;

  const numericActualCost = Number(actualCost) || 0;
  const numericHoursSpent = Number(hoursSpent) || 0;
  // Monetary differences use integer kopecks, matching the API's two-decimal amounts.
  const actualCostKopecks = Math.round(numericActualCost * 100);
  const plannedCostKopecks = Math.round(order.planned_cost * 100);
  const plannedPriceKopecks = Math.round(order.planned_price * 100);
  const costDeviation = (actualCostKopecks - plannedCostKopecks) / 100;
  const netProfitKopecks = plannedPriceKopecks - actualCostKopecks;
  const netProfit = netProfitKopecks / 100;
  // SavePlanFact converts hours to whole minutes; use the same duration in the preview.
  const actualTimeMinutes = Math.round(numericHoursSpent * 60);
  const hourlyRate = actualTimeMinutes > 0
    ? Math.sign(netProfitKopecks)
      * Math.round(Math.abs(netProfitKopecks) * 60 / actualTimeMinutes) / 100
    : null;

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaveError(null);
    setIsSaving(true);
    try {
      await onSave(order.id, {
        actual_cost: numericActualCost,
        hours_spent: numericHoursSpent,
      });
      onClose();
    } catch (error) {
      setSaveError(
        error instanceof ApiError
          ? error.message
          : 'Не удалось сохранить план-факт. Проверьте данные и подключение к серверу.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(order)}
      onClose={onClose}
      title={`План-факт анализ — Заказ №${order.number}`}
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="rounded-xl bg-[#F8FAFC] border border-gray-200 p-4 space-y-3">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-xs text-gray-400">Клиент и блюдо</div>
              <div className="text-sm font-semibold text-[#1E293B] mt-0.5">
                {order.client_name}
              </div>
              <div className="text-xs text-gray-500">
                {order.recipe_title} ({order.weight_grams} г)
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-gray-400">План: цена / себест.</div>
              <div className="text-sm font-bold text-[#1E293B] mt-0.5">
                {moneyFormatter.format(order.planned_price)} ₽ / {moneyFormatter.format(order.planned_cost)} ₽
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-gray-200/80 grid grid-cols-4 gap-2 text-center text-xs">
            <div className="bg-white rounded-lg py-1.5 px-1 border border-gray-100">
              <div className="text-[10px] text-gray-400">Калории</div>
              <div className="font-semibold text-[#1E293B]">{order.planned_macros.calories} ккал</div>
            </div>
            <div className="bg-white rounded-lg py-1.5 px-1 border border-gray-100">
              <div className="text-[10px] text-gray-400">Белки</div>
              <div className="font-semibold text-[#1E293B]">{order.planned_macros.proteins} г</div>
            </div>
            <div className="bg-white rounded-lg py-1.5 px-1 border border-gray-100">
              <div className="text-[10px] text-gray-400">Жиры</div>
              <div className="font-semibold text-[#1E293B]">{order.planned_macros.fats} г</div>
            </div>
            <div className="bg-white rounded-lg py-1.5 px-1 border border-gray-100">
              <div className="text-[10px] text-gray-400">Углеводы</div>
              <div className="font-semibold text-[#1E293B]">{order.planned_macros.carbs} г</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Фактические траты (₽)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              required
              disabled={isSaving}
              placeholder="0"
              value={actualCost}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setActualCost('');
                  return;
                }
                const clean = Math.max(0, Number(raw));
                setActualCost(String(clean));
              }}
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Затраченное время (часы)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              required
              disabled={isSaving}
              placeholder="0"
              value={hoursSpent}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setHoursSpent('');
                  return;
                }
                const clean = Math.max(0, Number(raw));
                setHoursSpent(String(clean));
              }}
              className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFF6EE] border border-[#F58220]/20 p-4 grid grid-cols-2 gap-4">
          <div>
            <div className="text-xs text-gray-500">Отклонение по себестоимости</div>
            <div
              className={`text-lg font-bold mt-0.5 ${
                costDeviation > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {costDeviation > 0 ? '+' : ''}{moneyFormatter.format(costDeviation)} ₽
            </div>
            <div className="text-[11px] text-gray-400">
              {costDeviation > 0 ? 'Перерасход бюджета' : 'В рамках или экономия'}
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs text-gray-500">Чистая прибыль</div>
            <div
              className={`text-2xl font-bold mt-0.5 ${
                netProfit >= 0 ? 'text-[#EC7E27]' : 'text-rose-600'
              }`}
            >
              {moneyFormatter.format(netProfit)} ₽
            </div>
            <div className="text-[11px] text-gray-400">
              {hourlyRate !== null ? `≈ ${moneyFormatter.format(hourlyRate)} ₽/час` : ''}
            </div>
          </div>
        </div>

        {saveError && <p role="alert">{saveError}</p>}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            Закрыть
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-11 px-6 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-sm shadow-sm cursor-pointer"
          >
            {isSaving ? 'Сохраняем...' : 'Сохранить анализ'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
