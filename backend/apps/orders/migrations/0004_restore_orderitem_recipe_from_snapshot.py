from uuid import UUID

from django.db import migrations

from ._recipe_links import fill_recipe_links


def snapshot_recipe_id(item):
    snapshot = item.recipe_snapshot
    if not isinstance(snapshot, dict):
        return None
    raw_recipe_id = snapshot.get("recipe_id")
    if not isinstance(raw_recipe_id, str):
        return None
    try:
        return UUID(raw_recipe_id)
    except ValueError:
        return None


def restore_recipe_links(apps, schema_editor):
    fill_recipe_links(apps, schema_editor, snapshot_recipe_id)


class Migration(migrations.Migration):
    dependencies = [("orders", "0003_orderitem_weight_grams")]

    operations = [migrations.RunPython(restore_recipe_links, migrations.RunPython.noop)]
