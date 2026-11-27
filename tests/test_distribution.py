import io
import zipfile

import pytest

from scripts.build_battle import build, check_distribution


def test_offline_release_contains_runtime_and_no_development_controls(tmp_path):
    path = build(tmp_path / "pokeguess.zip")
    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        assert {
            "README.md",
            "battle/migrations/002.up.sql",
            "battle/data/partner-families.json",
            "web/assets/result-actions.js",
            "web/assets/fonts/field-text.woff",
            "web/assets/sprites/back/208.png",
            "web/assets/sprites/front/208.png",
        } <= names
        assert "package.json" not in names
        assert {n for n in names if n.startswith("web/assets/fonts/")} == {
            "web/assets/fonts/unicode.css", "web/assets/fonts/field-text.woff", "web/assets/fonts/field-last.woff",
            "web/assets/fonts/unifont-pixel.woff", "web/assets/fonts/unifont_upper-pixel.woff",
            "web/assets/fonts/dotgothic16-OFL.txt", "web/assets/fonts/unifont-OFL.txt",
        }
        check_distribution(archive)


@pytest.mark.parametrize("marker", [b"RESET TODAY", b"dev:set-xp"])
def test_development_controls_are_detected_in_packaged_text(marker):
    target = io.BytesIO()
    with zipfile.ZipFile(target, "w") as archive:
        archive.writestr("README.md", marker)
    with zipfile.ZipFile(target) as archive, pytest.raises(ValueError, match="Development control"):
        check_distribution(archive)
