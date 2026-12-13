"""Browser-independent regressions for the snapshot outputs."""
import sys
import unittest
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
