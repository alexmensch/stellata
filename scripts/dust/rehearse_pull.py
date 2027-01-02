"""rehearse_pull.py <entry.py>: runs an Edenhofer pull with dustmaps' download stubbed, for its
reads to be recorded with no network and nothing written to data/. See
README.md#the-edenhofer-2024-pulls."""

import runpy
import sys
from pathlib import Path
from types import ModuleType
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))

import edenhofer2024  # noqa: E402

SCRATCH = edenhofer2024.REPO_ROOT / "build" / "rehearsal"
MD5_BY_FILE = {spec["file"]: spec["md5"] for spec in edenhofer2024.VARIANTS.values()}


def rehearse(entry: str) -> None:
    fetch = mock.Mock()
    package, dataset = ModuleType("dustmaps"), ModuleType("dustmaps.edenhofer2023")
    package.edenhofer2023, dataset.fetch = dataset, fetch
    SCRATCH.mkdir(parents=True, exist_ok=True)
    sys.argv = [entry]
    with mock.patch.dict(sys.modules, {package.__name__: package, dataset.__name__: dataset}), mock.patch.multiple(
        edenhofer2024,
        cached_file=lambda variant: SCRATCH / edenhofer2024.VARIANTS[variant]["file"],
        identity_path=lambda variant: SCRATCH / f"edenhofer2024-{variant}.json",
        _md5=lambda path: MD5_BY_FILE[path.name],
    ):
        runpy.run_path(entry, run_name="__main__")
    if not fetch.called:
        sys.exit(f"{entry} never asked dustmaps for the map, so its rehearsal read only part of what a run would")


if __name__ == "__main__":
    rehearse(sys.argv[1])
