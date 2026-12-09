<div align="center">

<img src="docs/assets/logo.png" alt="FoodCalc" width="320" />

<br />
<br />

**Многофункциональный веб-сервис для автоматизации расчётов крафтового производства еды**

<br />

<p align="center">
  <a href="https://web04-mmcs.sfedu.ru">
    <img src="https://img.shields.io/badge/Сайт-Открыть%20FoodCalc-EE7B30?style=flat-square&labelColor=141B29" alt="Открыть сайт" />
  </a>
  <a href="https://github.com/Maxiss107/FoodCalc/actions">
    <img src="https://img.shields.io/github/actions/workflow/status/Maxiss107/FoodCalc/ci.yml?branch=main&style=flat-square&label=CI&labelColor=24292f&color=EE7B30" alt="CI" />
  </a>
  <a href="https://github.com/Maxiss107/FoodCalc/commits/main">
    <img src="https://img.shields.io/github/commit-activity/t/Maxiss107/FoodCalc?style=flat-square&label=commits&labelColor=24292f&color=EE7B30" alt="Commits" />
  </a>
  <a href="https://github.com/Maxiss107/FoodCalc/commits/main">
    <img src="https://img.shields.io/github/last-commit/Maxiss107/FoodCalc?style=flat-square&label=last%20commit&labelColor=24292f&color=EE7B30" alt="Last Commit" />
  </a>
</p>

<p align="center">
  <img src="https://skillicons.dev/icons?i=py,django,postgres,react,ts,vite,tailwind" alt="Tech Stack" height="40" />
</p>

</div>

---

## Содержание

