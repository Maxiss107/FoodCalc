import json
from decimal import Decimal
from uuid import uuid4

import pytest
from django.test import Client

from apps.accounts.models import User
from apps.accounts.services import get_tokens_for_user
from apps.catalog.models import Ingredient
from apps.orders.models import Order, OrderItem
from apps.recipes.models import Recipe, RecipeIngredient

pytestmark = pytest.mark.django_db


@pytest.fixture
def user() -> User:
    return User.objects.create_user(email="chef_orders@foodcalc.local", password="Password123!")


@pytest.fixture
def other_user() -> User:
    return User.objects.create_user(email="other_orders@foodcalc.local", password="Password123!")


@pytest.fixture
def auth_headers(user: User) -> dict[str, str]:
    tokens = get_tokens_for_user(user)
    return {"HTTP_AUTHORIZATION": f"Bearer {tokens['access']}"}


def _make_recipe(
    owner: User,
    *,
    name: str = "Бисквит",
    purchase_price: str = "100.00",
    package_weight: str = "1000.00",
    amount_grams: str = "200.00",
    safety_margin_percent: str = "10.00",
) -> tuple[Recipe, Ingredient]:
    ingredient = Ingredient.objects.create(
        owner=owner,
        name="Мука",
        purchase_price=Decimal(purchase_price),
        package_weight=Decimal(package_weight),
    )
    recipe = Recipe.objects.create(
        owner=owner,
        name=name,
        safety_margin_percent=Decimal(safety_margin_percent),
    )
    RecipeIngredient.objects.create(
        recipe=recipe,
        ingredient=ingredient,
        amount_grams=Decimal(amount_grams),
    )
    return recipe, ingredient


def _post_order(
    client: Client,
    headers: dict[str, str],
    recipe: Recipe,
    *,
    customer_name: str = "Заказ на торт",
    total_price: str = "100.00",
    weight_grams: str | None = None,
) -> dict:
    item = {"recipe_id": str(recipe.id)}
    if weight_grams is not None:
        item["weight_grams"] = weight_grams
    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": customer_name,
                "total_price": total_price,
                "items": [item],
            }
        ),
        content_type="application/json",
        **headers,
    )
    assert response.status_code == 201
    return response.json()


def test_orders_require_auth(client: Client) -> None:
    assert client.get("/api/orders").status_code == 401
    assert (
        client.post(
            "/api/orders",
            data=json.dumps({"customer_name": "Заказ"}),
            content_type="application/json",
        ).status_code
        == 401
    )
    assert client.get(f"/api/orders/{uuid4()}").status_code == 401


