"""Проверки команды seed_system_data: полный импорт, идемпотентность,
невмешательство в данные пользователей и доступность каталога через API."""

import io
import json
from decimal import Decimal
from pathlib import Path

import pytest
from django.core.management import call_command
from django.test import Client

from apps.accounts.models import User
from apps.accounts.services import get_tokens_for_user
from apps.catalog.management.commands.seed_system_data import RECIPES_PATH
from apps.catalog.models import Ingredient
from apps.recipes.models import Recipe, RecipeIngredient

pytestmark = pytest.mark.django_db

INGREDIENTS_IN_FILE = 148
RECIPES_IN_FILE = 100


def _seed() -> str:
    buffer = io.StringIO()
    call_command("seed_system_data", stdout=buffer)
    return buffer.getvalue()


def test_seed_imports_full_catalog_and_is_idempotent() -> None:
    """Повторный запуск не создаёт дубликатов и не меняет загруженное."""
    first = _seed()

    assert f"создано {INGREDIENTS_IN_FILE}" in first
    assert f"создано {RECIPES_IN_FILE}" in first
    assert "пропущено 0" in first
    assert Ingredient.objects.filter(owner__is_system=True).count() == INGREDIENTS_IN_FILE
    assert Recipe.objects.filter(owner__is_system=True).count() == RECIPES_IN_FILE

    second = _seed()

    assert f"создано 0, обновлено 0, без изменений {INGREDIENTS_IN_FILE}, пропущено 0" in second
    assert f"создано 0, обновлено 0, без изменений {RECIPES_IN_FILE}, пропущено 0" in second
    assert Ingredient.objects.filter(owner__is_system=True).count() == INGREDIENTS_IN_FILE
    assert Recipe.objects.filter(owner__is_system=True).count() == RECIPES_IN_FILE


def test_seed_leaves_regular_user_data_untouched() -> None:
    """Повторный импорт не изменяет личные записи обычного пользователя."""
    _seed()
    user = User.objects.create_user(email="keeper@foodcalc.local", password="Password123!")
    personal = Ingredient.objects.create(
        owner=user,
        name="Личный продукт",
        purchase_price=Decimal("42.00"),
        package_weight=Decimal("500.00"),
    )

    _seed()

    personal.refresh_from_db()
    assert personal.name == "Личный продукт"
    assert personal.purchase_price == Decimal("42.00")
    assert personal.owner_id == user.id
    assert Ingredient.objects.filter(owner=user).count() == 1


def test_seeded_catalog_visible_to_regular_user() -> None:
    """Обычный пользователь видит системный каталог и рецепты."""
    _seed()
    user = User.objects.create_user(email="viewer@foodcalc.local", password="Password123!")
    tokens = get_tokens_for_user(user)
    headers = {"HTTP_AUTHORIZATION": f"Bearer {tokens['access']}"}
    client = Client()

    response = client.get("/api/catalog/ingredients", **headers)
    assert response.status_code == 200
    names = {item["name"] for item in response.json()}
    assert len(names) == INGREDIENTS_IN_FILE
    assert "Мука пшеничная в/с" in names

    response = client.get("/api/recipes", **headers)
    assert response.status_code == 200
    recipes = response.json()
    assert len(recipes) == RECIPES_IN_FILE
    assert all(item["is_system_template"] is True for item in recipes)

    copy_response = client.post(f"/api/recipes/{recipes[0]['id']}/copy", **headers)
    assert copy_response.status_code == 201
    assert copy_response.json()["is_system_template"] is False


def test_weighted_order_with_seeded_recipe() -> None:
    """Заказ 500 г на системный рецепт считается и замораживает снимок."""
    _seed()
    user = User.objects.create_user(email="chef@foodcalc.local", password="Password123!")
    tokens = get_tokens_for_user(user)
    headers = {"HTTP_AUTHORIZATION": f"Bearer {tokens['access']}"}
    client = Client()

    recipe = (
        Recipe.objects.filter(owner__is_system=True, is_semi_finished=False)
        .order_by("name")
        .first()
    )
    assert recipe is not None

    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Проверочный заказ",
                "total_price": "0.00",
                "items": [{"recipe_id": str(recipe.id), "weight_grams": "500.00"}],
            }
        ),
        content_type="application/json",
        **headers,
    )

    assert response.status_code == 201
    item = response.json()["items"][0]
    snapshot = item["recipe_snapshot"]
    assert item["weight_grams"] == "500.00"
    assert snapshot["total_weight"] == "500.00"
    assert Decimal(snapshot["planned_cost"]) > 0
    assert snapshot["name"] == recipe.name


