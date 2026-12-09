"""Импорт системного каталога ингредиентов и рецептов из JSON-файлов приложения.

Команда идемпотентна: повторный запуск не создаёт дубликатов и не меняет
уже загруженные записи. Все изменения выполняются только для строк,
принадлежащих системному пользователю — данные обычных пользователей не трогаются.
"""

from __future__ import annotations

import json
from collections import Counter
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from typing import Any
from uuid import UUID

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction
from django.db.models import RestrictedError

from apps.catalog.models import Ingredient
from apps.recipes.models import Recipe, RecipeIngredient
from core.config import config

User = get_user_model()

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
INGREDIENTS_PATH = DATA_DIR / "ingredients_catalog.json"
RECIPES_PATH = DATA_DIR / "foodista_ru_100_db.json"

TWO_PLACES = Decimal("0.01")


def _to_decimal(value: Any, *, max_digits: int, decimal_places: int = 2) -> Decimal:
    """Преобразует значение из JSON в Decimal и проверяет границы поля модели.

    Бросает ValueError с описанием проблемы — причина попадает в отчёт
    о пропущенных записях.
    """
    if value is None or (isinstance(value, str) and not value.strip()):
        raise ValueError("пустое число")
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError) as error:
        raise ValueError(f"не число: {value!r}") from error
    if not number.is_finite():
        raise ValueError("не конечное число")

    number = number.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    whole = format(number, "f").split(".")[0].lstrip("-")
    if len(whole) > max_digits - decimal_places:
        raise ValueError(f"не помещается в {max_digits} цифр")
    return number