def test_create_order_freezes_recipe_snapshot(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, ingredient = _make_recipe(user)

    order = _post_order(client, auth_headers, recipe)

    assert order["planned_cost"] == "22.00"
    assert order["status"] == "new"
    assert len(order["items"]) == 1
    assert order["items"][0]["recipe_id"] == str(recipe.id)
    assert order["items"][0]["weight_grams"] is None
    assert order["items"][0]["recipe_title_snapshot"] == "Бисквит"
    assert order["items"][0]["unit_cost_snapshot"] == "22.00"

    ingredient.purchase_price = Decimal("400.00")
    ingredient.save()

    response = client.get(f"/api/orders/{order['id']}", **auth_headers)
    assert response.status_code == 200
    detail = response.json()

    assert detail["planned_cost"] == "22.00"
    assert detail["items"][0]["unit_cost_snapshot"] == "22.00"

    snapshot = detail["items"][0]["recipe_snapshot"]
    assert snapshot["name"] == "Бисквит"
    assert snapshot["base_cost"] == "20.00"
    assert snapshot["planned_cost"] == "22.00"
    assert snapshot["items"][0]["purchase_price"] == "100.00"


def test_order_weight_scales_snapshot_and_shopping(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, ingredient = _make_recipe(user)
    recipe.output_weight = Decimal("250.00")
    recipe.save(update_fields=["output_weight"])
    ingredient.calories = Decimal("100.00")
    ingredient.proteins = Decimal("5.00")
    ingredient.fats = Decimal("2.00")
    ingredient.carbs = Decimal("10.00")
    ingredient.save(update_fields=["calories", "proteins", "fats", "carbs"])

    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Торт",
                "items": [{"recipe_id": str(recipe.id), "weight_grams": "625.00"}],
            }
        ),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 201
    order = response.json()
    item = order["items"][0]
    snapshot = item["recipe_snapshot"]
    assert (
        order["planned_cost"] == item["unit_cost_snapshot"] == snapshot["planned_cost"] == "55.00"
    )
    assert item["weight_grams"] == snapshot["total_weight"] == "625.00"
    assert snapshot["base_cost"] == "50.00"
    assert snapshot["items"][0]["amount_grams"] == "500.00"
    assert snapshot["items"][0]["item_cost"] == "50.00"
    assert snapshot["items"][0]["purchase_price"] == "100.00"
    assert snapshot["items"][0]["package_weight"] == "1000.00"
    assert snapshot["nutrition_total"] == {
        "calories": "500.00",
        "proteins": "25.00",
        "fats": "10.00",
        "carbs": "50.00",
    }
    assert snapshot["nutrition_per_100g"]["calories"] == "80.00"

    shopping = client.post(
        f"/api/orders/{order['id']}/shopping-list",
        data=json.dumps({}),
        content_type="application/json",
        **auth_headers,
    )
    assert shopping.status_code == 200
    assert shopping.json()["items"][0]["required_grams"] == "500.00"


@pytest.mark.parametrize(
    ("purchase_price", "package_weight", "recipe_grams", "order_grams", "base", "planned"),
    [
        ("1.50", "100.00", "1.00", "100.00", "1.50", "1.65"),
        ("11.00", "200.00", "3.00", "1.00", "0.06", "0.06"),
    ],
)
def test_weighted_order_rounds_cost_after_scaling(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
    purchase_price: str,
    package_weight: str,
    recipe_grams: str,
    order_grams: str,
    base: str,
    planned: str,
) -> None:
    recipe, _ = _make_recipe(
        user,
        purchase_price=purchase_price,
        package_weight=package_weight,
        amount_grams=recipe_grams,
    )

    order = _post_order(client, auth_headers, recipe, weight_grams=order_grams)

    item = order["items"][0]
    snapshot = item["recipe_snapshot"]
    assert snapshot["base_cost"] == snapshot["items"][0]["item_cost"] == base
    assert (
        order["planned_cost"] == item["unit_cost_snapshot"] == snapshot["planned_cost"] == planned
    )


def test_weighted_order_scales_nested_recipe_before_rounding(
    client: Client, user: User, auth_headers: dict[str, str]
) -> None:
    component, ingredient = _make_recipe(
        user, purchase_price="2.00", package_weight="1.00", amount_grams="1.00"
    )
    ingredient.calories = Decimal("40.00")
    ingredient.save(update_fields=["calories"])
    component.is_semi_finished = True
    component.output_weight = Decimal("2.00")
    component.save(update_fields=["is_semi_finished", "output_weight"])
    recipe = Recipe.objects.create(owner=user, name="Десерт", output_weight=Decimal("1.00"))
    RecipeIngredient.objects.create(
        recipe=recipe, sub_recipe=component, amount_grams=Decimal("0.01")
    )

    order = _post_order(client, auth_headers, recipe, weight_grams="100.00")

    snapshot = order["items"][0]["recipe_snapshot"]
    ingredient_snapshot = snapshot["items"][0]
    assert ingredient_snapshot["ingredient_id"] == str(ingredient.id)
    assert ingredient_snapshot["amount_grams"] == "0.50"
    assert (
        ingredient_snapshot["item_cost"] == snapshot["base_cost"] == order["planned_cost"] == "1.00"
    )
    assert snapshot["nutrition_total"]["calories"] == "0.20"
    assert snapshot["nutrition_per_100g"]["calories"] == "0.20"

    shopping = client.post(
        f"/api/orders/{order['id']}/shopping-list",
        data=json.dumps({}),
        content_type="application/json",
        **auth_headers,
    )
    assert shopping.status_code == 200
    assert shopping.json()["items"][0]["required_grams"] == "0.50"


