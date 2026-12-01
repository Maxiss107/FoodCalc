import { useState, useEffect, useMemo } from 'react';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';
import {
  purchasesApi,
  type DeficitStatus,
  type OrderOptionDto,
  type ShoppingItemDto,
} from '../../../services/purchasesApi';

const MOCK_ORDERS: OrderOptionDto[] = [
  { id: 'ord-1', label: 'Заказ №101 - Торт «Медовик»' },
  { id: 'ord-2', label: 'Заказ №102 - Паста с курицей, 4 порции' },
];

const MOCK_ITEMS_BY_ORDER: Record<string, ShoppingItemDto[]> = {
  'ord-1': [
    {
      id: 's1',
      ingredient_name: 'Мука пшеничная',
      unit: 'г',
      required_amount: 600,
      stock_amount: 1000,
      to_buy_amount: 0,
      price_per_unit: 65,
      status: 'in_stock',
    },
    {
      id: 's2',
      ingredient_name: 'Сливки 33%',
      unit: 'мл',
      required_amount: 500,
      stock_amount: 200,
      to_buy_amount: 300,
      price_per_unit: 480,
      status: 'buy_more',
    },
    {
      id: 's3',
      ingredient_name: 'Мёд цветочный',
      unit: 'г',
      required_amount: 250,
      stock_amount: 0,
      to_buy_amount: 250,
      price_per_unit: 620,
      status: 'buy_from_scratch',
    },
  ],
  'ord-2': [
    {
      id: 's4',
      ingredient_name: 'Куриное филе',
      unit: 'г',
      required_amount: 1000,
      stock_amount: 400,
      to_buy_amount: 600,
      price_per_unit: 320,
      status: 'buy_more',
    },
    {
      id: 's5',
      ingredient_name: 'Сливки 10%',
      unit: 'мл',
      required_amount: 400,
      stock_amount: 0,
      to_buy_amount: 400,
      price_per_unit: 320,
      status: 'buy_from_scratch',
    },
    {
      id: 's6',
      ingredient_name: 'Сыр российский',
      unit: 'г',
      required_amount: 150,
      stock_amount: 300,
      to_buy_amount: 0,
      price_per_unit: 450,
      status: 'in_stock',
    },
  ],
};

