# Развёртывание FoodCalc на мехмате

Внешний прокси принимает публичный HTTPS и перенаправляет публичный HTTP на HTTPS до передачи в LXC. В LXC Nginx принимает трафик на порту 8080, отдаёт собранный фронтенд и передаёт `/api/` и `/admin/` в Gunicorn на `127.0.0.1:8000`. Django использует управляемый PostgreSQL 16.

В копии `nginx.conf` подставьте публичное имя в `__PUBLIC_HOST__` и адрес или CIDR прокси в `__TRUSTED_PROXY_CIDR__`. Поместите копию в `/etc/nginx/conf.d/`, который подключается внутри блока `http`. Nginx должен быть собран с `http_realip_module`. Схема `https` выставляется только для TCP-соединений от прокси по исходному адресу подключения. Присланный `X-Forwarded-Proto` перезаписывается, а запросы от прочих адресов, кроме loopback, отклоняются. Прокси должен сохранять публичный `Host`.

## Чистая установка

На машине сборки с Node.js 24 выполните из корня репозитория:

```sh
cd frontend
npm ci
VITE_API_URL=/api VITE_MOCK_AUTH=false npm run build
```

Разместите `backend`, `deploy` и готовый `frontend/dist` в `/opt/foodcalc`. На LXC нужны Nginx, systemd и Python 3.12 с поддержкой `venv`. Выполните от root:

```sh
id -u foodcalc >/dev/null ||
    useradd --system --user-group --no-create-home --shell /usr/sbin/nologin foodcalc
python3 -m venv /opt/foodcalc/.venv
/opt/foodcalc/.venv/bin/python -m pip install -r /opt/foodcalc/backend/requirements.txt gunicorn
install -d -m 0750 /etc/foodcalc
test -e /etc/foodcalc/production.env ||
    install -m 0600 /opt/foodcalc/deploy/production.env.example /etc/foodcalc/production.env
install -d -o foodcalc -g foodcalc -m 0755 /opt/foodcalc/backend/staticfiles
```

Заполните `/etc/foodcalc/production.env` вне репозитория. Используйте то же публичное имя, что и в Nginx, и отдельный случайный `SECRET_KEY` длиной не менее 50 символов. `POSTGRES_HOST` — имя из сертификата PostgreSQL. Если оно не разрешается из LXC, укажите IP в `POSTGRES_HOSTADDR` и сохраните имя для проверки TLS. В `POSTGRES_SSLROOTCERT` укажите путь к доверенному CA, читаемому пользователем `foodcalc`. Значение `system` подходит для системного хранилища, если его поддерживает установленная libpq.

Запускайте команды с тем же пользователем, интерпретатором и env, что и службу:

```sh
foodcalc_manage() {
    systemd-run --quiet --wait --pipe --collect --uid=foodcalc --gid=foodcalc \
        --property=WorkingDirectory=/opt/foodcalc/backend \
        --property=EnvironmentFile=/etc/foodcalc/production.env \
        /opt/foodcalc/.venv/bin/python manage.py "$@"
}
foodcalc_manage check --deploy
foodcalc_manage showmigrations --plan
```

Перед миграциями сверяйте адрес, имя, роль и TLS целевой БД:

```sh
foodcalc_manage shell -c '
from django.db import connection
with connection.cursor() as cursor:
    cursor.execute("SELECT host(inet_server_addr()), current_database(), current_user, ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()")
    print(cursor.fetchone())
'
```

Стартовый каталог загружайте при чистой установке. В существующей базе команда обновляет системные шаблоны.

```sh
foodcalc_manage migrate --no-input
foodcalc_manage load_initial_data
foodcalc_manage collectstatic --no-input

install -m 0644 /opt/foodcalc/deploy/foodcalc.service /etc/systemd/system/foodcalc.service
install -m 0644 /path/to/rendered/foodcalc.conf /etc/nginx/conf.d/foodcalc.conf
nginx -t
systemctl daemon-reload
systemctl enable --now foodcalc nginx
systemctl reload nginx
```

## Проверка

Замените `__PUBLIC_HOST__` фактическим именем и проверьте публичное перенаправление и API:

```sh
curl -sS -o /dev/null -D - http://__PUBLIC_HOST__/
test "$(curl -fsS -o /dev/null -w '%{http_code}' https://__PUBLIC_HOST__/)" = 200
curl -fsS https://__PUBLIC_HOST__/api/openapi.json |
    python3 -c 'import json, sys; assert "openapi" in json.load(sys.stdin)'
```

С LXC запрос к `http://127.0.0.1:8080/api/openapi.json` с публичным `Host` и подставленным `X-Forwarded-Proto: https` должен получить HTTPS-редирект от Django. Произвольный внешний источник к порту 8080 должен получить 403.

В браузере войдите под тестовой учётной записью, откройте списки ингредиентов и рецептов и проверьте прямой переход на `/orders`. В форме нового заказа выберите рецепт и укажите 500 г. Закройте форму без сохранения.
