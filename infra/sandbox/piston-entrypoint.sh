#!/usr/bin/env bash
# Restart-safe cgroup v2 entrypoint for Outcode's Piston + ioi/isolate v2.7 container.
# Fixes upstream docker-entrypoint.sh failing on container restart (`mkdir isolate/` without `-p`)
# and adapts cleanly to the exact controllers exposed in /sys/fs/cgroup/cgroup.controllers.
set -euo pipefail

CGROUP_FS="/sys/fs/cgroup"
if [ ! -e "${CGROUP_FS}" ]; then
  echo "Cannot find ${CGROUP_FS}. Pure cgroup v2 is required." >&2
  exit 1
fi

if [ -e "${CGROUP_FS}/unified" ]; then
  echo "Hybrid cgroup v1+v2 is unsupported. Pure cgroup v2 is required." >&2
  exit 1
fi

if [ ! -e "${CGROUP_FS}/cgroup.subtree_control" ] || [ ! -e "${CGROUP_FS}/cgroup.controllers" ]; then
  echo "cgroup v2 control files missing in ${CGROUP_FS}." >&2
  exit 1
fi

AVAILABLE="$(cat "${CGROUP_FS}/cgroup.controllers")"
for required in memory pids; do
  if ! grep -qw "${required}" <<< "${AVAILABLE}"; then
    echo "Required cgroup v2 controller '${required}' is unavailable (found: ${AVAILABLE})." >&2
    exit 1
  fi
done

mkdir -p "${CGROUP_FS}/isolate" "${CGROUP_FS}/isolate/init"
echo 1 > "${CGROUP_FS}/isolate/init/cgroup.procs"

ENABLE_ROOT=""
for ctrl in cpuset cpu io memory pids; do
  if grep -qw "${ctrl}" <<< "${AVAILABLE}"; then
    ENABLE_ROOT="${ENABLE_ROOT} +${ctrl}"
  fi
done
if [ -n "${ENABLE_ROOT}" ]; then
  echo "${ENABLE_ROOT# }" > "${CGROUP_FS}/cgroup.subtree_control"
fi

ISOLATE_AVAIL="$(cat "${CGROUP_FS}/isolate/cgroup.controllers")"
ENABLE_ISOLATE=""
for ctrl in cpuset cpu memory pids; do
  if grep -qw "${ctrl}" <<< "${ISOLATE_AVAIL}"; then
    ENABLE_ISOLATE="${ENABLE_ISOLATE} +${ctrl}"
  fi
done
if [ -n "${ENABLE_ISOLATE}" ]; then
  echo "${ENABLE_ISOLATE# }" > "${CGROUP_FS}/isolate/cgroup.subtree_control"
fi

mkdir -p /var/local/lib/isolate /run/isolate/locks
chmod 0755 /var/local/lib/isolate /run/isolate/locks
chown -R piston:piston /piston

echo "[piston-entrypoint] Initialized cgroup v2 (${ENABLE_ISOLATE# })"
exec su -s /bin/bash piston -c 'ulimit -n 65536 && exec /usr/local/bin/node /piston_api/src'
