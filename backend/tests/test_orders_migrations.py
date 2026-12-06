from decimal import Decimal
from uuid import uuid4

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

ORDERS_INITIAL = ("orders", "0001_initial")
ORDERS_ORIGINAL_LATEST = ("orders", "0003_orderitem_weight_grams")
RECIPES_INITIAL = ("recipes", "0001_initial")

pytestmark = pytest.mark.django_db(transaction=True)


def _migrate_orders(*targets, use_replacements=True):
    executor = MigrationExecutor(connection)
    if not use_replacements:
        executor.loader.replace_migrations = False
        executor.loader.build_graph()
    targets = list(targets) or executor.loader.graph.leaf_nodes()
    executor.migrate(targets)
    return executor.loader.project_state(targets).apps


@pytest.fixture
def migrate_orders():
    try:
        yield _migrate_orders
    finally:
        _migrate_orders()


def _make_order_with_available_recipes(apps):
    User = apps.get_model("accounts", "User")
    Order = apps.get_model("orders", "Order")
    Recipe = apps.get_model("recipes", "Recipe")
    owner = User.objects.create(email="owner@example.com")
    system = User.objects.create(email="system@example.com", is_system=True)
    other = User.objects.create(email="other@example.com")
    order = Order.objects.create(owner=owner, customer_name="Клиент")
    own_recipe = Recipe.objects.create(owner=owner, name="Свой рецепт")
    system_recipe = Recipe.objects.create(owner=system, name="Шаблон")
    foreign_recipe = Recipe.objects.create(owner=other, name="Чужой рецепт")
    return order, own_recipe, system_recipe, foreign_recipe


def test_orders_upgrade_preserves_legacy_recipe_uuid(migrate_orders):
    apps = migrate_orders(ORDERS_INITIAL, RECIPES_INITIAL)
    order, own_recipe, system_recipe, foreign_recipe = _make_order_with_available_recipes(apps)
    OrderItem = apps.get_model("orders", "OrderItem")
    recipe_ids = [own_recipe.pk, system_recipe.pk, foreign_recipe.pk, uuid4(), None]
    legacy_items = [
        OrderItem.objects.create(
            order=order,
            recipe_id=recipe_id,
            recipe_title_snapshot="Историческое название",
            unit_cost_snapshot=Decimal("12.34"),
            recipe_snapshot={"title": "Историческое название"},
        )
        for recipe_id in recipe_ids
    ]

    apps = migrate_orders()

    OrderItem = apps.get_model("orders", "OrderItem")
    items = OrderItem.objects.in_bulk(item.pk for item in legacy_items)
    expected = [own_recipe.pk, system_recipe.pk, None, None, None]
    assert [items[item.pk].recipe_id for item in legacy_items] == expected
    for item in items.values():
        assert item.recipe_title_snapshot == "Историческое название"
        assert item.unit_cost_snapshot == Decimal("12.34")
        assert item.recipe_snapshot == {"title": "Историческое название"}

    apps = migrate_orders(ORDERS_INITIAL, RECIPES_INITIAL)

    legacy_ids = apps.get_model("orders", "OrderItem").objects.in_bulk(items)
    assert [legacy_ids[item.pk].recipe_id for item in legacy_items] == expected


def test_orders_upgrade_recovers_recipe_id_from_snapshot(migrate_orders):
    migrate_orders(ORDERS_INITIAL, RECIPES_INITIAL)
    apps = migrate_orders(ORDERS_ORIGINAL_LATEST, use_replacements=False)
    order, own_recipe, system_recipe, foreign_recipe = _make_order_with_available_recipes(apps)
    OrderItem = apps.get_model("orders", "OrderItem")
    snapshots = [
        ({"recipe_id": str(own_recipe.pk)}, None, own_recipe.pk),
        ({"recipe_id": str(system_recipe.pk)}, None, system_recipe.pk),
        ({"recipe_id": str(system_recipe.pk)}, own_recipe.pk, own_recipe.pk),
        ({"recipe_id": str(foreign_recipe.pk)}, None, None),
        ({"recipe_id": str(uuid4())}, None, None),
        ({"recipe_id": "invalid"}, None, None),
        ({}, None, None),
        ([], None, None),
    ]
    item_ids = [
        OrderItem.objects.create(
            order=order,
            recipe_id=current_recipe_id,
            recipe_snapshot=snapshot,
        ).pk
        for snapshot, current_recipe_id, _ in snapshots
    ]

    apps = migrate_orders()

    items = apps.get_model("orders", "OrderItem").objects.in_bulk(item_ids)
    for item_id, (snapshot, _, expected_recipe_id) in zip(item_ids, snapshots, strict=True):
        assert items[item_id].recipe_id == expected_recipe_id
        assert items[item_id].recipe_snapshot == snapshot


def test_orders_recovery_keeps_recipe_link_written_during_migration(migrate_orders):
    migrate_orders(ORDERS_INITIAL, RECIPES_INITIAL)
    apps = migrate_orders(ORDERS_ORIGINAL_LATEST, use_replacements=False)
    order, own_recipe, system_recipe, _ = _make_order_with_available_recipes(apps)
    OrderItem = apps.get_model("orders", "OrderItem")
    item = OrderItem.objects.create(
        order=order, recipe_snapshot={"recipe_id": str(system_recipe.pk)}
    )

    def fill_recipe_link_before_bulk_update(execute, sql, params, many, context):
        if sql.startswith('UPDATE "orders_orderitem"') and "CASE WHEN" in sql:
            OrderItem.objects.filter(pk=item.pk).update(recipe_id=own_recipe.pk)
        return execute(sql, params, many, context)

    with connection.execute_wrapper(fill_recipe_link_before_bulk_update):
        apps = migrate_orders()

    assert apps.get_model("orders", "OrderItem").objects.get(pk=item.pk).recipe_id == own_recipe.pk