def _load_rows(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        raise CommandError(f"Файл данных не найден: {path}")
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise CommandError(f"Не удалось прочитать {path.name}: {error}") from error
    if not isinstance(rows, list):
        raise CommandError(f"{path.name}: ожидался список записей")
    return rows


class Command(BaseCommand):
    help = (
        "Загружает системный каталог ингредиентов и рецептов "
        "(ingredients_catalog.json, foodista_ru_100_db.json) под системным пользователем"
    )

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--email",
            default=config.SYSTEM_USER_EMAIL,
            help="Email системного владельца шаблонов (по умолчанию: system@foodcalc.local)",
        )
        parser.add_argument(
            "--rollback-manifest",
            help="Путь для сохранения JSON-манифеста отката (ID вставок и снимки обновлений)",
        )
        parser.add_argument(
            "--rollback",
            help="Путь к JSON-манифесту для отката ранее выполненного импорта",
        )

    # ------------------------------------------------------------------
    # Системный пользователь
    # ------------------------------------------------------------------
    def _system_user(self, email: str):
        if email == config.SYSTEM_USER_EMAIL:
            # Штатный путь: менеджер сам создаёт запись и перехватывает гонку.
            user = User.objects.get_system_user()
        else:
            user = User.objects.filter(email=email).first()
            if user is None:
                user = User.objects.create_user(
                    email=email,
                    password=None,
                    is_system=True,
                    is_active=True,
                    is_staff=False,
                )
        if not user.is_system:
            raise CommandError(
                f"Пользователь {email} уже существует и не является системным. "
                "Импорт в чужой аккаунт отменён, данные не изменены."
            )
        return user

    # ------------------------------------------------------------------
    # Ингредиенты
    # ------------------------------------------------------------------
    def _import_ingredients(self, system_user, rows, manifest: dict[str, Any]):
        stats: Counter[str] = Counter()
        skipped: list[tuple[str, str]] = []
        seen: set[str] = set()
        index: dict[str, Ingredient] = {}

        for position, row in enumerate(rows, start=1):
            name = str(row.get("name") or "").strip()
            label = name or f"запись #{position}"
            if not name:
                skipped.append((label, "нет названия"))
                continue
            if len(name) > 255:
                skipped.append((label, "название длиннее 255 символов"))
                continue
            if name in seen:
                skipped.append((label, "дубликат названия в файле"))
                continue
            seen.add(name)

            try:
                values = {
                    "purchase_price": _to_decimal(row.get("purchase_price"), max_digits=10),
                    "package_weight": _to_decimal(row.get("package_weight"), max_digits=10),
                    "stock_amount": _to_decimal(row.get("stock_amount", 0), max_digits=10),
                    "calories": _to_decimal(row.get("calories_per_100g", 0), max_digits=7),
                    "proteins": _to_decimal(row.get("protein_per_100g", 0), max_digits=6),
                    "fats": _to_decimal(row.get("fat_per_100g", 0), max_digits=6),
                    "carbs": _to_decimal(row.get("carbs_per_100g", 0), max_digits=6),
                }
            except ValueError as error:
                skipped.append((label, str(error)))
                continue

            problems = []
            if values["package_weight"] <= 0:
                problems.append("вес упаковки должен быть больше нуля")
            if values["purchase_price"] < 0:
                problems.append("цена закупки не может быть отрицательной")
            if values["stock_amount"] < 0:
                problems.append("остаток на складе не может быть отрицательным")
            for field, title in (
                ("calories", "калорийность"),
                ("proteins", "белки"),
                ("fats", "жиры"),
                ("carbs", "углеводы"),
            ):
                if values[field] < 0:
                    problems.append(f"{title} не может быть отрицательной")
            if problems:
                skipped.append((label, "; ".join(problems)))
                continue

            index[name] = self._upsert_ingredient(system_user, name, values, stats, manifest)

        return stats, skipped, index

    @staticmethod
    def _upsert_ingredient(
        system_user, name, values, stats, manifest: dict[str, Any]
    ) -> Ingredient:
        existing = Ingredient.objects.filter(owner=system_user, name=name).first()
        if existing is None:
            created = Ingredient.objects.create(owner=system_user, name=name, **values)
            manifest["created_ingredient_ids"].append(str(created.id))
            stats["created"] += 1
            return created

        changed = [field for field, value in values.items() if getattr(existing, field) != value]
        if changed:
            manifest["updated_ingredients"].append(
                {
                    "id": str(existing.id),
                    "name": existing.name,
                    "purchase_price": str(existing.purchase_price),
                    "package_weight": str(existing.package_weight),
                    "stock_amount": str(existing.stock_amount),
                    "calories": str(existing.calories),
                    "proteins": str(existing.proteins),
                    "fats": str(existing.fats),
                    "carbs": str(existing.carbs),
                }
            )
            for field in changed:
                setattr(existing, field, values[field])
            existing.save(update_fields=[*changed, "updated_at"])
            stats["updated"] += 1
        else:
            stats["unchanged"] += 1
        return existing

    # ------------------------------------------------------------------
    # Рецепты
    # ------------------------------------------------------------------
    def _import_recipes(self, system_user, rows, ingredient_index, manifest: dict[str, Any]):
        stats: Counter[str] = Counter()
        skipped: list[tuple[str, str]] = []
        seen: set[str] = set()

        for position, row in enumerate(rows, start=1):
            name = str(row.get("name") or "").strip()
            label = name or f"запись #{position}"
            if not name:
                skipped.append((label, "нет названия"))
                continue
            if len(name) > 255:
                skipped.append((label, "название длиннее 255 символов"))
                continue
            if name in seen:
                skipped.append((label, "дубликат названия в файле"))
                continue
            seen.add(name)

            try:
                output_weight = (
                    None
                    if row.get("output_weight") is None
                    else _to_decimal(row.get("output_weight"), max_digits=10)
                )
                safety_margin = _to_decimal(row.get("safety_margin_percent", 0), max_digits=5)
            except ValueError as error:
                skipped.append((label, f"выход или запас: {error}"))
                continue

            if output_weight is not None and output_weight <= 0:
                skipped.append((label, "вес выхода должен быть больше нуля"))
                continue
            if not 0 <= safety_margin <= 100:
                skipped.append((label, "запас на изменение цен вне диапазона 0–100"))
                continue

            raw_items = row.get("ingredients")
            if not isinstance(raw_items, list) or not raw_items:
                skipped.append((label, "нет состава ингредиентов"))
                continue

            items: list[tuple[Ingredient, Decimal]] = []
            problems: list[str] = []
            for item in raw_items:
                if not isinstance(item, dict):
                    problems.append("состав содержит не объект")
                    continue
                item_name = str(item.get("ingredient_name") or "").strip()
                ingredient = ingredient_index.get(item_name)
                if ingredient is None:
                    problems.append(f"нет ингредиента «{item_name}» в каталоге")
                    continue
                try:
                    amount = _to_decimal(item.get("amount_grams"), max_digits=10)
                except ValueError as error:
                    problems.append(f"граммовка «{item_name}»: {error}")
                    continue
                if amount <= 0:
                    problems.append(f"граммовка «{item_name}» должна быть больше нуля")
                    continue
                items.append((ingredient, amount))

            if problems:
                # Состав не загружаем частично — иначе рецепт получится неверным.
                skipped.append((label, "; ".join(problems[:3])))
                continue
            if not items:
                skipped.append((label, "нет валидных ингредиентов"))
                continue

            total = sum((amount for _, amount in items), start=Decimal("0.00"))
            if total <= 0:
                skipped.append((label, "расчёт даёт нулевой выход"))
                continue

            values = {
                "instructions": str(row.get("instructions") or ""),
                "is_semi_finished": bool(row.get("is_semi_finished")),
                "output_weight": output_weight,
                "safety_margin_percent": safety_margin,
            }
            self._upsert_recipe(system_user, name, values, items, stats, manifest)

        return stats, skipped

    @staticmethod
    def _upsert_recipe(system_user, name, values, items, stats, manifest: dict[str, Any]) -> None:
        desired = sorted(
            ((ingredient.id, amount) for ingredient, amount in items),
            key=lambda entry: (str(entry[0]), entry[1]),
        )
        existing = Recipe.objects.filter(owner=system_user, name=name).first()

        if existing is None:
            recipe = Recipe.objects.create(owner=system_user, name=name, **values)
            RecipeIngredient.objects.bulk_create(
                [
                    RecipeIngredient(
                        recipe=recipe, ingredient_id=ingredient_id, amount_grams=amount
                    )
                    for ingredient_id, amount in desired
                ]
            )
            manifest["created_recipe_ids"].append(str(recipe.id))
            stats["created"] += 1
            return

        existing_items = list(existing.recipe_ingredients.all())
        changed = [field for field, value in values.items() if getattr(existing, field) != value]
        current = sorted((entry.ingredient_id, entry.amount_grams) for entry in existing_items)
        items_changed = current != desired

        if not changed and not items_changed:
            stats["unchanged"] += 1
            return

        manifest["updated_recipes"].append(
            {
                "id": str(existing.id),
                "name": existing.name,
                "instructions": existing.instructions,
                "is_semi_finished": existing.is_semi_finished,
                "output_weight": (
                    None if existing.output_weight is None else str(existing.output_weight)
                ),
                "safety_margin_percent": str(existing.safety_margin_percent),
                "items": [
                    {
                        "ingredient_id": (
                            None if entry.ingredient_id is None else str(entry.ingredient_id)
                        ),
                        "sub_recipe_id": (
                            None if entry.sub_recipe_id is None else str(entry.sub_recipe_id)
                        ),
                        "amount_grams": str(entry.amount_grams),
                    }
                    for entry in existing_items
                ],
            }
        )

        if changed:
            for field in changed:
                setattr(existing, field, values[field])
            existing.save(update_fields=[*changed, "updated_at"])
        if items_changed:
            existing.recipe_ingredients.all().delete()
            RecipeIngredient.objects.bulk_create(
                [
                    RecipeIngredient(
                        recipe=existing, ingredient_id=ingredient_id, amount_grams=amount
                    )
                    for ingredient_id, amount in desired
                ]
            )
        stats["updated"] += 1

    # ------------------------------------------------------------------
    # Отчёт
    # ------------------------------------------------------------------
    @staticmethod
    def _report_lines(title: str, stats: Counter, skipped: list[tuple[str, str]]) -> list[str]:
        lines = [
            f"{title}: создано {stats['created']}, обновлено {stats['updated']}, "
            f"без изменений {stats['unchanged']}, пропущено {len(skipped)}"
        ]
        if skipped:
            reasons = Counter(reason for _, reason in skipped)
            for reason, count in reasons.most_common():
                examples = [label for label, item in skipped if item == reason][:3]
                lines.append(f"  x {count}: {reason} (например: {', '.join(examples)})")
        return lines

    # ------------------------------------------------------------------
    # Откат по манифесту
    # ------------------------------------------------------------------
    @staticmethod
    def _load_manifest(path: Path) -> dict[str, Any]:
        if not path.is_file():
            raise CommandError(f"Файл манифеста отката не найден: {path}")
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise CommandError(f"Не удалось прочитать манифест {path}: {error}") from error
        if not isinstance(data, dict) or data.get("version") != 1:
            raise CommandError(f"Некорректный формат манифеста отката: {path}")
        return data

    def _run_rollback(self, manifest_path: Path, email_option: str) -> None:
        manifest = self._load_manifest(manifest_path)
        manifest_email = str(manifest.get("system_email") or "").strip().lower()
        target_email = manifest_email or email_option
        if (
            email_option != config.SYSTEM_USER_EMAIL
            and manifest_email
            and email_option != manifest_email
        ):
            raise CommandError(
                f"Email в манифесте ({manifest_email}) не совпадает с --email ({email_option})"
            )

        system_user = User.objects.filter(email=target_email).first()
        if system_user is None or not system_user.is_system:
            raise CommandError(f"Системный пользователь {target_email} не найден.")

        created_ing_ids = [UUID(raw_id) for raw_id in manifest.get("created_ingredient_ids", [])]
        created_rec_ids = [UUID(raw_id) for raw_id in manifest.get("created_recipe_ids", [])]
        updated_ings = manifest.get("updated_ingredients", [])
        updated_recs = manifest.get("updated_recipes", [])

        with transaction.atomic():
            restored_ings = 0
            for snapshot in updated_ings:
                ingredient = Ingredient.objects.filter(
                    id=UUID(snapshot["id"]), owner=system_user
                ).first()
                if ingredient is None:
                    raise CommandError(
                        f"Не найден системный ингредиент {snapshot['id']} для отката."
                    )
                for field in (
                    "name",
                    "purchase_price",
                    "package_weight",
                    "stock_amount",
                    "calories",
                    "proteins",
                    "fats",
                    "carbs",
                ):
                    setattr(
                        ingredient,
                        field,
                        snapshot[field] if field == "name" else Decimal(snapshot[field]),
                    )
                ingredient.save()
                restored_ings += 1

            restored_recs = 0
            for snapshot in updated_recs:
                recipe = Recipe.objects.filter(id=UUID(snapshot["id"]), owner=system_user).first()
                if recipe is None:
                    raise CommandError(f"Не найден системный рецепт {snapshot['id']} для отката.")
                recipe.name = snapshot["name"]
                recipe.instructions = snapshot["instructions"]
                recipe.is_semi_finished = bool(snapshot["is_semi_finished"])
                recipe.output_weight = (
                    None
                    if snapshot["output_weight"] is None
                    else Decimal(snapshot["output_weight"])
                )
                recipe.safety_margin_percent = Decimal(snapshot["safety_margin_percent"])
                recipe.save()
                recipe.recipe_ingredients.all().delete()
                RecipeIngredient.objects.bulk_create(
                    [
                        RecipeIngredient(
                            recipe=recipe,
                            ingredient_id=(
                                None
                                if item["ingredient_id"] is None
                                else UUID(item["ingredient_id"])
                            ),
                            sub_recipe_id=(
                                None
                                if item["sub_recipe_id"] is None
                                else UUID(item["sub_recipe_id"])
                            ),
                            amount_grams=Decimal(item["amount_grams"]),
                        )
                        for item in snapshot.get("items", [])
                    ]
                )
                restored_recs += 1

            try:
                deleted_recipes = 0
                if created_rec_ids:
                    for recipe in Recipe.objects.filter(id__in=created_rec_ids, owner=system_user):
                        recipe.delete()
                        deleted_recipes += 1

                deleted_ingredients = 0
                if created_ing_ids:
                    for ingredient in Ingredient.objects.filter(
                        id__in=created_ing_ids, owner=system_user
                    ):
                        ingredient.delete()
                        deleted_ingredients += 1
            except (RestrictedError, IntegrityError) as error:
                raise CommandError(
                    f"Не удалось безопасно откатить импорт из-за существующих связей: {error}"
                ) from error

        self.stdout.write(
            self.style.SUCCESS(
                f"Откат выполнен: удалено ингредиентов {deleted_ingredients}, "
                f"рецептов {deleted_recipes}; восстановлено ингредиентов {restored_ings}, "
                f"рецептов {restored_recs}"
            )
        )

    # ------------------------------------------------------------------
    def handle(self, *args, **options) -> None:
        email = str(options.get("email") or "").strip().lower()
        if not email:
            raise CommandError("Укажите --email системного пользователя")

        manifest_arg = options.get("rollback_manifest")
        rollback_arg = options.get("rollback")
        if manifest_arg and rollback_arg:
            raise CommandError("Укажите либо --rollback-manifest, либо --rollback")

        if rollback_arg:
            self._run_rollback(Path(rollback_arg), email)
            return

        ingredient_rows = _load_rows(INGREDIENTS_PATH)
        recipe_rows = _load_rows(RECIPES_PATH)

        system_user = self._system_user(email)
        self.stdout.write(f"Системный пользователь: {system_user.email}")

        manifest: dict[str, Any] = {
            "version": 1,
            "system_email": system_user.email,
            "created_ingredient_ids": [],
            "created_recipe_ids": [],
            "updated_ingredients": [],
            "updated_recipes": [],
        }

        with transaction.atomic():
            ingredient_stats, ingredient_skipped, ingredient_index = self._import_ingredients(
                system_user, ingredient_rows, manifest
            )
            recipe_stats, recipe_skipped = self._import_recipes(
                system_user, recipe_rows, ingredient_index, manifest
            )
            if manifest_arg:
                manifest_path = Path(manifest_arg)
                try:
                    manifest_path.parent.mkdir(parents=True, exist_ok=True)
                    manifest_path.write_text(
                        json.dumps(manifest, ensure_ascii=False, indent=2),
                        encoding="utf-8",
                    )
                except OSError as error:
                    raise CommandError(
                        f"Не удалось записать манифест отката {manifest_path}: {error}"
                    ) from error

        for line in self._report_lines(
            f"Ингредиенты (в файле {len(ingredient_rows)})", ingredient_stats, ingredient_skipped
        ):
            self.stdout.write(line)
        for line in self._report_lines(
            f"Рецепты (в файле {len(recipe_rows)})", recipe_stats, recipe_skipped
        ):
            self.stdout.write(line)

        loaded_ingredients = Ingredient.objects.filter(owner=system_user).count()
        loaded_recipes = Recipe.objects.filter(owner=system_user).count()
        self.stdout.write(
            self.style.SUCCESS(
                f"Итого у системного пользователя: ингредиентов {loaded_ingredients}, "
                f"рецептов {loaded_recipes}"
            )
        )
