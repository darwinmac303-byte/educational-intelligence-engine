#!/usr/bin/env bash
# Reproducible evaluation environment for eval/ (Python 3.12 only, ADR-008).
# Creates eval/.venv from the exact pins in eval/requirements.lock, then runs
# the same checks as .github/workflows/eval.yml. Free packages only; no
# network access is needed by the tests themselves.
#
#   bash scripts/dev/eval-env.sh          # create/refresh the venv and run checks
#   bash scripts/dev/eval-env.sh --no-check
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/eval"

PY="${EIE_PYTHON:-}"
if [[ -z "$PY" ]]; then
  for c in python3.12 python3; do
    if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(0 if sys.version_info[:2]==(3,12) else 1)'; then PY="$c"; break; fi
  done
fi
[[ -n "$PY" ]] || { echo "eval-env: Python 3.12 is required (eval/pyproject.toml pins >=3.12,<3.13). Install it, or set EIE_PYTHON." >&2; exit 1; }

if [[ ! -x .venv/bin/python ]]; then "$PY" -m venv .venv; fi
.venv/bin/python -m pip install --quiet --upgrade pip
.venv/bin/python -m pip install --quiet -r requirements.lock
echo "eval-env: $(.venv/bin/python --version) with eval/requirements.lock installed in eval/.venv"

[[ "${1:-}" == "--no-check" ]] && exit 0
.venv/bin/python -m ruff check .
.venv/bin/python -m ruff format --check .
.venv/bin/python -m mypy
.venv/bin/python -m pytest -q --cov=eie_eval
