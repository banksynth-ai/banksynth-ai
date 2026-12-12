"""Load the YAML experiment configuration."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def load_config(path: str | Path = "configs/base.yaml") -> dict[str, Any]:
    """Read a YAML config. Relative paths are resolved from the project root."""
    path = Path(path)
    if not path.is_absolute():
        path = PROJECT_ROOT / path
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def resolve(path: str | Path) -> Path:
    """Resolve a path from the config relative to the project root."""
    path = Path(path)
    return path if path.is_absolute() else PROJECT_ROOT / path
