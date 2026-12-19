"""Publication gate for released study data. No third-party imports, so the page export can use it."""

from __future__ import annotations

import re

PRIVATE_TEXT = re.compile(
    r"/(?:Users|home|private/var|var/folders)/|org_[A-Za-z0-9]{16,}"
    r"|\b(?:sk-|oc_sk_|ghp_|gho_|xai-)[A-Za-z0-9_-]{16,}"
    r"|[\w.+-]+@[\w-]+\.[\w.-]*[A-Za-z]{2,}"
)
INTERNAL_FIELD = re.compile(
    r"session|receipt|trace|reasoning|thinking|uid|usage|cost|token|request|credit",
    re.I,
)


def check_release(value: object, path: str = "release") -> None:
    """Raise if any key names an internal field or any string looks like private data."""
    if isinstance(value, dict):
        for key, item in value.items():
            if INTERNAL_FIELD.search(str(key)):
                raise ValueError(f"Internal field in {path}: {key}")
            check_release(item, f"{path}.{key}")
    elif isinstance(value, list):
        for i, item in enumerate(value):
            check_release(item, f"{path}[{i}]")
    elif isinstance(value, str) and PRIVATE_TEXT.search(value):
        raise ValueError(f"Private-looking text in {path}")
