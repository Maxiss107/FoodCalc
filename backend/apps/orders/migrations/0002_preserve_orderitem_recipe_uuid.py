from decimal import Decimal

import django.db.models.deletion
from django.core.validators import MinValueValidator
from django.db import migrations, models

from ._recipe_links import fill_recipe_links


def copy_recipe_links(apps, schema_editor):
    fill_recipe_links(apps, schema_editor, lambda item: item.legacy_recipe_uuid)


def copy_links_back_to_legacy_field(apps, schema_editor):
    OrderItem = apps.get_model("orders", "OrderItem")
    OrderItem.objects.using(schema_editor.connection.alias).update(
        legacy_recipe_uuid=models.F("recipe_id")
    )


def recipe_field(*, db_constraint):
    return models.ForeignKey(
        "recipes.recipe",
        on_delete=django.db.models.deletion.SET_NULL,
        null=True,
        blank=True,
        related_name="order_items",
        verbose_name="Recipe",
        db_constraint=db_constraint,
    )


class Migration(migrations.Migration):
    replaces = [("orders", "0002_remove_orderitem_recipe_id_order_actual_cost_and_more")]

    dependencies = [
        ("orders", "0001_initial"),
        ("recipes", "0001_initial"),
    ]

    operations = [
        migrations.RenameField(
            model_name="orderitem", old_name="recipe_id", new_name="legacy_recipe_uuid"
        ),
        migrations.AddField(
            model_name="order",
            name="actual_cost",
            field=models.DecimalField(
                max_digits=10,
                decimal_places=2,
                null=True,
                blank=True,
                validators=[MinValueValidator(Decimal("0.00"))],
                verbose_name="Actual cost",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="actual_time_minutes",
            field=models.PositiveIntegerField(
                null=True, blank=True, verbose_name="Actual time (minutes)"
            ),
        ),
        # Enable the FK constraint after the transfer to avoid pending PostgreSQL trigger events.
        migrations.AddField(
            model_name="orderitem", name="recipe", field=recipe_field(db_constraint=False)
        ),
        migrations.RunPython(copy_recipe_links, copy_links_back_to_legacy_field),
        migrations.RemoveField(model_name="orderitem", name="legacy_recipe_uuid"),
        migrations.AlterField(
            model_name="orderitem", name="recipe", field=recipe_field(db_constraint=True)
        ),
    ]