const STATUS_BADGE: Record<DeficitStatus, { label: string; className: string }> = {
  in_stock: {
    label: 'В наличии',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  buy_more: {
    label: 'Докупить',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  buy_from_scratch: {
    label: 'Купить с нуля',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export function PurchasesPage() {
  const [orders, setOrders] = useState<OrderOptionDto[]>(MOCK_ORDERS);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(MOCK_ORDERS.at(0)?.id ?? 'ord-1');
  const [items, setItems] = useState<ShoppingItemDto[]>(MOCK_ITEMS_BY_ORDER['ord-1']);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);

  const loadItemsForOrder = (orderId: string) => {
    if (import.meta.env.VITE_MOCK_AUTH === 'true') {
      setItems(MOCK_ITEMS_BY_ORDER[orderId] || []);
      return;
    }

    purchasesApi
      .getShoppingListByOrder(orderId)
      .then(setItems)
      .catch(() => {
        setItems(MOCK_ITEMS_BY_ORDER[orderId] || []);
      });
  };

  useEffect(() => {
    if (import.meta.env.VITE_MOCK_AUTH === 'true') return;

    purchasesApi
      .getOrdersForShopping()
      .then((data) => {
        const firstOrder = data.at(0);
        if (firstOrder) {
          setOrders(data);
          setSelectedOrderId(firstOrder.id);
          loadItemsForOrder(firstOrder.id);
        }
      })
      .catch(() => {});
  }, []);

  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    loadItemsForOrder(orderId);
  };

  const handleAmountChange = (id: string, value: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, to_buy_amount: Math.max(0, value) } : item
      )
    );
  };

  const handlePriceChange = (id: string, value: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, price_per_unit: Math.max(0, value) } : item
      )
    );
  };

  const handleReset = () => {
    loadItemsForOrder(selectedOrderId);
  };

  const totalCost = useMemo(() => {
    return items.reduce((sum, item) => {
      const factor = item.unit === 'шт' ? item.to_buy_amount : item.to_buy_amount / 1000;
      return sum + item.price_per_unit * factor;
    }, 0);
  }, [items]);
  return (
    <div className="max-w-6xl mx-auto">
      {/* Шапка страницы */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1E293B]">
            Расчёт закупки под заказ
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Сравнение рецептуры с остатками на кухне и ручная корректировка закупки
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsInfoModalOpen(true)}
          className="h-11 px-5 rounded-xl bg-gradient-to-r from-[#F69B4B] to-[#EC7E27] hover:from-[#ef8d39] hover:to-[#df711b] text-white font-semibold text-sm shadow-sm shadow-orange-500/20 transition-all cursor-pointer shrink-0"
        >
          Зафиксировать расчёт
        </button>
      </div>

      {/* Панель выбора заказа и итоговой суммы */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="flex-1 max-w-xl">
          <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
            Выберите заказ для расчёта
          </label>
          <select
            value={selectedOrderId}
            onChange={(e) => handleOrderChange(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-gray-200 bg-[#F8FAFC] text-sm font-medium text-[#1E293B] focus:bg-white focus:outline-none focus:border-[#F28C38]"
          >
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-6">
          <div className="rounded-xl bg-[#FFF6EE] border border-[#F58220]/20 px-5 py-2.5">
            <div className="text-xs text-gray-500">Итоговая сумма закупки</div>
            <div className="text-2xl font-bold text-[#EC7E27]">
              {Math.round(totalCost)} ₽
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="text-sm font-medium text-gray-500 hover:text-[#1E293B] underline cursor-pointer"
          >
            Сбросить правки
          </button>
        </div>
      </div>

      {/* Таблица расчёта закупки */}
      <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 bg-[#F8FAFC] text-xs font-semibold text-gray-400 uppercase tracking-wider">
                <th className="py-3.5 px-5">Ингредиент</th>
                <th className="py-3.5 px-4 text-right">По рецепту</th>
                <th className="py-3.5 px-4 text-right">На складе</th>
                <th className="py-3.5 px-4">Статус</th>
                <th className="py-3.5 px-4 text-right">Докупить (объём)</th>
                <th className="py-3.5 px-4 text-right">Цена (₽ / кг или шт)</th>
                <th className="py-3.5 px-5 text-right">Сумма</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {items.map((item) => {
                const badge = STATUS_BADGE[item.status];
                const factor =
                  item.unit === 'шт' ? item.to_buy_amount : item.to_buy_amount / 1000;
                const rowSum = Math.round(item.price_per_unit * factor);

                return (
                  <tr key={item.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="py-4 px-5 font-semibold text-[#1E293B]">
                      {item.ingredient_name}
                    </td>

                    <td className="py-4 px-4 text-right text-gray-600">
                      {item.required_amount} {item.unit}
                    </td>

                    <td className="py-4 px-4 text-right text-gray-600">
                      {item.stock_amount} {item.unit}
                    </td>

                    <td className="py-4 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          placeholder="0"
                          value={item.to_buy_amount === 0 ? '' : item.to_buy_amount}
                          onChange={(e) => {
                            const raw = e.target.value;
                            handleAmountChange(item.id, raw === '' ? 0 : Number(raw));
                          }}
                          className="w-24 h-9 px-2.5 rounded-lg border border-gray-200 bg-[#F8FAFC] text-right font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
                        />
                        <span className="text-xs text-gray-500 w-5 text-left">
                          {item.unit}
                        </span>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          placeholder="0"
                          value={item.price_per_unit === 0 ? '' : item.price_per_unit}
                          onChange={(e) => {
                            const raw = e.target.value;
                            handlePriceChange(item.id, raw === '' ? 0 : Number(raw));
                          }}
                          className="w-24 h-9 px-2.5 rounded-lg border border-gray-200 bg-[#F8FAFC] text-right font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
                        />
                        <span className="text-xs text-gray-500">₽</span>
                      </div>
                    </td>

                    <td className="py-4 px-5 text-right font-bold text-[#1E293B]">
                      {rowSum} ₽
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Информационная модалка (без автосписания со склада по правилам MVP) */}
      <ConfirmModal
        isOpen={isInfoModalOpen}
        onClose={() => setIsInfoModalOpen(false)}
        onConfirm={() => setIsInfoModalOpen(false)}
        variant="info"
        title="Расчёт закупки готов"
        description={`Итоговая сумма закупки по выбранному заказу: ${Math.round(totalCost)} ₽. В текущей версии складские остатки не списываются автоматически.`}
        confirmText="Понятно"
      />
    </div>
  );
}
