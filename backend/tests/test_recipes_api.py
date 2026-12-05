import json
from decimal import Decimal

import pytest
from django.test import Client
from ninja_jwt.tokens import AccessToken

from apps.accounts.models import User
from apps.catalog.models import Ingredient
from apps.recipes.models import Recipe, RecipeIngredient

pytestmark = pytest.mark.django_db


@pytest.fixture
def test_user() -> User:
    return User.objects.create_user(email="chef_recipes@foodcalc.local", password="Password123!")


@pytest.fixture
def auth_headers(test_user: User) -> dict[str, str]:
    token = AccessToken.for_user(test_user)
    return {"HTTP_AUTHORIZATION": f"Bearer {token}"}


@pytest.fixture
def sample_ingredients(test_user: User) -> dict[str, Ingredient]:
    flour = Ingredient.objects.create(
        owner=test_user,
        name="Мука",
        purchase_price=Decimal("100.00"),
        package_weight=Decimal("1000.00"),  # 0.10 руб/г
        calories=Decimal("340.00"),
        proteins=Decimal("10.00"),
        fats=Decimal("1.00"),
        carbs=Decimal("70.00"),
    )
    sugar = Ingredient.objects.create(
        owner=test_user,
        name="Сахар",
        purchase_price=Decimal("80.00"),
        package_weight=Decimal("1000.00"),  # 0.08 руб/г
        calories=Decimal("400.00"),
        proteins=Decimal("0.00"),
        fats=Decimal("0.00"),
        carbs=Decimal("100.00"),
    )
    return {"flour": flour, "sugar": sugar}