@pytest.mark.parametrize("weight", ["0", "-1", "10.001"])
def test_order_rejects_invalid_weight(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
    weight: str,
) -> None:
    recipe, _ = _make_recipe(user)
    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Торт",
                "items": [{"recipe_id": str(recipe.id), "weight_grams": weight}],
            }
        ),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 422
    assert not Order.objects.exists()


@pytest.mark.parametrize("items_fields", [{}, {"items": []}], ids=["missing", "empty"])
def test_create_order_requires_recipe(
    client: Client,
    auth_headers: dict[str, str],
    items_fields: dict,
) -> None:
    response = client.post(
        "/api/orders",
        data=json.dumps({"customer_name": "Торт", **items_fields}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 422
    assert not Order.objects.exists()


@pytest.mark.parametrize("total_price", ["100.999", "100000000.00"])
def test_create_order_rejects_invalid_total_price(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
    total_price: str,
) -> None:
    recipe, _ = _make_recipe(user)
    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Торт",
                "total_price": total_price,
                "items": [{"recipe_id": str(recipe.id)}],
            }
        ),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 422
    assert not Order.objects.exists()


def test_create_order_with_unknown_recipe_returns_404(
    client: Client,
    auth_headers: dict[str, str],
) -> None:
    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Заказ",
                "items": [{"recipe_id": str(uuid4())}],
            }
        ),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Рецепт не найден."