def test_seed_after_initial_16_4_is_idempotent_and_safe_rollback(tmp_path: Path) -> None:
    """После базового каталога 16/4 импорт только добавляет 148/100 и откатывается по точным ID."""
    call_command("load_initial_data", stdout=io.StringIO())
    base_ing_ids = set(
        Ingredient.objects.filter(owner__is_system=True).values_list("id", flat=True)
    )
    base_rec_ids = set(Recipe.objects.filter(owner__is_system=True).values_list("id", flat=True))
    assert len(base_ing_ids) == 16
    assert len(base_rec_ids) == 4

    manifest_path = tmp_path / "seed_manifest.json"
    buf1 = io.StringIO()
    call_command("seed_system_data", rollback_manifest=str(manifest_path), stdout=buf1)
    first_out = buf1.getvalue()

    assert f"создано {INGREDIENTS_IN_FILE}, обновлено 0, без изменений 0, пропущено 0" in first_out
    assert f"создано {RECIPES_IN_FILE}, обновлено 0, без изменений 0, пропущено 0" in first_out
    assert Ingredient.objects.filter(owner__is_system=True).count() == 16 + INGREDIENTS_IN_FILE
    assert Recipe.objects.filter(owner__is_system=True).count() == 4 + RECIPES_IN_FILE

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert len(set(manifest["created_ingredient_ids"])) == INGREDIENTS_IN_FILE
    assert len(set(manifest["created_recipe_ids"])) == RECIPES_IN_FILE
    assert manifest["updated_ingredients"] == []
    assert manifest["updated_recipes"] == []

    second_out = _seed()
    assert f"создано 0, обновлено 0, без изменений {INGREDIENTS_IN_FILE}, пропущено 0" in second_out
    assert f"создано 0, обновлено 0, без изменений {RECIPES_IN_FILE}, пропущено 0" in second_out
    assert Ingredient.objects.filter(owner__is_system=True).count() == 16 + INGREDIENTS_IN_FILE
    assert Recipe.objects.filter(owner__is_system=True).count() == 4 + RECIPES_IN_FILE

    user = User.objects.create_user(email="baker@example.com", password="Password123!")
    tokens = get_tokens_for_user(user)
    headers = {"HTTP_AUTHORIZATION": f"Bearer {tokens['access']}"}
    client = Client()

    recipes_resp = client.get("/api/recipes", **headers)
    assert recipes_resp.status_code == 200
    new_sys_recipes = [
        r for r in recipes_resp.json() if r["id"] not in {str(x) for x in base_rec_ids}
    ]
    assert len(new_sys_recipes) == RECIPES_IN_FILE
    target = new_sys_recipes[0]
    assert target["is_system_template"] is True

    copy_resp = client.post(f"/api/recipes/{target['id']}/copy", **headers)
    assert copy_resp.status_code == 201
    assert copy_resp.json()["is_system_template"] is False

    order_resp = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Проверка каталога",
                "total_price": "0.00",
                "items": [{"recipe_id": target["id"], "weight_grams": "500.00"}],
            }
        ),
        content_type="application/json",
        **headers,
    )
    assert order_resp.status_code == 201
    order_item = order_resp.json()["items"][0]
    assert order_item["weight_grams"] == "500.00"
    assert order_item["recipe_snapshot"]["total_weight"] == "500.00"
    assert Decimal(order_item["recipe_snapshot"]["planned_cost"]) > 0

    rb_buf = io.StringIO()
    call_command("seed_system_data", rollback=str(manifest_path), stdout=rb_buf)
    assert (
        f"удалено ингредиентов {INGREDIENTS_IN_FILE}, рецептов {RECIPES_IN_FILE}"
        in rb_buf.getvalue()
    )
    assert (
        set(Ingredient.objects.filter(owner__is_system=True).values_list("id", flat=True))
        == base_ing_ids
    )
    assert (
        set(Recipe.objects.filter(owner__is_system=True).values_list("id", flat=True))
        == base_rec_ids
    )
    assert Recipe.objects.filter(owner=user).count() == 1


def test_seed_rollback_restores_updated_records_and_links(tmp_path: Path) -> None:
    """Откат восстанавливает исходные поля и состав обновлённых системных записей."""
    system_user = User.objects.get_system_user()
    first_recipe_name = json.loads(RECIPES_PATH.read_text(encoding="utf-8"))[0]["name"].strip()

    flour = Ingredient.objects.create(
        owner=system_user,
        name="Мука пшеничная в/с",
        purchase_price=Decimal("999.00"),
        package_weight=Decimal("1000.00"),
    )
    custom_ing = Ingredient.objects.create(
        owner=system_user,
        name="Особый базовый компонент",
        purchase_price=Decimal("111.00"),
        package_weight=Decimal("500.00"),
    )
    existing_recipe = Recipe.objects.create(
        owner=system_user,
        name=first_recipe_name,
        instructions="Старые инструкции",
        is_semi_finished=False,
        output_weight=Decimal("777.00"),
        safety_margin_percent=Decimal("12.00"),
    )
    RecipeIngredient.objects.create(
        recipe=existing_recipe,
        ingredient=custom_ing,
        amount_grams=Decimal("250.00"),
    )

    manifest_path = tmp_path / "update_manifest.json"
    buf = io.StringIO()
    call_command("seed_system_data", rollback_manifest=str(manifest_path), stdout=buf)
    out = buf.getvalue()
    assert f"создано {INGREDIENTS_IN_FILE - 1}, обновлено 1" in out
    assert f"создано {RECIPES_IN_FILE - 1}, обновлено 1" in out

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert len(manifest["updated_ingredients"]) == 1
    assert len(manifest["updated_recipes"]) == 1

    call_command("seed_system_data", rollback=str(manifest_path), stdout=io.StringIO())

    flour.refresh_from_db()
    assert flour.purchase_price == Decimal("999.00")
    existing_recipe.refresh_from_db()
    assert existing_recipe.instructions == "Старые инструкции"
    assert existing_recipe.output_weight == Decimal("777.00")
    assert existing_recipe.safety_margin_percent == Decimal("12.00")
    links = list(existing_recipe.recipe_ingredients.values_list("ingredient_id", "amount_grams"))
    assert links == [(custom_ing.id, Decimal("250.00"))]
    assert Ingredient.objects.filter(owner=system_user).count() == 2
    assert Recipe.objects.filter(owner=system_user).count() == 1
