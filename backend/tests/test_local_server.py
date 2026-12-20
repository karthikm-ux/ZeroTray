import pytest

from local_server import allowed_origin


@pytest.mark.parametrize(
    "origin",
    ["http://localhost:5173", "http://127.0.0.1:4199", "https://localhost", "zerotray://app"],
)
def test_local_pages_and_the_shop_app_may_call_the_dev_relay(origin):
    assert allowed_origin("local", origin) == origin


@pytest.mark.parametrize(
    "origin",
    [
        "https://evil.example",
        "http://localhost.evil.example",
        "http://127.0.0.1.evil.example:80",
        "zerotray://app.evil",
        "null",
        None,
    ],
)
def test_other_websites_get_no_cors_access(origin):
    assert allowed_origin("local", origin) is None


def test_an_explicit_list_allows_only_its_entries():
    setting = "https://a.example,https://b.example"
    assert allowed_origin(setting, "https://b.example") == "https://b.example"
    assert allowed_origin(setting, "https://c.example") is None


def test_star_is_kept_when_asked_for():
    assert allowed_origin("*", "https://anything.example") == "*"
