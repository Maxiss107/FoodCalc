import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ordersApi,
  type CreateOrderPayload,
  type OrderDto,
  type OrderStatus,
  type SavePlanFactPayload,
} from '../../../services/orderApi';
import { NewOrderModal } from '../components/NewOrderModal';
import { PlanFactModal } from '../components/PlanFactModal';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';

const INITIAL_MOCK_ORDERS: OrderDto[] = [
  {
    id: 'ord-101',
    number: '101',
    client_name: 'Клиент #1',
    recipe_id: 'rec-1',
    recipe_title: 'Торт «Наполеон»',
    weight_grams: 1000,
    planned_cost: 450,
    planned_price: 1600,
    planned_macros: {
      calories: 3500,
      proteins: 54,
      fats: 212,
      carbs: 345,
    },
    status: 'new',
    created_at: '01.12.2026',
  },
  {
    id: 'ord-102',
    number: '102',
    client_name: 'Клиент #2',
    recipe_id: 'rec-2',
    recipe_title: 'Торт «Медовик»',
    weight_grams: 700,
    planned_cost: 280,
    planned_price: 1050,
    planned_macros: {
      calories: 2240,
      proteins: 33.6,
      fats: 101.5,
      carbs: 299.6,
    },
    status: 'new',
    created_at: '01.12.2026',
  },
  {
    id: 'ord-100',
    number: '100',
    client_name: 'Клиент #3',
    recipe_id: 'rec-4',
    recipe_title: 'Чизкейк Нью-Йорк',
    weight_grams: 1200,
    planned_cost: 576,
    planned_price: 2100,
    planned_macros: {
      calories: 3480,
      proteins: 74.4,
      fats: 237.6,
      carbs: 265.2,
    },
    status: 'done',
    created_at: '30.11.2026',
    plan_fact: {
      actual_cost: 540,
      hours_spent: 2,
      cost_deviation: -36,
      net_profit: 1560,
      hourly_rate: 780,
    },
  },
];

