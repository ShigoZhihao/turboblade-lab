#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then python3 -m venv .venv; fi
.venv/bin/python -c "import sys; assert (3,11) <= sys.version_info[:2] <= (3,13), 'Use Python 3.11 to 3.13'"
if [ ! -f .venv/turboblade-0.1.0-ready ]; then
  .venv/bin/python -m pip install -r requirements.txt
  touch .venv/turboblade-0.1.0-ready
fi
exec .venv/bin/python app.py