- [Идея и тип проекта](#идея-и-тип-проекта)
- [Цель и задачи](#цель-и-задачи)
- [Сценарий работы](#сценарий-работы)
- [Структурные части и технологии](#структурные-части-и-технологии)
- [Макет дизайна](#макет-дизайна)
- [Запуск и проверка](#запуск-и-проверка)
- [Источники данных](#источники-данных)
- [Участники](#участники)

## Идея и тип проекта

**Тип проекта:** клиент-серверное веб-приложение.  
**Запущенный сайт:** [Открыть FoodCalc](https://web04-mmcs.sfedu.ru)

**FoodCalc** — веб-сервис для мастеров крафтового производства еды на заказ (домашние кондитеры и пекари, частный кейтеринг и фуршетные мастера, изготовители ремесленных полуфабрикатов). Сервис объединяет расчёт себестоимости, прибыли и КБЖУ с ведением технологических карт, сборкой составных рецептур, канбан-учётом заказов и формированием списков закупок, помогая мастеру не работать себе в убыток и экономить время на ручных подсчётах.

## Цель и задачи

**Цель:** создать единый веб-сервис, связывающий экономику рецептов (себестоимость, прибыль, КБЖУ) с технологическими картами, заказами и закупками.

**Основные задачи:**
1. **Пользовательский интерфейс:** проектирование и разработка всех экранов веб-приложения.
2. **Каталог, склад и база готовых шаблонов:** учёт ингредиентов, переиспользуемых полуфабрикатов и рецептов с отслеживанием текущих остатков на кухне.
3. **Конструктор составных рецептур и авторасчёт:** многоуровневая сборка блюд (кремы, начинки, основы) с автоматическим пересчётом себестоимости и КБЖУ на порцию и 100 г.
4. **Автоматизация списка закупок под заказы:** сводный расчёт продуктов под несколько заказов сразу — что есть в наличии и что нужно докупить с учётом фасовки.
5. **Канбан-доска заказов и план-факт анализ:** ведение заказов по статусам (`Новый` → `Закуплено` → `В работе` → `Готово`) и расчёт реальной прибыли и стоимости часа работы.

---
## Сценарий работы

<p align="center">
  <img src="https://img.shields.io/badge/1-Каталог-EE7B30?style=flat-square&labelColor=141B29" alt="1. Каталог" />
  &nbsp;→&nbsp;
  <img src="https://img.shields.io/badge/2-Конструктор%20рецептов-EE7B30?style=flat-square&labelColor=141B29" alt="2. Конструктор рецептов" />
  &nbsp;→&nbsp;
  <img src="https://img.shields.io/badge/3-Канбан%20заказов-EE7B30?style=flat-square&labelColor=141B29" alt="3. Канбан заказов" />
  &nbsp;→&nbsp;
  <img src="https://img.shields.io/badge/4-Закупки%20и%20План--Факт-EE7B30?style=flat-square&labelColor=141B29" alt="4. Закупки и План-Факт" />
</p>

1. Мастер использует предзагруженный системный справочник ингредиентов и рецептов или добавляет собственные позиции с ценой и КБЖУ.
2. В конструкторе собирает техкарты блюд и переиспользуемых полуфабрикатов — себестоимость, прибыль и КБЖУ пересчитываются автоматически.
3. На канбан-доске создаёт заказы, масштабирует раскладку под нужный вес и ведёт их по статусам от `Новый` до `Готово`.
4. В разделе закупок получает сводный список продуктов по выбранным заказам, а после выполнения фиксирует фактические затраты в план-факт анализе.

## Структурные части и технологии

### 1. Интерфейс (Frontend)
- **TypeScript** — строгая типизация для повышения надёжности кода.
- **React 19 & React Router 7** — компонентная архитектура и навигация приложения.
- **Vite** — быстрая сборка и среда разработки.
- **Tailwind CSS 4 & Lucide React** — адаптивный современный интерфейс и иконки.

### 2. Главный сервер (Backend Core)
- **Python, Django & Django Ninja** — ORM, бизнес-логика и типизированный REST API на базе Pydantic.
- **JWT (`django-ninja-jwt`)** — аутентификация и авторизация пользователей.
- **PostgreSQL** — хранение каталога ингредиентов, многоуровневых рецептов-полуфабрикатов и заказов.
- **Pytest & Ruff** — автоматическое тестирование и проверка качества кода в CI.


<details>
<summary><b>Структура репозитория и модули</b></summary>
<br />

```text
FoodCalc/
├── .github/workflows/ci.yml  # Автоматические проверки (pytest + ruff)
├── backend/
│   ├── core/                 # Конфигурация, CoreModel / OwnedModel, корневой API
│   ├── apps/
│   │   ├── accounts/         # Кастомный User (email + JWT) → /api/auth
│   │   ├── catalog/          # Ингредиенты, фикстуры, load_initial_data → /api/catalog
│   │   ├── recipes/          # Составные рецепты, полуфабрикаты, КБЖУ → /api/recipes
│   │   └── orders/           # Заказы, план-факт, список закупок → /api/orders
│   └── tests/                # Автотесты (pytest-django)
├── frontend/
│   └── src/
│       ├── features/         # Экраны и бизнес-модули
│       └── services/         # Клиенты REST API
├── docs/
│   └── assets/
│       └── logo.png          # Логотип проекта для README
├── deploy/                   # Конфигурация деплоя
├── .env.example              # Пример переменных окружения
├── DATA_LICENSES.md          # Лицензии источников данных
└── docker-compose.yml
```

</details>

## Макет дизайна

[Открыть макеты в Figma](https://www.figma.com/design/nCIOiWccFsiUwojVmCv6ge/Untitled?node-id=0-1&p=f&t=dqBxGGg5DLccaLZc-0)

## Запуск и проверка

Сервис развёрнут и доступен онлайн: **[Открыть FoodCalc](https://web04-mmcs.sfedu.ru)**.

```bash
# 1. Клонировать репозиторий и настроить .env (доступы к PostgreSQL)
git clone [https://github.com/Maxiss107/FoodCalc.git](https://github.com/Maxiss107/FoodCalc.git) && cd FoodCalc
cp .env.example .env

# 2. Запустить Backend (Swagger: [http://127.0.0.1:8000/api/docs](http://127.0.0.1:8000/api/docs))
cd backend
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py load_initial_data
python manage.py seed_system_data
python manage.py runserver

# 3. В отдельном терминале запустить Frontend (http://localhost:5173)
cd frontend && npm install && npm run dev
```

<details>
<summary><b>Проверка качества и тесты (backend, запуск из папки <code>backend</code>)</b></summary>
<br />

```bash
ruff check .
ruff format --check .
python -m pytest --no-header -v
```

</details>


## Источники данных

Системный каталог ингредиентов основан на данных [Open Food Facts](https://world.openfoodfacts.org/data) (ODbL 1.0 / DbCL 1.0), а системные рецепты — на материалах Foodista ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), перевод и адаптация). Подробности см. в [DATA_LICENSES.md](./DATA_LICENSES.md).

## Участники

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/Maxiss107">
        <img src="https://github.com/Maxiss107.png?size=80" width="60" alt="Maxiss107" /><br />
        <sub><b>Володин Максим</b></sub>
      </a><br />
      <sub>Team Lead / Backend</sub>
    </td>
    <td align="center">
      <a href="https://github.com/Bazzirovan">
        <img src="https://github.com/Bazzirovan.png?size=80" width="60" alt="Bazzirovan" /><br />
        <sub><b>Цопа Сергей</b></sub>
      </a><br />
      <sub>Backend / DevOps</sub>
    </td>
    <td align="center">
      <a href="https://github.com/YuraYezhov">
        <img src="https://github.com/YuraYezhov.png?size=80" width="60" alt="YuraYezhov" /><br />
        <sub><b>Сухова Кира</b></sub>
      </a><br />
      <sub>Backend</sub>
    </td>
    <td align="center">
      <a href="https://github.com/Tim0111">
        <img src="https://github.com/Tim0111.png?size=80" width="60" alt="Tim0111" /><br />
        <sub><b>Гасанбеков Тимур</b></sub>
      </a><br />
      <sub>Backend</sub>
    </td>
    <td align="center">
      <a href="https://github.com/Borus-V-I">
        <img src="https://github.com/Borus-V-I.png?size=80" width="60" alt="Borus-V-I" /><br />
        <sub><b>Борус Вячеслав</b></sub>
      </a><br />
      <sub>Frontend</sub>
    </td>
    <td align="center">
      <a href="https://github.com/SkibaGleb">
        <img src="https://github.com/SkibaGleb.png?size=80" width="60" alt="SkibaGleb" /><br />
        <sub><b>Скиба Глеб</b></sub>
      </a><br />
      <sub>Frontend</sub>
    </td>
    <td align="center">
      <a href="https://github.com/AllonWit">
        <img src="https://github.com/AllonWit.png?size=80" width="60" alt="AllonWit" /><br />
        <sub><b>Цапенко Андрей</b></sub>
      </a><br />
      <sub>UI/UX Design</sub>
    </td>
  </tr>
</table>
