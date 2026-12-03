import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmModal } from '../../../components/ui/ConfirmModal';
import {
  purchasesApi,
  type DeficitStatus,
  type OrderOptionDto,
  type ShoppingItemDto,
  type ShoppingListDto,
} from '../../../services/purchasesApi';

const MOCK_AUTH = import.meta.env.VITE_MOCK_AUTH === 'true';
const EMPTY_LIST: ShoppingListDto = { items: [], total_estimated_cost: 0 };
const priceFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

type ShoppingItemInput = Omit<ShoppingItemDto, 'packs_to_buy' | 'leftover_grams' | 'estimated_cost'>;

const MOCK_ORDERS: OrderOptionDto[] = [
  { id: 'ord-1', label: 'Заказ №101 - Торт «Медовик»' },
  { id: 'ord-2', label: 'Заказ №102 - Паста с курицей, 4 порции' },
];

const MOCK_ITEMS_BY_ORDER: Record<string, ShoppingItemInput[]> = {
  'ord-1': [
    {
      id: 's1',
      ingredient_name: 'Мука пшеничная',
      unit: 'г',
      required_amount: 600,
      stock_amount: 1000,
      to_buy_amount: 0,
      package_weight: 1000,
      purchase_price: 65,
      status: 'in_stock',
    },
    {
      id: 's2',
      ingredient_name: 'Сливки 33%',
      unit: 'мл',
      required_amount: 500,
      stock_amount: 200,
      to_buy_amount: 300,
      package_weight: 1000,
      purchase_price: 480,
      status: 'partial',
    },
    {
      id: 's3',
      ingredient_name: 'Мёд цветочный',
      unit: 'г',
      required_amount: 250,
      stock_amount: 0,
      to_buy_amount: 250,
      package_weight: 1000,
      purchase_price: 620,
      status: 'out_of_stock',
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
      package_weight: 1000,
      purchase_price: 320,
      status: 'partial',
    },
    {
      id: 's5',
      ingredient_name: 'Сливки 10%',
      unit: 'мл',
      required_amount: 400,
      stock_amount: 0,
      to_buy_amount: 400,
      package_weight: 1000,
      purchase_price: 320,
      status: 'out_of_stock',
    },
    {
      id: 's6',
      ingredient_name: 'Сыр российский',
      unit: 'г',
      required_amount: 150,
      stock_amount: 300,
      to_buy_amount: 0,
      package_weight: 1000,
      purchase_price: 450,
      status: 'in_stock',
    },
  ],
};