def test_create_recipe_with_items_and_calculations(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
    sample_ingredients: dict[str, Ingredient],
):
    """Проверяем создание рецепта через POST /api/recipes с составом и авторасчетом."""
    flour = sample_ingredients["flour"]
    sugar = sample_ingredients["sugar"]

    payload = {
        "name": "Простой бисквит",
        "instructions": "Смешать и выпекать.",
        "is_semi_finished": True,
        "output_weight": "300.00",
        "safety_margin_percent": "10.00",
        "items": [
            {"ingredient_id": str(flour.id), "amount_grams": "200.00"},  # 20.00 руб
            {"ingredient_id": str(sugar.id), "amount_grams": "100.00"},  # 8.00 руб
        ],
    }

    response = client.post(
        "/api/recipes",
        data=json.dumps(payload),
        content_type="application/json",
        **auth_headers,
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Простой бисквит"
    assert data["base_cost"] == "28.00"
    # с запасом 10%: 28 * 1.1 = 30.80
    assert data["planned_cost"] == "30.80"
    assert data["calculated_weight"] == "300.00"
    assert data["total_weight"] == "300.00"
    assert len(data["items"]) == 2


def test_get_recipe_detail(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
    sample_ingredients: dict[str, Ingredient],
):
    """Проверяем GET /api/recipes/{id}."""
    flour = sample_ingredients["flour"]
    recipe = Recipe.objects.create(
        owner=test_user,
        name="Тесто",
        is_semi_finished=True,
    )
    RecipeIngredient.objects.create(
        recipe=recipe,
        ingredient=flour,
        amount_grams=Decimal("100.00"),
    )

    response = client.get(f"/api/recipes/{recipe.id}", **auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Тесто"
    assert data["base_cost"] == "10.00"
    assert len(data["items"]) == 1
    assert data["items"][0]["ingredient_name"] == "Мука"


def test_recipe_snapshot_endpoint(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
    sample_ingredients: dict[str, Ingredient],
):
    """Проверяем GET /api/recipes/{id}/snapshot для интеграции с заказами."""
    sugar = sample_ingredients["sugar"]
    recipe = Recipe.objects.create(
        owner=test_user,
        name="Карамель",
        output_weight=Decimal("100.00"),
    )
    RecipeIngredient.objects.create(
        recipe=recipe,
        ingredient=sugar,
        amount_grams=Decimal("100.00"),
    )

    response = client.get(f"/api/recipes/{recipe.id}/snapshot", **auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Карамель"
    assert data["base_cost"] == "8.00"
    assert "nutrition_total" in data
    assert "nutrition_per_100g" in data
    assert len(data["items"]) == 1


def test_patch_recipe_items(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
    sample_ingredients: dict[str, Ingredient],
):
    """Проверяем замену состава ингредиентов в рецепте через PATCH."""
    flour = sample_ingredients["flour"]
    sugar = sample_ingredients["sugar"]

    recipe = Recipe.objects.create(owner=test_user, name="Кекс")
    RecipeIngredient.objects.create(recipe=recipe, ingredient=flour, amount_grams=Decimal("100.00"))

    # Заменяем муку на сахар
    payload = {
        "name": "Сладкий кекс",
        "items": [
            {"ingredient_id": str(sugar.id), "amount_grams": "50.00"},
        ],
    }
    response = client.patch(
        f"/api/recipes/{recipe.id}",
        data=json.dumps(payload),
        content_type="application/json",
        **auth_headers,
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Сладкий кекс"
    assert len(data["items"]) == 1
    assert data["items"][0]["ingredient_name"] == "Сахар"
    assert data["base_cost"] == "4.00"


def test_delete_recipe(client: Client, auth_headers: dict[str, str], test_user: User):
    """Проверяем удаление рецепта (204 No Content)."""
    recipe = Recipe.objects.create(owner=test_user, name="На удаление")
    response = client.delete(f"/api/recipes/{recipe.id}", **auth_headers)
    assert response.status_code == 204
    assert not Recipe.objects.filter(id=recipe.id).exists()


def _create_recipe_through_api(client: Client, auth_headers: dict[str, str], **payload) -> dict:
    response = client.post(
        "/api/recipes",
        data={"name": "Рецепт", **payload},
        content_type="application/json",
        **auth_headers,
    )
    assert response.status_code == 201, response.json()
    return response.json()


def test_recipe_item_crud_recalculates_cost_and_nutrition(
    client: Client, auth_headers: dict[str, str], sample_ingredients: dict[str, Ingredient]
) -> None:
    recipe = _create_recipe_through_api(
        client, auth_headers, output_weight="200.00", safety_margin_percent="10.00"
    )
    recipe_url = f"/api/recipes/{recipe['id']}"
    items_url = f"{recipe_url}/items"
    payload = {"ingredient_id": str(sample_ingredients["flour"].id), "amount_grams": "100"}
    response = client.post(items_url, payload, content_type="application/json", **auth_headers)
    assert response.status_code == 201, response.json()
    created = response.json()
    assert created["planned_cost"] == "11.00"
    item_id = created["items"][0]["id"]
    item_url = f"{items_url}/{item_id}"

    assert client.get(item_url).status_code == 401
    response = client.get(item_url, **auth_headers)
    assert response.status_code == 200
    assert response.json()["id"] == item_id
    assert (
        client.post(items_url, payload, content_type="application/json", **auth_headers).status_code
        == 409
    )

    response = client.patch(
        item_url, {"amount_grams": "150.00"}, content_type="application/json", **auth_headers
    )
    assert response.status_code == 200, response.json()
    updated = response.json()
    assert updated["items"][0]["id"] == item_id
    assert updated["planned_cost"] == "16.50"
    assert updated["total_calories"] == "510.00"
    assert updated["total_proteins"] == "15.00"
    assert updated["total_fats"] == "1.50"
    assert updated["total_carbs"] == "105.00"
    assert updated["calories_per_100g"] == "255.00"

    response = client.patch(
        recipe_url, {"output_weight": None}, content_type="application/json", **auth_headers
    )
    assert response.status_code == 200
    assert response.json()["total_weight"] == "150.00"
    assert response.json()["calories_per_100g"] == "340.00"

    response = client.delete(item_url, **auth_headers)
    assert response.status_code == 200
    assert response.json()["items"] == []
    assert response.json()["planned_cost"] == "0.00"
    assert response.json()["total_calories"] == "0.00"
    assert client.get(item_url, **auth_headers).status_code == 404


def test_recipe_item_cannot_be_accessed_through_another_recipe(
    client: Client, auth_headers: dict[str, str], test_user: User
) -> None:
    other_user = User.objects.create_user(email="other-chef@foodcalc.local")
    own_recipe = Recipe.objects.create(owner=test_user, name="Личный рецепт")
    foreign_recipe = Recipe.objects.create(owner=other_user, name="Чужой рецепт")
    foreign_item = RecipeIngredient.objects.create(
        recipe=foreign_recipe,
        ingredient=Ingredient.objects.create(
            owner=other_user, name="Мука", purchase_price=100, package_weight=1000
        ),
        amount_grams=Decimal("100"),
    )
    for recipe in (own_recipe, foreign_recipe):
        url = f"/api/recipes/{recipe.id}/items/{foreign_item.id}"
        assert client.get(url, **auth_headers).status_code == 404
        assert (
            client.patch(
                url, {"amount_grams": "200"}, content_type="application/json", **auth_headers
            ).status_code
            == 404
        )
        assert client.delete(url, **auth_headers).status_code == 404
    foreign_item.refresh_from_db()
    assert foreign_item.amount_grams == 100
    response = client.post(
        f"/api/recipes/{own_recipe.id}/items",
        {"ingredient_id": str(foreign_item.ingredient_id), "amount_grams": "100"},
        content_type="application/json",
        **auth_headers,
    )
    assert response.status_code == 400


def test_nested_recipe_cost_nutrition_and_order_shopping(
    client: Client,
    auth_headers: dict[str, str],
    sample_ingredients: dict[str, Ingredient],
) -> None:
    flour = sample_ingredients["flour"]
    sugar = sample_ingredients["sugar"]
    dough = _create_recipe_through_api(
        client,
        auth_headers,
        name="Тесто",
        is_semi_finished=True,
        output_weight="100.00",
        safety_margin_percent="25",
        items=[{"ingredient_id": str(flour.id), "amount_grams": "200.00"}],
    )
    filling = _create_recipe_through_api(
        client,
        auth_headers,
        name="Начинка",
        is_semi_finished=True,
        items=[
            {"sub_recipe_id": dough["id"], "amount_grams": "50.00"},
            {"ingredient_id": str(sugar.id), "amount_grams": "50.00"},
        ],
    )
    cake = _create_recipe_through_api(
        client,
        auth_headers,
        name="Торт",
        safety_margin_percent="10",
        items=[
            {"sub_recipe_id": filling["id"], "amount_grams": "50.00"},
            {"ingredient_id": str(flour.id), "amount_grams": "50.00"},
        ],
    )

    assert cake["base_cost"] == "12.00"
    assert cake["planned_cost"] == "13.20"
    assert cake["total_calories"] == "440.00"
    assert cake["total_proteins"] == "10.00"
    assert cake["total_fats"] == "1.00"
    assert cake["total_carbs"] == "95.00"
    filling_item = next(item for item in cake["items"] if item["sub_recipe_id"])
    assert filling_item["sub_recipe_id"] == filling["id"]
    assert filling_item["sub_recipe_name"] == "Начинка"
    assert filling_item["ingredient_id"] is None
    assert filling_item["cost"] == "7.00"

    order = client.post(
        "/api/orders",
        data={"customer_name": "Покупатель", "items": [{"recipe_id": cake["id"]}]},
        content_type="application/json",
        **auth_headers,
    )
    assert order.status_code == 201, order.json()
    order_id = order.json()["id"]

    flour.purchase_price = Decimal("200.00")
    flour.save(update_fields=["purchase_price"])
    assert client.get(f"/api/recipes/{cake['id']}", **auth_headers).json()["base_cost"] == "22.00"

    detail = client.get(f"/api/orders/{order_id}", **auth_headers).json()
    assert detail["planned_cost"] == "13.20"
    snapshot = detail["items"][0]["recipe_snapshot"]
    assert {item["ingredient_id"]: item["amount_grams"] for item in snapshot["items"]} == {
        str(flour.id): "100.00",
        str(sugar.id): "25.00",
    }

    shopping = client.post(
        f"/api/orders/{order_id}/shopping-list",
        data={},
        content_type="application/json",
        **auth_headers,
    )
    assert shopping.status_code == 200
    assert {item["ingredient_id"]: item["required_grams"] for item in shopping.json()["items"]} == {
        str(flour.id): "100.00",
        str(sugar.id): "25.00",
    }


def test_patch_recipe_rejects_direct_and_indirect_cycles(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
) -> None:
    first = Recipe.objects.create(owner=test_user, name="Первый", is_semi_finished=True)
    second = Recipe.objects.create(owner=test_user, name="Второй", is_semi_finished=True)
    third = Recipe.objects.create(owner=test_user, name="Третий", is_semi_finished=True)
    RecipeIngredient.objects.create(recipe=first, sub_recipe=second, amount_grams=10)
    RecipeIngredient.objects.create(recipe=second, sub_recipe=third, amount_grams=10)

    for parent in (first, third):
        response = client.patch(
            f"/api/recipes/{parent.id}",
            data={"items": [{"sub_recipe_id": str(first.id), "amount_grams": "10.00"}]},
            content_type="application/json",
            **auth_headers,
        )
        assert response.status_code == 400
        assert "циклы" in response.json()["detail"]

    assert first.recipe_ingredients.get().sub_recipe_id == second.id
    assert not third.recipe_ingredients.exists()


def test_rejects_unavailable_and_conflicting_components(
    client: Client,
    auth_headers: dict[str, str],
    test_user: User,
    sample_ingredients: dict[str, Ingredient],
) -> None:
    other = User.objects.create_user(email="other_component@foodcalc.local")
    private = Recipe.objects.create(owner=other, name="Чужой", is_semi_finished=True)
    dish = Recipe.objects.create(owner=test_user, name="Блюдо")
    component = Recipe.objects.create(owner=test_user, name="Крем", is_semi_finished=True)
    flour_id = str(sample_ingredients["flour"].id)

    for items, status in (
        ([{"amount_grams": "10.00"}], 422),
        (
            [
                {
                    "ingredient_id": flour_id,
                    "sub_recipe_id": str(component.id),
                    "amount_grams": "10.00",
                }
            ],
            422,
        ),
        ([{"sub_recipe_id": str(component.id), "amount_grams": "10.00"}] * 2, 422),
        ([{"sub_recipe_id": str(private.id), "amount_grams": "10.00"}], 400),
        ([{"sub_recipe_id": str(dish.id), "amount_grams": "10.00"}], 400),
    ):
        response = client.post(
            "/api/recipes",
            data={"name": "Новый рецепт", "items": items},
            content_type="application/json",
            **auth_headers,
        )
        assert response.status_code == status

    assert not Recipe.objects.filter(name="Новый рецепт").exists()


def test_recipe_in_use_cannot_be_deleted_or_turned_into_a_dish(
    client: Client, auth_headers: dict[str, str], test_user: User
) -> None:
    child = Recipe.objects.create(owner=test_user, name="Крем", is_semi_finished=True)
    parent = Recipe.objects.create(owner=test_user, name="Торт")
    RecipeIngredient.objects.create(recipe=parent, sub_recipe=child, amount_grams=10)
    url = f"/api/recipes/{child.id}"

    assert client.delete(url, **auth_headers).status_code == 409
    response = client.patch(
        url, data={"is_semi_finished": False}, content_type="application/json", **auth_headers
    )
    assert response.status_code == 400
    assert parent.recipe_ingredients.get().sub_recipe_id == child.id
    child.refresh_from_db()
    assert child.is_semi_finished

    parent.recipe_ingredients.all().delete()
    assert client.delete(url, **auth_headers).status_code == 204
