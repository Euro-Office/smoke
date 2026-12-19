#!/bin/bash
# Installs the package at $PKG the way the install docs describe, with the
# database, broker and redis on the same host. systemd runs in the container:
# the packages' own units start the services. Run as root by package.ts.
# WORKAROUND and DEPS (name=replacement ...) come from known-issues.json.
set -euo pipefail

# the replacement of each dependency in DEPS, nothing for an empty one
replacements() { for d in ${DEPS:-}; do [ -z "${d#*=}" ] || echo "${d#*=}"; done | sort -u; }

create_db() {
  runuser -u postgres -- psql -q -c "CREATE USER smoke WITH PASSWORD 'smoke';"
  runuser -u postgres -- psql -q -c "CREATE DATABASE smoke OWNER smoke;"
}

if command -v apt-get >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  # Debian has ttf-mscorefonts-installer in contrib
  sed -i 's/^Components: main$/Components: main contrib/' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true
  apt-get update -q
  apt-get install -yq --no-install-recommends postgresql rabbitmq-server redis-server
  create_db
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
  if [ "${WORKAROUND:-}" = dummy-deb ]; then
    # an empty package of each name, what equivs would build (a high version
    # satisfies Breaks: and versioned Depends:), plus the real equivalents
    for d in ${DEPS:-}; do
      dir=$(mktemp -d) && mkdir "$dir/DEBIAN"
      printf 'Package: %s\nVersion: 999-smoke\nArchitecture: all\nMaintainer: smoke\nDescription: stands in for an unneeded dependency\n' "${d%%=*}" >"$dir/DEBIAN/control"
      dpkg-deb -b "$dir" "$dir.deb" >/dev/null
      dpkg -i "$dir.deb"
    done
    mapfile -t real < <(replacements)
    [ ${#real[@]} -eq 0 ] || apt-get install -yq --no-install-recommends "${real[@]}"
  fi
  # the postinst creates the schema, generates the fonts, enables and starts
  # the services and nginx
  DS_PLUGIN_INSTALLATION=false apt-get install -yq "$PKG"
else
  # shellcheck source=/dev/null
  . /etc/os-release
  # --allowerasing: the rpm requires libcurl by name, container images ship libcurl-minimal
  install_rpm() { if command -v zypper >/dev/null; then zypper -nq install --allow-unsigned-rpm "$@"; else dnf install -yq --allowerasing "$@"; fi; }
  if command -v zypper >/dev/null; then
    # SUSE has no install docs: the Fedora steps with zypper
    # gawk: BCI has no awk, which the nginx edit below needs
    install_rpm postgresql-server postgresql-contrib valkey rabbitmq-server nginx gawk
    systemctl enable --now postgresql # its first start creates the cluster
    # valkey runs one instance per /etc/valkey/<name>.conf
    install -m 0640 -g valkey /etc/valkey/default.conf.example /etc/valkey/default.conf
    valkey=valkey@default
  else
    if [ "$ID" != fedora ]; then
      # EL: EPEL for certbot and valkey, CRB for what EPEL builds on
      dnf install -yq epel-release dnf-plugins-core
      dnf config-manager --set-enabled crb
      # RabbitMQ and Erlang from the RabbitMQ team, https://www.rabbitmq.com/docs/install-rpm
      # (the packagecloud script in fedora.md, step 1, is gone). EL 10 uses the el/9 repos.
      keys=https://github.com/rabbitmq/signing-keys/releases/download/3.0
      erlang_key=$keys/cloudsmith.rabbitmq-erlang.E495BB49CC4BBE5B.key
      server_key=$keys/cloudsmith.rabbitmq-server.9F4587F226208342.key
      release_key=$keys/rabbitmq-release-signing-key.asc
      for key in "$release_key" "$erlang_key" "$server_key"; do rpm --import "$key"; done
      repo() { # path, repository key
        printf '[%s]\nname=%s\nbaseurl=https://yum1.rabbitmq.com/%s\n        https://yum2.rabbitmq.com/%s\n' \
          "$(tr '/$' '--' <<<"$1")" "$1" "$1" "$1"
        printf 'gpgkey=%s %s\ngpgcheck=1\nrepo_gpgcheck=1\nskip_if_unavailable=1\n\n' "$2" "$release_key"
      }
      {
        repo "erlang/el/9/\$basearch" "$erlang_key"
        repo erlang/el/9/noarch "$erlang_key"
        repo "rabbitmq/el/9/\$basearch" "$server_key"
        repo rabbitmq/el/9/noarch "$server_key"
      } >/etc/yum.repos.d/rabbitmq.repo
      if [ "$(uname -m)" = aarch64 ]; then
        # the repos have no ARM Erlang: the docs point to the GitHub releases
        # ponytail: pinned Erlang, bump it when RabbitMQ needs a newer one
        dnf install -yq "https://github.com/rabbitmq/erlang-rpm/releases/download/v27.3.4.21/erlang-27.3.4.21-1.el${VERSION_ID%%.*}.aarch64.rpm"
      fi
    fi
    # documentation/docs/installation/fedora.md, steps 1 to 3. Fedora ships rabbitmq-server;
    # no supervisor: the services are systemd units
    install_rpm postgresql-server postgresql postgresql-contrib valkey rabbitmq-server nginx
    postgresql-setup --initdb
    systemctl enable --now postgresql
  fi
  sed -i -E 's/^(host +all +all +(127\.0\.0\.1\/32|::1\/128) +)ident$/\1md5/' /var/lib/pgsql/data/pg_hba.conf
  systemctl restart postgresql
  systemctl enable --now "${valkey:-valkey}" rabbitmq-server nginx
  create_db
  if [ "${WORKAROUND:-}" = rpm-nodeps ]; then
    # step 5 as documented, rpm --nodeps, after the package's requirements with
    # the distro's names for those in DEPS
    mapfile -t needs < <(
      rpm -qpR "$PKG" | awk '!/^(rpmlib|config)\(/ { print $1 }' | sort -u | while read -r r; do
        case " ${DEPS:-} " in *" $r="*) ;; *) echo "$r" ;; esac
      done
      replacements
    )
    install_rpm "${needs[@]}"
    rpm -i --nodeps "$PKG"
  else
    # step 5, with dnf or zypper instead of rpm --nodeps, so missing dependencies show up
    install_rpm "$PKG"
  fi
  # steps 6 and 9: schema and JWT, plus broker and redis, by the package's own script
  DB_HOST=localhost DB_NAME=smoke DB_USER=smoke DB_PWD=smoke REDIS_HOST=localhost \
    AMQP_SERVER_HOST=localhost AMQP_SERVER_USER=guest AMQP_SERVER_PWD=guest \
    documentserver-configure.sh </dev/null
  # step 7: include conf.d and comment out the default server on port 80. The
  # packaged file stays as nginx.conf.packaged for the "no manual edits" check.
  cp /etc/nginx/nginx.conf /etc/nginx/nginx.conf.packaged
  awk '
    !open && /^[[:space:]]*server[[:space:]]*\{/ { open = 1; block = ""; depth = 0 }
    open {
      block = block (block == "" ? "" : "\n") $0
      depth += gsub(/\{/, "{") - gsub(/\}/, "}")
      if (depth == 0) {
        if (block ~ /listen[[:space:]]+80;/) { gsub(/\n/, "\n# ", block); block = "# " block }
        print block; open = 0
      }
      next
    }
    { sub(/^[[:space:]]*#[[:space:]]*include \/etc\/nginx\/conf\.d\/\*\.conf;/, "    include /etc/nginx/conf.d/*.conf;"); print }
    END { if (open) print block }
  ' /etc/nginx/nginx.conf.packaged >/etc/nginx/nginx.conf
  cmp -s /etc/nginx/nginx.conf /etc/nginx/nginx.conf.packaged && rm /etc/nginx/nginx.conf.packaged
  nginx -t && systemctl reload nginx
  # step 8
  install_rpm openssl
  documentserver-flush-cache.sh
  # step 10
  systemctl enable --now ds-docservice ds-converter ds-metrics
fi

# Let the server fetch the fixtures from the host gateway (a private address).
root=$(ls -d /var/www/*/documentserver)
config=$(ls /etc/*/documentserver/local.json)
"$root/npm/json" -I -q -f "$config" -e \
  'this.services.CoAuthoring["request-filtering-agent"] = { allowPrivateIPAddress: true, allowMetaIPAddress: true }'
chown ds:ds "$config" # json -I writes a new file, owned by root
systemctl restart ds-docservice ds-converter
