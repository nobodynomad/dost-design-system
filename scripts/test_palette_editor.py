from contextlib import closing
from hashlib import sha256
from http.client import HTTPConnection
import json
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

import palette_editor as editor
from preview import create_server


class PaletteEditorTest(unittest.TestCase):
    def test_save_rebuild_conflict_and_failed_build(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            styles = root / "styles"
            shutil.copytree(editor.STYLES, styles)
            files = {key: root / path.name for key, path in
                     (("GUIDE", editor.GUIDE), ("MODEL", editor.MODEL), ("FLATBED", editor.FLATBED), ("BUS", editor.BUS), ("SPECIAL", editor.SPECIAL), ("SITE", editor.SITE), ("CSS", editor.CSS))}
            for key, dest in files.items():
                shutil.copyfile(getattr(editor, key), dest)
            with patch.multiple(editor, ROOT=root, STYLES=styles, **files), create_server(
                    ("127.0.0.1", 0), root / "callbacks.sqlite3") as server:
                thread = Thread(target=server.serve_forever, daemon=True)
                thread.start()
                origin = "http://127.0.0.1:" + str(server.server_port)
                token = "--clr-foreground-neutral-3"
                initial = editor.manifest()
                step = 8 if initial["roles"][token] == ["neutral", 7] else 7
                change = dict(token=token, shade=["neutral", step], revision=editor.revision())

                def post(payload, request_origin=origin):
                    with closing(HTTPConnection(*server.server_address, timeout=30)) as client:
                        client.request("POST", "/api/palette", json.dumps(payload),
                                       {"Content-Type": "application/json", "Origin": request_origin})
                        response = client.getresponse()
                        return response.status

                def snapshot():
                    return [sha256(path.read_bytes()).digest() for path in [styles / editor.ASSIGNMENTS, *files.values()]]

                def assert_exports(color):
                    for path in [editor.CSS, editor.MODEL, editor.FLATBED, editor.BUS, editor.SPECIAL, editor.SITE, editor.GUIDE]:
                        value = re.search(re.escape(token) + r":(#[a-fA-F0-9]+)[;}]", path.read_text())[1]
                        self.assertEqual(editor.normalized_hex(value), color)

                try:
                    before = snapshot()
                    self.assertEqual(post(change, "https://example.org"), 403)
                    self.assertEqual(post(dict(change, token="invalid")), 422)
                    self.assertEqual(post(dict(change, shade=["neutral", 14])), 422)
                    self.assertEqual(snapshot(), before)
                    self.assertEqual(post(change), 200)
                    saved = editor.manifest()
                    self.assertEqual(saved["assignments"][token], ["neutral", step])
                    self.assertEqual(saved["roles"][token], ["neutral", step])
                    self.assertEqual(saved["revision"], editor.revision())
                    previous = saved["scales"]["neutral"][str(step)]
                    assert_exports(previous)
                    self.assertEqual(post(change), 409)
                    after = snapshot()
                    # Two steps may share a HEX while keeping independent role assignments.
                    other = next((v for v in saved["scales"]["neutral"].values() if v != previous),
                                 "#123456" if previous != "#123456" else "#ABCDEF")
                    edit = dict(shade=["neutral", step], hex=other, revision=editor.revision())
                    for invalid in [dict(edit, shade=None), dict(edit, shade=["neutral", 14]),
                                    dict(edit, shade=["other", 5]), dict(edit, hex="#12345678"),
                                    dict(edit, hex="var(--color)"), dict(edit, hex=123)]:
                        self.assertEqual(post(invalid), 422)
                    with patch.object(editor, "build", side_effect=OSError("Test build failure")):
                        self.assertEqual(post(edit), 503)
                    self.assertEqual(snapshot(), after)
                    self.assertEqual(post(edit), 200)
                    changed = editor.manifest()
                    self.assertEqual(changed["roles"], saved["roles"])
                    self.assertEqual(changed["assignments"], saved["assignments"])
                    self.assertEqual(changed["scales"]["neutral"], {**saved["scales"]["neutral"], str(step): other})
                    assert_exports(other)
                    self.assertEqual(post(edit), 409)

                    undo = dict(change, shade=initial["assignments"].get(token), revision=editor.revision())
                    self.assertEqual(post(undo), 200)
                    self.assertEqual(editor.manifest()["scales"], changed["scales"])
                    restore = None if previous == saved["defaults"]["neutral"][str(step)] else previous
                    self.assertEqual(post(dict(edit, hex=restore, revision=editor.revision())), 200)
                    self.assertEqual(snapshot(), before)
                finally:
                    server.shutdown()
                    thread.join()
