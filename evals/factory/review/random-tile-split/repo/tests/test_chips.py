import pytest

from coastclf.chips import Chip, parse_chip


def test_a_chip_id_names_its_scene_row_and_column() -> None:
    assert parse_chip("T36SXA_r012_c034") == Chip(scene="T36SXA", row=12, col=34)


def test_a_malformed_id_is_an_error() -> None:
    with pytest.raises(ValueError):
        parse_chip("T36SXA-12-34")
