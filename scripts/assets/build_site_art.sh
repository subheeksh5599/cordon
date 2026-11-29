#!/usr/bin/env bash
# Regenerate every piece of landing artwork that carries the product: marks, icons, chart, device screens, social card.
# Needs the built site served on :8812 for the screen captures (see screens.py).
set -euo pipefail
cd "$(dirname "$0")/../.."
python3 scripts/assets/brand_marks.py
python3 scripts/assets/make_assets.py --only logos
python3 scripts/assets/make_assets.py --only mark3d
python3 scripts/assets/make_assets.py --only coins
python3 scripts/assets/make_assets.py --only waffle
python3 scripts/assets/screens.py --page "${PAGE:-/}"
python3 scripts/assets/make_assets.py --only og