const STATUS_BADGE: Record<DeficitStatus, { label: string; className: string }> = {
  in_stock: {
    label: 'В наличии',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  partial: {
    label: 'Докупить',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  out_of_stock: {
    label: 'Купить с нуля',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

function estimate(item: ShoppingItemInput): ShoppingItemDto {
  const deficit = Math.round(item.to_buy_amount * 100);
  const packageWeight = Math.round(item.package_weight * 100);
  const packs = packageWeight > 0 ? Math.ceil(deficit / packageWeight) : 0;

  return {
    ...item,
    packs_to_buy: packs,
    leftover_grams: packs > 0 ? (packs * packageWeight - deficit) / 100 : 0,
    estimated_cost: (packs * Math.round(item.purchase_price * 100)) / 100,
  };
}

function shoppingList(items: ShoppingItemDto[]): ShoppingListDto {
  return {
    items,
    total_estimated_cost: items.reduce((sum, item) => sum + item.estimated_cost, 0),
  };
}

export function PurchasesPage() {
  const [orders, setOrders] = useState<OrderOptionDto[]>(MOCK_AUTH ? MOCK_ORDERS : []);
  const [selectedOrderId, setSelectedOrderId] = useState(MOCK_AUTH ? MOCK_ORDERS[0].id : '');
  const [shopping, setShopping] = useState(() =>
    MOCK_AUTH ? shoppingList(MOCK_ITEMS_BY_ORDER[MOCK_ORDERS[0].id].map(estimate)) : EMPTY_LIST
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const shoppingRequest = useRef(0);
  const { items, total_estimated_cost: totalCost } = shopping;

  const loadItemsForOrder = useCallback(async (orderId: string) => {
    setErrorMessage(null);
    if (MOCK_AUTH) {
      setShopping(shoppingList((MOCK_ITEMS_BY_ORDER[orderId] ?? []).map(estimate)));
      return;
    }

    const requestId = ++shoppingRequest.current;
    setShopping(EMPTY_LIST);
    try {
      const result = await purchasesApi.getShoppingListByOrder(orderId);
      if (requestId === shoppingRequest.current) setShopping(result);
    } catch {
      if (requestId === shoppingRequest.current) {
        setErrorMessage('Не удалось загрузить расчёт закупки');
      }
    }
  }, []);

  useEffect(() => {
    if (MOCK_AUTH) return;

    let active = true;
    purchasesApi
      .getOrdersForShopping()
      .then((data) => {
        if (!active) return;
        setOrders(data);
        const firstOrder = data.at(0);
        if (firstOrder) {
          setSelectedOrderId(firstOrder.id);
          void loadItemsForOrder(firstOrder.id);
        }
      })
      .catch(() => {
        if (active) setErrorMessage('Не удалось загрузить заказы');
      });

    return () => {
      active = false;
      shoppingRequest.current += 1;
    };
  }, [loadItemsForOrder]);

  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    void loadItemsForOrder(orderId);
  };

  const updateItem = (id: string, fields: Partial<Pick<ShoppingItemDto, 'to_buy_amount' | 'purchase_price'>>) => {
    setShopping((previous) =>
      shoppingList(previous.items.map((item) =>
        item.id === id ? estimate({ ...item, ...fields }) : item
      ))
    );
  };

  const handleReset = () => {
    if (selectedOrderId) void loadItemsForOrder(selectedOrderId);
  };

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
            {orders.length === 0 && <option value="">Нет новых заказов</option>}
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
              {priceFormat.format(totalCost)} ₽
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

      {errorMessage && <p role="alert" className="mb-4 text-sm text-red-600">{errorMessage}</p>}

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
                <th className="py-3.5 px-4 text-right">Цена за упаковку (₽)</th>
                <th className="py-3.5 px-5 text-right">Сумма</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {items.map((item) => {
                const badge = STATUS_BADGE[item.status];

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
                        {item.status_label ?? badge.label}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          placeholder="0"
                          value={item.to_buy_amount === 0 ? '' : item.to_buy_amount}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateItem(item.id, { to_buy_amount: Math.max(0, Number(raw)) });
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
                          step={0.01}
                          placeholder="0"
                          value={item.purchase_price === 0 ? '' : item.purchase_price}
                          onChange={(e) => {
                            const raw = e.target.value;
                            updateItem(item.id, { purchase_price: Math.max(0, Number(raw)) });
                          }}
                          className="w-24 h-9 px-2.5 rounded-lg border border-gray-200 bg-[#F8FAFC] text-right font-semibold text-[#1E293B] placeholder:text-gray-400 focus:bg-white focus:outline-none focus:border-[#F28C38]"
                        />
                        <span className="text-xs text-gray-500">₽</span>
                      </div>
                    </td>

                    <td className="py-4 px-5 text-right font-bold text-[#1E293B]">
                      {priceFormat.format(item.estimated_cost)} ₽
                      {item.packs_to_buy > 0 && (
                        <div className="text-xs font-normal text-gray-500">
                          Упаковок: {item.packs_to_buy}, остаток: {item.leftover_grams} {item.unit}
                        </div>
                      )}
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
        description={`Итоговая сумма закупки по выбранному заказу: ${priceFormat.format(totalCost)} ₽. В текущей версии складские остатки не списываются автоматически.`}
        confirmText="Понятно"
      />
    </div>
  );
}
