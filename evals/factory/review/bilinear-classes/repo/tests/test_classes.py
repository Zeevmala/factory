import pytest

from landcover.classes import CLASSES, NODATA, name_of


def test_the_legend_has_no_code_for_nodata() -> None:
    assert NODATA not in CLASSES


def test_an_unknown_code_is_an_error() -> None:
    assert name_of(20) == "sand"
    with pytest.raises(KeyError):
        name_of(15)
