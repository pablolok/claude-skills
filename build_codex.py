"""Build the Codex package (codex/ and .agents/plugins/marketplace.json) from the published skills.

Codex reads a Claude Code marketplace and installs its plugins, but finds a skill only in
``skills/<skill>/SKILL.md``: a plugin whose ``SKILL.md`` sits at its root installs and shows nothing. So each published
plugin gets a second, generated copy in the layout Codex reads, listed in the marketplace file Codex prefers:

    codex plugin marketplace add pablolok/claude-skills
    codex plugin add <plugin>@pablolok-skills

Claude Code reads neither path: its marketplace and ``published/`` stay as they are, so each tool works with the other
one absent. Everything here is derived, never edited by hand. A plugin that makes no sense in Codex says
``"codex": false`` in install.config.json; one that needs hooks there declares them in its own ``codex-entry.json``;
one that works differently there keeps its Codex version in ``codex/``, whose ``CODEX-SKILL.md`` becomes the
``SKILL.md``. This file names no skill.

    python build_codex.py          # write the package
    python build_codex.py --check  # exit 1 when the committed package differs from the published skills
"""

from __future__ import annotations

import argparse
import json
import pathlib
import shutil
import sys
import typing

import build_marketplace

REPO = build_marketplace.REPO
PACKAGE = "codex"
MARKETPLACE = pathlib.Path(".agents") / "plugins" / "marketplace.json"
MANIFEST = pathlib.Path(".codex-plugin") / "plugin.json"
CODEX_ENTRY = "codex-entry.json"
SKILLS = "skills"
#: A skill's own Codex version: this folder, shipped in place of the rest. Its skill file has another name so that
#: nothing takes it for a second skill where the Claude Code copy is installed.
VARIANT = "codex/"
VARIANT_SKILL = "CODEX-SKILL.md"
#: What a Codex version still takes from the skill it belongs to.
SHARED = ("LICENSE", "CHANGELOG.md", "metadata.json")

#: The fields a skill may declare for its Codex plugin; hook paths start at ``${PLUGIN_ROOT}``.
ENTRY_FIELDS = ("description", "hooks")
#: What only one tool's plugin loader reads, or what an install leaves behind: never part of the Codex copy.
SKIPPED = frozenset({".claude-plugin", build_marketplace.PLUGIN_ENTRY, CODEX_ENTRY, "node_modules", "__pycache__",
                     ".DS_Store"})

Files = typing.Dict[str, bytes]


def _json(value: typing.Any) -> bytes:
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def _tree(folder: pathlib.Path) -> Files:
    """Every file under ``folder`` that ships, by its relative path."""
    files = {}
    for path in sorted(folder.rglob("*")):
        relative = path.relative_to(folder)
        if path.is_file() and SKIPPED.isdisjoint(relative.parts):
            files[relative.as_posix()] = path.read_bytes()
    return files


def _skill_files(folder: pathlib.Path) -> Files:
    """The files of a plugin's skills: its own Codex version when it has one, else the published files as they are."""
    files = _tree(folder)
    if VARIANT + VARIANT_SKILL not in files:
        return files
    variant = {name[len(VARIANT):]: content for name, content in files.items() if name.startswith(VARIANT)}
    variant["SKILL.md"] = variant.pop(VARIANT_SKILL)
    return {**{name: files[name] for name in SHARED if name in files}, **variant}


def _declared(folder: pathlib.Path) -> typing.Dict[str, typing.Any]:
    """The plugin's own Codex fields; empty when it declares none."""
    path = folder / CODEX_ENTRY
    if not path.is_file():
        return {}
    declared = build_marketplace._read_json(path)
    unknown = sorted(set(declared) - set(ENTRY_FIELDS))
    if unknown:
        raise build_marketplace.MarketplaceError(
            f"{folder.name}/{CODEX_ENTRY}: unknown field(s) {unknown} (allowed: {list(ENTRY_FIELDS)})"
        )
    return declared


def plugin_files(folder: pathlib.Path, bundle: bool) -> Files:
    """One Codex plugin: its manifest, and each skill in ``skills/<skill>/`` with everything the skill runs."""
    metadata = build_marketplace._read_json(folder / "metadata.json")
    manifest = {
        "name": folder.name,
        "version": metadata["version"],
        "description": metadata["description"],
        "skills": f"./{SKILLS}/",
        **_declared(folder),
    }
    # A bundle already keeps its skills in skills/<skill>/; a single skill's folder becomes one of them.
    prefix = "" if bundle else f"{SKILLS}/{folder.name}/"
    files = {prefix + name: content for name, content in _skill_files(folder).items()}
    files[MANIFEST.as_posix()] = _json(manifest)
    return files


def build(repo: pathlib.Path = REPO) -> Files:
    """The whole package, by path relative to the repository: the plugins' files and the marketplace."""
    config = build_marketplace._read_json(repo / build_marketplace.INSTALL_CONFIG).get("skills", {})
    files: Files = {}
    plugins = []
    for claude_plugin in build_marketplace.build(repo)["plugins"]:
        name = claude_plugin["name"]
        if not config[name].get("codex", True):
            continue
        if not claude_plugin.get("skills"):
            raise build_marketplace.MarketplaceError(
                f"{name}: a plugin with no skill has nothing Codex can load; "
                f"set \"codex\": false in {build_marketplace.INSTALL_CONFIG}"
            )
        folder = repo / claude_plugin["source"]
        for path, content in plugin_files(folder, config[name].get("kind") == "bundle").items():
            files[f"{PACKAGE}/{name}/{path}"] = content
        plugins.append({
            "name": name,
            "source": {"source": "local", "path": f"./{PACKAGE}/{name}"},
            "policy": {"installation": "AVAILABLE", "authentication": "ON_INSTALL"},
            "category": claude_plugin["category"],
        })
    files[MARKETPLACE.as_posix()] = _json({"name": build_marketplace.MARKETPLACE_NAME, "plugins": plugins})
    return files


def committed(repo: pathlib.Path = REPO) -> Files:
    """The package on disk, in the same shape as ``build``."""
    files = {f"{PACKAGE}/{name}": content for name, content in _tree(repo / PACKAGE).items()}
    marketplace = repo / MARKETPLACE
    if marketplace.is_file():
        files[MARKETPLACE.as_posix()] = marketplace.read_bytes()
    return files


def write(repo: pathlib.Path, files: Files) -> None:
    """Replace the package folder and the marketplace; nothing else in the repository is touched."""
    if (repo / PACKAGE).exists():
        shutil.rmtree(repo / PACKAGE)
    for name, content in files.items():
        target = repo / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)


def main(argv: typing.Optional[typing.Sequence[str]] = None) -> int:
    """CLI entry point."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="fail when the committed package is out of date")
    args = parser.parse_args(argv)
    try:
        files = build(REPO)
    except build_marketplace.MarketplaceError as exc:
        print(f"codex: {exc}", file=sys.stderr)
        return 2
    if not args.check:
        write(REPO, files)
        print(f"wrote {PACKAGE}/ and {MARKETPLACE.as_posix()} ({len(files)} files)")
        return 0
    current = committed(REPO)
    stale = sorted(name for name in files.keys() | current.keys() if files.get(name) != current.get(name))
    if stale:
        print(f"the Codex package is out of date: run `python build_codex.py` ({len(stale)} file(s), "
              f"first {stale[0]})", file=sys.stderr)
        return 1
    print("the Codex package matches the published skills")
    return 0


if __name__ == "__main__":
    sys.exit(main())
