#!/bin/bash
# Installs the package at $PKG in a plain distro container, with the database,
# broker and redis it expects on the same host, then starts the services from
# their systemd units: a container has no systemd. Run as root by package.ts.
set -euo pipefail

start_backends() {
  runuser -u postgres -- psql -q -c "CREATE USER smoke WITH PASSWORD 'smoke';"
  runuser -u postgres -- psql -q -c "CREATE DATABASE smoke OWNER smoke;"
  redis-server --daemonize yes >/dev/null
  runuser -u rabbitmq -- rabbitmq-server -detached
  # -detached returns before the node is up, and await_startup fails until then
  timeout 120 sh -c 'until runuser -u rabbitmq -- rabbitmqctl -q await_startup --timeout 5 >/dev/null 2>&1; do sleep 1; done'
}

if command -v apt-get >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  # no service starts on its own while installing, this script starts them:
  # nginx started by its own package failed the restart in the postinst
  printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d
  chmod +x /usr/sbin/policy-rc.d
  # The postinst restarts the services with systemctl, which fails without
  # systemd. Diverted, as a dependency installs systemd (maintainer scripts
  # don't look in /usr/local/bin).
  dpkg-divert --local --rename --add /usr/bin/systemctl
  ln -s /bin/true /usr/bin/systemctl
  # Debian has ttf-mscorefonts-installer in contrib
  sed -i 's/^Components: main$/Components: main contrib/' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true
  apt-get update -q
  apt-get install -yq --no-install-recommends postgresql rabbitmq-server redis-server
  service postgresql start
  start_backends
  name=$(dpkg-deb -f "$PKG" Package)
  debconf-set-selections <<EOF
$name ds/db-type string postgres
$name ds/db-host string localhost
$name ds/db-port string 5432
$name ds/db-user string smoke
$name ds/db-pwd password smoke
$name ds/db-name string smoke
ttf-mscorefonts-installer msttcorefonts/accepted-mscorefonts-eula boolean true
EOF
  # the postinst creates the schema, generates the fonts and starts nginx
  DS_PLUGIN_INSTALLATION=false apt-get install -yq "$PKG"
else
  # Fedora. EL needs EPEL and a RabbitMQ repository, not set up here.
  dnf install -yq postgresql-server rabbitmq-server redis
  # these pull in systemd, but it isn't running: documentserver-configure.sh
  # restarts the services with systemctl, they are started below instead
  ln -sf /bin/true /usr/bin/systemctl
  install -d -o postgres -g postgres /run/postgresql
  runuser -u postgres -- initdb -D /var/lib/pgsql/data >/dev/null
  runuser -u postgres -- pg_ctl -w -D /var/lib/pgsql/data -l /var/lib/pgsql/server.log start
  start_backends
  dnf install -yq "$PKG"
  # what the rpm leaves to the admin: schema, broker, redis, JWT, nginx
  DB_HOST=localhost DB_NAME=smoke DB_USER=smoke DB_PWD=smoke REDIS_HOST=localhost \
    AMQP_SERVER_HOST=localhost AMQP_SERVER_USER=guest AMQP_SERVER_PWD=guest \
    documentserver-configure.sh </dev/null
  nginx
fi

# Let the server fetch the fixtures from the host gateway (a private address).
root=$(ls -d /var/www/*/documentserver)
config=$(ls /etc/*/documentserver/local.json)
"$root/npm/json" -I -q -f "$config" -e \
  'this.services.CoAuthoring["request-filtering-agent"] = { allowPrivateIPAddress: true, allowMetaIPAddress: true }'
chown ds:ds "$config" # json -I writes a new file, owned by root

for svc in docservice converter; do
  unit=/usr/lib/systemd/system/ds-$svc.service
  env=$(sed -n 's/^Environment=//p' "$unit" | tr '\n' ' ')
  cmd=$(sed -n 's/^ExecStart=//p' "$unit")
  cd "$(sed -n 's/^WorkingDirectory=//p' "$unit")"
  eval "setsid runuser -u ds -- env $env $cmd" </dev/null >/dev/null 2>&1 &
done
echo "Started docservice and converter"