def test_create_order_with_foreign_recipe_returns_404(
    client: Client,
    other_user: User,
    auth_headers: dict[str, str],
) -> None:
    foreign_recipe, _ = _make_recipe(other_user, name="Чужой рецепт")

    response = client.post(
        "/api/orders",
        data=json.dumps(
            {
                "customer_name": "Заказ",
                "items": [{"recipe_id": str(foreign_recipe.id)}],
            }
        ),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 404


def test_list_orders_returns_only_own_and_filters_by_status(
    client: Client,
    user: User,
    other_user: User,
    auth_headers: dict[str, str],
) -> None:
    Order.objects.create(owner=user, customer_name="Новый", status=Order.Status.NEW)
    Order.objects.create(owner=user, customer_name="Готовый", status=Order.Status.DONE)
    Order.objects.create(owner=other_user, customer_name="Чужой", status=Order.Status.NEW)

    response = client.get("/api/orders", **auth_headers)
    assert response.status_code == 200
    names = {item["customer_name"] for item in response.json()}
    assert names == {"Новый", "Готовый"}

    response = client.get("/api/orders?status=done", **auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["customer_name"] == "Готовый"


def test_delete_order_removes_its_items(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, _ = _make_recipe(user)
    order = _post_order(client, auth_headers, recipe)
    url = f"/api/orders/{order['id']}"

    response = client.delete(url, **auth_headers)

    assert response.status_code == 204
    assert not response.content
    assert not Order.objects.filter(id=order["id"]).exists()
    assert not OrderItem.objects.filter(order_id=order["id"]).exists()
    assert Recipe.objects.filter(id=recipe.id).exists()
    assert client.delete(url, **auth_headers).status_code == 404


def test_delete_order_requires_ownership(
    client: Client,
    other_user: User,
    auth_headers: dict[str, str],
) -> None:
    order = Order.objects.create(owner=other_user, customer_name="Чужой заказ")
    url = f"/api/orders/{order.id}"

    assert client.delete(url).status_code == 401
    assert client.delete(url, **auth_headers).status_code == 404
    assert Order.objects.filter(id=order.id).exists()


def test_patch_status_from_new_to_done(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    order = Order.objects.create(owner=user, customer_name="Заказ")

    response = client.patch(
        f"/api/orders/{order.id}/status",
        data=json.dumps({"status": "done"}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 200
    assert response.json()["status"] == "done"

    order.refresh_from_db()
    assert order.status == Order.Status.DONE


def test_patch_status_of_foreign_order_returns_404(
    client: Client,
    other_user: User,
    auth_headers: dict[str, str],
) -> None:
    order = Order.objects.create(owner=other_user, customer_name="Чужой заказ")

    response = client.patch(
        f"/api/orders/{order.id}/status",
        data=json.dumps({"status": "done"}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 404


def test_plan_fact_overrun_is_saved(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, _ = _make_recipe(user)
    order = _post_order(client, auth_headers, recipe)

    response = client.post(
        f"/api/orders/{order['id']}/plan-fact",
        data=json.dumps({"actual_cost": "30.00", "actual_time_minutes": 60}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 200
    data = response.json()
    assert data["order_id"] == order["id"]
    assert data["order_price"] == "100.00"
    assert data["planned_cost"] == "22.00"
    assert data["actual_cost"] == "30.00"
    assert data["actual_time_minutes"] == 60
    assert data["cost_deviation"] == "8.00"
    assert data["planned_profit"] == "78.00"
    assert data["actual_profit"] == "70.00"
    assert data["hourly_rate"] == "70.00"

    saved = Order.objects.get(id=order["id"])
    assert saved.actual_cost == Decimal("30.00")
    assert saved.actual_time_minutes == 60

    detail = client.get(f"/api/orders/{order['id']}", **auth_headers).json()
    assert detail["actual_cost"] == "30.00"
    assert detail["actual_time_minutes"] == 60


def test_plan_fact_saving_shows_negative_deviation(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, _ = _make_recipe(user)
    order = _post_order(client, auth_headers, recipe)

    response = client.post(
        f"/api/orders/{order['id']}/plan-fact",
        data=json.dumps({"actual_cost": "10.00", "actual_time_minutes": 120}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 200
    data = response.json()
    assert data["cost_deviation"] == "-12.00"
    assert data["planned_profit"] == "78.00"
    assert data["actual_profit"] == "90.00"
    assert data["hourly_rate"] == "45.00"


def test_plan_fact_without_time_has_no_hourly_rate(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, _ = _make_recipe(user)
    order = _post_order(client, auth_headers, recipe)

    response = client.post(
        f"/api/orders/{order['id']}/plan-fact",
        data=json.dumps({"actual_cost": "22.00", "actual_time_minutes": 0}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 200
    data = response.json()
    assert data["hourly_rate"] is None
    assert data["actual_profit"] == "78.00"


def test_plan_fact_with_negative_cost_returns_422(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
) -> None:
    recipe, _ = _make_recipe(user)
    order = _post_order(client, auth_headers, recipe)

    response = client.post(
        f"/api/orders/{order['id']}/plan-fact",
        data=json.dumps({"actual_cost": "-1.00", "actual_time_minutes": 60}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("minutes", "expected_status"), [(2_147_483_647, 200), (2_147_483_648, 422)]
)
def test_plan_fact_time_fits_database_field(
    client: Client,
    user: User,
    auth_headers: dict[str, str],
    minutes: int,
    expected_status: int,
) -> None:
    order = Order.objects.create(owner=user, customer_name="Торт")

    response = client.post(
        f"/api/orders/{order.id}/plan-fact",
        data=json.dumps({"actual_cost": "10.00", "actual_time_minutes": minutes}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == expected_status


def test_plan_fact_of_foreign_order_returns_404(
    client: Client,
    other_user: User,
    auth_headers: dict[str, str],
) -> None:
    order = Order.objects.create(owner=other_user, customer_name="Чужой заказ")

    response = client.post(
        f"/api/orders/{order.id}/plan-fact",
        data=json.dumps({"actual_cost": "10.00", "actual_time_minutes": 10}),
        content_type="application/json",
        **auth_headers,
    )

    assert response.status_code == 404
