"""The private item store: its layout, creation, and loading.

The store holds real benchmark items, answers, solutions, reviews and the
rights register. It must never be inside this repository (owner decision B4),
so every function here refuses a path inside it.
"""

from __future__ import annotations

import datetime as dt
import uuid
from dataclasses import dataclass, field
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from eie_eval.schema.item import ItemSet, ItemValidationError, load_item_set
from eie_eval.schema.rights import RegisterError, RightsRegister, load_register

REPO_ROOT = Path(__file__).resolve().parents[3]
CANARY_PREFIX = "EIE-BENCH-CANARY"
STORE_FOLDERS = (
    "items/cbse",
    "items/jee_main",
    "items/jee_advanced",
    "items/neet",
    "calibration",
    "register/evidence",
    "web-checks",
    "reports",
    "reviews/packets",
    "reviews/keys",
    "reviews/forms",
    "reviews/adjudications",
    "manifests",
)
ITEM_FOLDERS = ("items", "calibration")
TEMPLATE_DIR = Path(__file__).resolve().parents[2] / "templates" / "store"
STORE_TEMPLATES = (
    "item-template.yaml",
    "review-form-template.yaml",
    "rights-register-template.yaml",
)


class StoreError(Exception):
    pass


class StoreConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    store_version: int = Field(ge=1)
    benchmark_version: str = Field(min_length=1)
    canary: str = Field(pattern=rf"^{CANARY_PREFIX} [0-9a-f-]{{36}}$")
    created_on: dt.date
    # A synthetic store holds only synthetic items, for dry runs (owner decision B10).
    synthetic: bool = False


def inside_repo(path: Path, repo_root: Path = REPO_ROOT) -> bool:
    resolved = path.resolve()
    return resolved == repo_root or repo_root in resolved.parents


def ensure_outside_repo(path: Path, repo_root: Path = REPO_ROOT) -> Path:
    """Refuse any store path inside this repository (owner decision B4)."""
    if inside_repo(path, repo_root):
        raise StoreError(
            f"{path} is inside the EIE repository. The item store must be a separate "
            "private location; real items never enter this repository."
        )
    return path.resolve()


def new_canary() -> str:
    return f"{CANARY_PREFIX} {uuid.uuid4()}"


def init_store(
    path: Path, benchmark_version: str, *, synthetic: bool = False, today: dt.date | None = None
) -> StoreConfig:
    """Create an empty store at ``path`` with a fresh canary. Refuses a non-empty folder."""
    root = ensure_outside_repo(path)
    if root.exists() and any(root.iterdir()):
        raise StoreError(f"{root} is not empty; a store is created only in an empty folder")
    root.mkdir(parents=True, exist_ok=True)
    config = StoreConfig(
        store_version=1,
        benchmark_version=benchmark_version,
        canary=new_canary(),
        created_on=today or dt.date.today(),
        synthetic=synthetic,
    )
    for folder in STORE_FOLDERS:
        (root / folder).mkdir(parents=True, exist_ok=True)
        (root / folder / ".gitkeep").write_text("", encoding="utf-8")
    (root / "store.yaml").write_text(
        yaml.safe_dump(config.model_dump(mode="json"), sort_keys=False), encoding="utf-8"
    )
    (root / "register" / "rights-register.yaml").write_text(
        yaml.safe_dump({"register_version": 1, "synthetic": synthetic, "entries": []}),
        encoding="utf-8",
    )
    (root / "exposure-log.yaml").write_text(
        "# Every run that sends items to a provider is recorded here (0.5-C onwards).\nruns: []\n",
        encoding="utf-8",
    )
    readme = (TEMPLATE_DIR / "README.md").read_text(encoding="utf-8")
    readme = readme.replace("{{CANARY}}", config.canary).replace(
        "{{BENCHMARK_VERSION}}", benchmark_version
    )
    (root / "README.md").write_text(readme, encoding="utf-8")
    (root / "templates").mkdir()
    for name in STORE_TEMPLATES:
        text = (TEMPLATE_DIR.parent / name).read_text(encoding="utf-8")
        text = text.replace("{{CANARY}}", config.canary).replace(
            "{{BENCHMARK_VERSION}}", benchmark_version
        )
        (root / "templates" / name).write_text(text, encoding="utf-8")
    return config


@dataclass
class ItemFile:
    path: Path
    folder: str  # "items" or "calibration"
    item_set: ItemSet | None
    errors: list[str] = field(default_factory=list)


@dataclass
class Store:
    root: Path
    config: StoreConfig
    files: list[ItemFile]
    register: RightsRegister | None
    register_errors: list[str]

    def rel(self, path: Path) -> str:
        return str(path.relative_to(self.root))


def load_store(path: Path) -> Store:
    root = ensure_outside_repo(path)
    config_path = root / "store.yaml"
    if not config_path.is_file():
        raise StoreError(f"{root} has no store.yaml; create a store with `bench init-store`")
    try:
        config = StoreConfig.model_validate(yaml.safe_load(config_path.read_text("utf-8")))
    except (yaml.YAMLError, ValidationError) as exc:
        raise StoreError(f"{config_path}: invalid store config ({type(exc).__name__})") from exc
    files: list[ItemFile] = []
    for folder in ITEM_FOLDERS:
        for item_path in sorted((root / folder).rglob("*.yaml")):
            try:
                files.append(ItemFile(item_path, folder, load_item_set(item_path)))
            except ItemValidationError as exc:
                rel = str(item_path.relative_to(root))
                files.append(ItemFile(item_path, folder, None, [f"{rel}: {e}" for e in exc.errors]))
    register: RightsRegister | None
    try:
        register = load_register(root / "register" / "rights-register.yaml")
        register_errors: list[str] = []
    except RegisterError as exc:
        register, register_errors = None, exc.errors
    return Store(root, config, files, register, register_errors)
