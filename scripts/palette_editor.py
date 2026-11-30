"""Save palette edits and publish the matching local theme and HTML exports."""

from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
from tempfile import TemporaryDirectory, gettempdir

from export_model import export, FLATBED_SOURCE, BUS_SOURCE, SPECIAL_SOURCE
from export_site import export_site


ROOT = Path(__file__).resolve().parents[1]
THEME = ROOT / "www/themes/morph"
STYLES = THEME / "src/styles"
ASSIGNMENTS = Path("abstracts/tokens/_palette-assignments.scss")
GUIDE = ROOT / "colors-morph-ant.html"
MODEL = ROOT / "dost-model-standalone.html"
FLATBED = ROOT / "dost-flatbed-standalone.html"
BUS = ROOT / "dost-bus-standalone.html"
SPECIAL = ROOT / "dost-special-standalone.html"
SITE = ROOT / "dost-pages.html"
CSS = THEME / "assets/styles/main.css"


class StalePalette(Exception):
    pass


def revision():
    return sha256((STYLES / ASSIGNMENTS).read_bytes()).hexdigest()


def manifest():
    match = re.search(r'<script type="application/json" id="palette-data">(.*?)</script>', GUIDE.read_text(encoding="utf-8"))
    if not match:
        raise RuntimeError("Missing palette manifest")
    return json.loads(match[1])


def assignment_source(bindings, scales, defaults):
    rows = ''.join(f'\n\t"{token}": ("{family}", {step}),'
                   for token, (family, step) in sorted(bindings.items()))
    source = ('// Project selections from the palette editor. Unassigned roles follow the theme.\n'
              + '$assignments: (' + rows + ('\n' if rows else '') + ');\n')
    families = []
    for family, steps in scales.items():
        changes = [f'\t\t{step}: {color},' for step, color in steps.items() if color != defaults[family][step]]
        if changes:
            families.append(f'\t"{family}": (\n' + '\n'.join(changes) + '\n\t),')
    if families:
        source += '\n$shade-overrides: (\n' + '\n'.join(families) + '\n);\n'
    return source


def normalized_hex(value):
    if not isinstance(value, str) or not re.fullmatch(r"#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})", value.strip()):
        raise ValueError("Invalid HEX")
    digits = value.strip().lstrip("#").upper()
    if len(digits) == 3:
        digits = ''.join(char * 2 for char in digits)
    return "#" + digits


def build(stage):
    env = dict(os.environ, NODE_ENV="production", MORPH_PALETTE_STAGE=str(stage))
    for command in (
        ["node", THEME / "node_modules/gulp-cli/bin/gulp.js", "styles", "--silent"],
        ["node", Path(__file__).with_name("export_colors.mjs")],
    ):
        subprocess.run(command, cwd=THEME, env=env, check=True, timeout=45, capture_output=True)
    export(output=stage / MODEL.name, theme_css=stage / CSS.name)
    export(output=stage / FLATBED.name, theme_css=stage / CSS.name, source=FLATBED_SOURCE)
    export(output=stage / BUS.name, theme_css=stage / CSS.name, source=BUS_SOURCE)
    export(output=stage / SPECIAL.name, theme_css=stage / CSS.name, source=SPECIAL_SOURCE)
    export_site(output=stage / SITE.name, theme_css=stage / CSS.name)


def save(change):
    if not isinstance(change, dict) or set(change) not in ({"token", "shade", "revision"}, {"shade", "hex", "revision"}):
        raise ValueError("Invalid palette change")
    shade = change["shade"]
    # Separate preview processes for this checkout must publish one palette at a time.
    lock_path = Path(gettempdir()) / ("dost-palette-" + sha256(os.fsencode(ROOT)).hexdigest() + ".sqlite3")
    with closing(sqlite3.connect(lock_path, timeout=10)) as lock:
        lock.execute("BEGIN IMMEDIATE")
        data = manifest()
        if change["revision"] != data["revision"] or data["revision"] != revision():
            raise StalePalette()
        bindings = data["assignments"]
        scales, defaults = data["scales"], data["defaults"]
        if shade is not None or "hex" in change:
            if not (isinstance(shade, list) and len(shade) == 2 and isinstance(shade[0], str)
                    and shade[0] in scales and type(shade[1]) is int and str(shade[1]) in scales[shade[0]]):
                raise ValueError("Unknown shade")
        if "token" in change:
            token = change["token"]
            if not isinstance(token, str) or token not in data["roles"]:
                raise ValueError("Unknown token")
            if shade is None:
                bindings.pop(token, None)
            else:
                bindings[token] = shade
        else:
            family, step = shade[0], str(shade[1])
            scales[family][step] = defaults[family][step] if change["hex"] is None else normalized_hex(change["hex"])

        source = assignment_source(bindings, scales, defaults).encode("utf-8")
        updated = sha256(source).hexdigest()
        if updated == data["revision"]:
            return updated
        with TemporaryDirectory(prefix=".palette-", dir=ROOT) as temp:
            stage = Path(temp)
            shutil.copytree(STYLES, stage / "styles")
            selection = stage / "styles" / ASSIGNMENTS
            selection.write_bytes(source)
            build(stage)
            if revision() != data["revision"]:
                raise StalePalette()
            outputs = [(selection, STYLES / ASSIGNMENTS), (stage / CSS.name, CSS),
                       (stage / MODEL.name, MODEL), (stage / FLATBED.name, FLATBED), (stage / BUS.name, BUS),
                       (stage / SPECIAL.name, SPECIAL), (stage / SITE.name, SITE),
                       (stage / GUIDE.name, GUIDE)]
            for new, dest in outputs:
                shutil.copy2(dest, stage / (dest.name + ".previous"))
                shutil.copymode(dest, new)
            published = []
            try:
                for new, dest in outputs:
                    os.replace(new, dest)
                    published.append(dest)
            except OSError:
                for dest in reversed(published):
                    os.replace(stage / (dest.name + ".previous"), dest)
                raise
        return updated
