from app.core.safe_url import is_safe_public_http_url


def test_blocks_local_and_schemes():
    assert not is_safe_public_http_url("file:///etc/passwd")
    assert not is_safe_public_http_url("http://localhost/x")
    assert not is_safe_public_http_url("http://127.0.0.1/x")
    assert not is_safe_public_http_url("http://192.168.1.1/x")
    assert not is_safe_public_http_url("http://10.0.0.5/img.png")
    assert not is_safe_public_http_url("ftp://example.com/a")
    assert not is_safe_public_http_url("")


def test_allows_public_https():
    assert is_safe_public_http_url("https://images.openfoodfacts.org/images/products/1.jpg")
