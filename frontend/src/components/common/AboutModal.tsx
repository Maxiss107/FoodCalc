import { X } from 'lucide-react';
import { Modal } from '../ui/Modal';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LICENSES_URL =
  'https://github.com/Maxiss107/FoodCalc/blob/feature/data-leciense/DATA_LICENSES.md';

export function AboutModal({ isOpen, onClose }: AboutModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="lg"
      showCloseButton={false}
    >
      <div className="-m-7 overflow-hidden rounded-[20px]">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-sm font-bold text-emerald-700">
              FC
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                О проекте FoodCalc
              </h2>
              <p className="text-xs text-slate-500">
                Расчёт себестоимости, КБЖУ и закупок
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-gray-100 hover:text-slate-700"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-[13px] leading-5 text-slate-700">
            FoodCalc помогает рассчитывать себестоимость и пищевую ценность
            блюд и многоуровневых полуфабрикатов, вести заказы и формировать
            списки закупок.
          </p>

          <div>
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Источники данных и лицензии
            </h3>

            <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[13px] font-semibold text-slate-900">
                  Системный каталог ингредиентов
                </h4>
                <span className="rounded-md bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">
                  ODbL 1.0 / DbCL 1.0
                </span>
              </div>
              <p className="text-xs leading-[18px] text-slate-600">
                Содержит данные Open Food Facts, доступные по лицензии Open
                Database License (ODbL 1.0). Значения КБЖУ агрегированы по
                категориям, переведены на русский язык и дополнены.
                Производный каталог также распространяется по ODbL 1.0.
              </p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium">
                <a
                  href="https://world.openfoodfacts.org/data"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-800 hover:underline"
                >
                  Open Food Facts ↗
                </a>
                <a
                  href={LICENSES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-800 hover:underline"
                >
                  DATA_LICENSES.md ↗
                </a>
              </div>
            </section>

            <section className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[13px] font-semibold text-slate-900">
                  Системные рецепты
                </h4>
                <span className="rounded-md bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800">
                  CC BY 4.0
                </span>
              </div>
              <p className="text-xs leading-[18px] text-slate-600">
                Основаны на материалах Foodista. Оригинальные рецепты
                переведены на русский язык и адаптированы: ингредиенты
                сопоставлены с системным каталогом, объёмные и имперские меры
                пересчитаны в граммы. Ссылки на оригиналы сохранены в данных.
              </p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium">
                <a
                  href="https://www.foodista.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-800 hover:underline"
                >
                  Foodista ↗
                </a>
                <a
                  href="https://creativecommons.org/licenses/by/4.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-800 hover:underline"
                >
                  Лицензия CC BY 4.0 ↗
                </a>
              </div>
            </section>
          </div>

          <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-[10px] leading-[15px] text-slate-500">
            Указанные лицензии относятся только к предзагруженным системным
            справочникам. Личные ингредиенты, рецепты и заказы пользователей,
            а также исходный код и интерфейс FoodCalc под действие ODbL 1.0 и
            CC BY 4.0 не подпадают.
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3">
          <a
            href="https://github.com/Maxiss107/FoodCalc"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-slate-500 transition hover:text-slate-800 hover:underline"
          >
            GitHub проекта
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
          >
            Понятно
          </button>
        </div>
      </div>
    </Modal>
  );
}
