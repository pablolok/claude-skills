"""The independently shipped command readers use the same cases."""

from pathlib import Path
import unittest


SKILLS = Path(__file__).resolve().parents[1] / "skills"


class TestCommandOutcomeCases(unittest.TestCase):
    def test_the_two_copies_are_the_same(self) -> None:
        panel = SKILLS / "savvy-progress" / "hooks" / "outcome-cases.fixture.ts"
        relay = SKILLS / "savvy-flow" / "scripts" / "outcome-cases.fixture.mjs"
        self.assertEqual(panel.read_text(encoding="utf-8"), relay.read_text(encoding="utf-8"))
