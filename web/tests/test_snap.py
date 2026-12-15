"""Browser-independent regressions for the snapshot outputs."""
import base64
import io
import re
import sys
import unittest
from unittest.mock import Mock, call, patch
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageSequence

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import snap


@contextmanager
def output_dir():
    # Inherit workspace permissions. Private Windows temp ACLs can exclude the sandbox.
    path = Path(__file__).parent / f"snaps-{uuid4().hex}"
    path.mkdir()
    try:
        yield path
    finally:
        for file in path.iterdir():
            file.unlink()
        path.rmdir()


class SnapshotTests(unittest.TestCase):
    def test_footing_compares_only_the_fixed_shoe_region(self):
        rest = Image.new("RGB", (320, 900))
        gesture = rest.copy()
        gesture.putpixel((308, 400), (255, 255, 255))
        slip = gesture.copy()
        slip.putpixel((144, 778), (255, 255, 255))
        with output_dir() as out, patch("builtins.print") as report:
            snap.footing(out, [("Rest", rest), ("Wave", gesture), ("Slip", slip)])
            report.assert_called_once_with("shoe crops differing from rest:", ["Slip"])

    def test_figure_sheet_and_stage_sizes(self):
        class Preview:
            size = snap.STAGE
            poses = []
            mouse = Mock()
            clicks = []

            def set_viewport_size(self, size):
                self.viewport = size

            def evaluate(self, script, args):
                if "begin" in script:
                    self.pose = args
                    return
                if "snap.interrupt" in script:
                    self.pose["name"] = args
                    return
                if "button.click" in script:
                    selector, count = args
                    self.clicks.append((selector, count))
                    if selector == "#zoom":
                        self.pose["zoom"] = 1
                    if selector in ("#in", "#out"):
                        self.pose["zoom"] += count * (.25 if selector == "#in" else -.25)
                    return
                self.poses.append((self.pose["name"], self.pose["value"], args, self.pose["zoom"]))
                image = io.BytesIO()
                Image.new("RGB", self.size).save(image, format="PNG")
                return {"png": base64.b64encode(image.getvalue()), "playing": False}

            def add_style_tag(self, content):
                self.size = tuple(map(int, re.findall(r"(\d+)px", content)))

        preview = Preview()
        with output_dir() as out:
            snap.snapshot(preview, out, {"figure"})
            self.assertEqual(preview.poses[:5], [
                ("", None, 0, .5), ("bodyAngleX", -15, 900, .5), ("bodyAngleX", 15, 900, .5),
                ("Bounce", None, 440, .5), ("Bow", None, 760, .5)])
            self.assertEqual([p[-1] for p in preview.poses[5:9]], [1, .5, 1, .5])
            self.assertEqual(preview.viewport, dict(width=390, height=844))
            self.assertEqual(preview.mouse.mock_calls, [
                call.move(195, 716), call.down(), call.move(195, 251, steps=8), call.up()] * 2)
            self.assertEqual([p[-1] for p in preview.poses[9:17]], [1.75, 1.75, 2, 4, 1.75, 1, 1, 1])
            self.assertIn(('[data-auto="cinema"]', 1), preview.clicks)
            self.assertEqual(preview.poses[15:17], [("Smile", None, 1600, 1), ("Smile", None, 0, 1)])
            self.assertEqual(preview.poses[17:27],
                             [("Wave", None, dt, .5) for dt in (0, 120, 15, 15, 2495)] +
                             [("Welcome", None, 580, .5), ("Greet", None, 180, .5)] +
                             [("Wave", None, dt, .5) for dt in (100, 40, 40)])
            self.assertEqual(preview.poses[27:36], preview.poses[36:])
            self.assertEqual(preview.poses[29], ("Wave", None, 2645, 1))
            self.assertEqual(preview.clicks.count(('[data-auto="cinema"]', 1)), 19)
            with Image.open(out / "sheet_cinema.png") as sheet:
                self.assertEqual(sheet.size, (1914, 780))
            with Image.open(out / "sheet_footing.png") as sheet:
                self.assertEqual(sheet.size, (1947, 762))
            with Image.open(out / "sheet_zoom.png") as sheet:
                self.assertEqual(sheet.size, (1701, 476))
            with Image.open(out / "sheet_figure.png") as sheet:
                self.assertEqual(sheet.size, (2112, 862))
            for device, size in [("phone", (390, 844)), ("desktop", (1440, 900))]:
                for view in ["fit", "min"]:
                    with Image.open(out / f"stage_{device}_{view}.png") as frame:
                        self.assertEqual(frame.size, size)

    def test_face_and_body_sheet(self):
        frame = Image.new("RGB", snap.STAGE)
        w, h = frame.size
        frame.putpixel((w // 2, h // 6), (255, 255, 255))
        face = snap.face(frame)
        self.assertEqual(face.size, (h // 3, h // 3))
        self.assertLessEqual(abs(face.getbbox()[0] - face.width / 2), 1)
        with output_dir() as out:
            path = out / "sheet.png"
            snap.sheet(path, [[("Yaw", face)], [("Arm", frame)]], 180)
            with Image.open(path) as sheet:
                self.assertEqual(sheet.size, (180, 180 + 210 + 44))

    def test_motion_strip_gif_and_legacy_stills(self):
        for duration in [970, 2780]:
            with self.subTest(duration=duration), output_dir() as out:
                elapsed = 0

                def capture(ms):
                    nonlocal elapsed
                    elapsed += ms
                    return Image.new("RGB", (24, 28), (elapsed // 20, 0, 0)), elapsed < duration

                row = snap.motion(out, "Test turn", capture)
                self.assertEqual(row[0][1].size, (384, 448))
                self.assertEqual(len(row), 8)
                self.assertEqual(row[0][0], "Test turn   0.10s")
                for ms in snap.STILLS:
                    with Image.open(out / f"motion_Test_turn_{ms / 1000:.2f}.png") as still:
                        self.assertEqual(still.getpixel((0, 0))[0], ms // 20)
                with Image.open(out / "motion_Test_turn.gif") as gif:
                    self.assertEqual(gif.info["loop"], 0)
                    times = [frame.info["duration"] for frame in ImageSequence.Iterator(gif)]
                    self.assertEqual(times, [100] * ((duration + 99) // 100 + 3))


if __name__ == "__main__":
    unittest.main()