export function OrdersBoardPage() {
  const isMockMode = import.meta.env.VITE_MOCK_AUTH === 'true';
  const [orders, setOrders] = useState<OrderDto[]>(() =>
    isMockMode ? INITIAL_MOCK_ORDERS : []
  );
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [planFactOrder, setPlanFactOrder] = useState<OrderDto | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<OrderDto | null>(null);

  useEffect(() => {
    if (isMockMode) return;

    ordersApi
      .getOrders()
      .then((data) => {
        setOrders(data);
      })
      .catch((err) => {
        console.error('Ошибка загрузки заказов:', err);
      });
  }, [isMockMode]);

  const handleCreateOrder = async (payload: CreateOrderPayload) => {
    if (isMockMode) {
      const nextNum =
        orders.reduce((max, order) => Math.max(max, Number(order.number) || 0), 100) + 1;
      const newOrder: OrderDto = {
        id: `ord-${Date.now()}`,
        number: String(nextNum),
        client_name: payload.customer_name,
        recipe_id: payload.items[0]?.recipe_id ?? '',
        recipe_title: payload.display.recipe_title,
        weight_grams: payload.display.weight_grams,
        planned_cost: payload.display.planned_cost,
        planned_price: payload.total_price,
        planned_macros: payload.display.planned_macros,
        status: 'new',
        created_at: new Date().toLocaleDateString('ru-RU'),
      };
      setOrders((prev) => [newOrder, ...prev]);
      return;
    }

    const created = await ordersApi.createOrder(payload);
    setOrders((prev) => [created, ...prev]);
  };

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
    );

    if (!isMockMode) {
      try {
        await ordersApi.updateOrderStatus(orderId, nextStatus);
      } catch (err) {
        console.error('Ошибка обновления статуса:', err);
      }
    }
  };

  const handleSavePlanFact = async (
    orderId: string,
    payload: SavePlanFactPayload
  ) => {
    if (isMockMode) {
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          return {
            ...o,
            plan_fact: {
              actual_cost: payload.actual_cost,
              hours_spent: payload.hours_spent,
              cost_deviation: payload.actual_cost - o.planned_cost,
              net_profit: o.planned_price - payload.actual_cost,
              hourly_rate: payload.hours_spent > 0
                ? (o.planned_price - payload.actual_cost) / payload.hours_spent
                : null,
            },
          };
        })
      );
      return;
    }

    const planFact = await ordersApi.savePlanFact(orderId, payload);
    setOrders((prev) =>
      prev.map((order) => order.id === orderId
        ? { ...order, plan_fact: planFact }
        : order
      )
    );
  };

  const handleConfirmDelete = async () => {
    if (!orderToDelete) return;
    const targetId = orderToDelete.id;

    setOrders((prev) => prev.filter((o) => o.id !== targetId));
    setOrderToDelete(null);

    if (!isMockMode) {
      try {
        await ordersApi.deleteOrder(targetId);
      } catch (err) {
        console.error('Ошибка удаления заказа:', err);
      }
    }
  };

  const newOrders = orders.filter((o) => o.status !== 'done');
  const doneOrders = orders.filter((o) => o.status === 'done');
  return (
    <div className="max-w-6xl mx-auto">
      {/* Шапка доски */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1E293B]">
            Доска заказов
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Управляйте заказами и фиксируйте план-факт прибыли после выполнения
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/purchases"
            className="h-11 px-4 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-sm font-semibold text-[#1E293B] inline-flex items-center transition"
          >
            Расчёт закупок
          </Link>
          <button
            type="button"
            onClick={() => setIsNewModalOpen(true)}
            className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-sm shadow-sm shadow-orange-500/20 transition-all cursor-pointer"
          >
            + Новый заказ
          </button>
        </div>
      </div>

      {/* Две колонки: активные заказы и выполненные */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Колонка: Активные заказы */}
        <div className="bg-[#F8FAFC] rounded-2xl border border-gray-200/80 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4 px-1">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F58220]" />
              <h2 className="text-base font-bold text-[#1E293B]">Активные</h2>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-600">
              {newOrders.length}
            </span>
          </div>

          <div className="space-y-3.5">
            {newOrders.length === 0 && (
              <div className="rounded-xl border border-dashed border-gray-200 bg-white/60 p-8 text-center text-sm text-gray-400">
                Нет активных заказов
              </div>
            )}

            {newOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-2xs hover:border-[#F28C38]/50 transition"
              >
                <div className="flex items-center justify-between text-xs text-gray-400 mb-1.5">
                  <span className="font-semibold text-gray-500">
                    Заказ №{order.number}
                  </span>
                  <div className="flex items-center gap-2">
                    <span>{order.created_at}</span>
                    <button
                      type="button"
                      onClick={() => setOrderToDelete(order)}
                      title="Удалить заказ"
                      className="w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="text-base font-bold text-[#1E293B]">
                  {order.client_name}
                </div>
                <div className="text-sm text-gray-600 mt-0.5">
                  {order.recipe_title} ·{' '}
                  <span className="font-medium">{order.weight_grams} г</span>
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {order.planned_macros.calories} ккал · Б: {order.planned_macros.proteins} г · Ж: {order.planned_macros.fats} г · У: {order.planned_macros.carbs} г
                </div>

                <div className="mt-4 pt-3.5 border-t border-gray-100 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] text-gray-400">
                      Цена / Себест. (снимок)
                    </div>
                    <div className="text-sm font-bold text-[#1E293B]">
                      {order.planned_price} ₽{' '}
                      <span className="font-normal text-gray-400">
                        / {order.planned_cost} ₽
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStatusChange(order.id, 'done')}
                    className="h-9 px-4 rounded-xl bg-[#FFF6EE] hover:bg-[#F58220] text-[#EC7E27] hover:text-white font-semibold text-xs transition cursor-pointer"
                  >
                    В готово →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Колонка: Готово */}
        <div className="bg-[#F8FAFC] rounded-2xl border border-gray-200/80 p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4 px-1">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <h2 className="text-base font-bold text-[#1E293B]">Готово</h2>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-gray-200 text-xs font-semibold text-gray-600">
              {doneOrders.length}
            </span>
          </div>

          <div className="space-y-3.5">
            {doneOrders.length === 0 && (
              <div className="rounded-xl border border-dashed border-gray-200 bg-white/60 p-8 text-center text-sm text-gray-400">
                Выполненных заказов пока нет
              </div>
            )}

            {doneOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-2xs"
              >
                <div className="flex items-center justify-between text-xs text-gray-400 mb-1.5">
                  <span className="font-semibold text-emerald-600">
                    Заказ №{order.number} · Выполнен
                  </span>
                  <div className="flex items-center gap-2">
                    <span>{order.created_at}</span>
                    <button
                      type="button"
                      onClick={() => setOrderToDelete(order)}
                      title="Удалить заказ"
                      className="w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:bg-red-50 hover:text-red-500 transition cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="text-base font-bold text-[#1E293B]">
                  {order.client_name}
                </div>
                <div className="text-sm text-gray-600 mt-0.5">
                  {order.recipe_title} ·{' '}
                  <span className="font-medium">{order.weight_grams} г</span>
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {order.planned_macros.calories} ккал · Б: {order.planned_macros.proteins} г · Ж: {order.planned_macros.fats} г · У: {order.planned_macros.carbs} г
                </div>

                {order.plan_fact && (
                  <div className="mt-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3.5 py-2 flex items-center justify-between text-xs">
                    <span className="text-gray-600">
                      Факт трат: <b>{order.plan_fact.actual_cost} ₽</b> (
                      {order.plan_fact.hours_spent} ч)
                    </span>
                    <span className="font-bold text-emerald-700">
                      Прибыль: {order.plan_fact.net_profit} ₽
                    </span>
                  </div>
                )}

                <div className="mt-4 pt-3.5 border-t border-gray-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleStatusChange(order.id, 'new')}
                    className="text-xs text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    ← Вернуть
                  </button>

                  <button
                    type="button"
                    onClick={() => setPlanFactOrder(order)}
                    className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-xs shadow-2xs transition cursor-pointer"
                  >
                    {order.plan_fact ? 'Изменить план-факт' : 'План-факт анализ'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Модалка создания нового заказа */}
      <NewOrderModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onSubmit={handleCreateOrder}
      />

      {/* Модалка план-факт анализа */}
      <PlanFactModal
        key={planFactOrder?.id ?? 'closed'}
        order={planFactOrder}
        onClose={() => setPlanFactOrder(null)}
        onSave={handleSavePlanFact}
      />

      {/* Модалка подтверждения удаления заказа */}
      <ConfirmModal
        isOpen={Boolean(orderToDelete)}
        onClose={() => setOrderToDelete(null)}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title="Удалить заказ?"
        description={
          orderToDelete
            ? `Заказ №${orderToDelete.number} (${orderToDelete.client_name}) будет удалён без возможности восстановления.`
            : ''
        }
        confirmText="Удалить"
        cancelText="Отмена"
      />
    </div>
  );
}
