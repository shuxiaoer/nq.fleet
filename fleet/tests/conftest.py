"""pytest env for the nq.fleet ontology/dashboard contract tests."""

from __future__ import annotations

import os
import sys
from pathlib import Path

FLEET = Path(__file__).resolve().parents[1]
for p in (str(FLEET), "/Volumes/codebase/ontoloom/src", "/Volumes/codebase/ontonexus/src"):
    if p not in sys.path:
        sys.path.insert(0, p)

os.environ.setdefault("ONX_ABOX_SOURCE", "auto")
os.environ.setdefault("ONX_SECURITY_MODE", "shadow")
