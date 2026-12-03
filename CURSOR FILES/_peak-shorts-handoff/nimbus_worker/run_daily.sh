#!/usr/bin/env bash
# Peak Shorts daily job — run on the always-on worker (~10:30 Europe/Madrid).
# Expects cwd = shorts root (with .venv, make.py, data/, series/).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
PY="${ROOT}/.venv/bin/python"
if [[ ! -x "$PY" ]]; then
  PY="$(command -v python3)"
fi

export TZ="${TZ:-Europe/Madrid}"

# Gate from aura plan
if ! grep -q "FIRST VIDEO APPROVED" "$ROOT/work/aura_study_nov21/PLAN.md"; then
  echo "Gate closed — reconcile only, no render/upload."
  "$PY" "$ROOT/nimbus_worker/sync_queue_to_nimbus.py" || true
  exit 0
fi

echo "Gate open. Free slots + buffer rules live in routines/daily-production.md"
echo "1) Hunt clips  2) make.py --style aura_v1  3) QC  4) upload.py --confirm --publish-at …"
echo "5) Sync queue to Nimbus"

# After your hunt/render/upload steps for today's open slots:
"$PY" "$ROOT/nimbus_worker/sync_queue_to_nimbus.py"

echo "Done. Desk: https://nimbus-ops.vercel.app/?section=peak-shorts"
