from io import BytesIO


def test_csv_import_creates_products(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "1234"})
    client.post("/api/auth/login", json={"profile_id": 1, "pin": "1234"})
    client.post("/api/admin/unlock", json={"pin": "1234"})

    csv_body = (
        "name,barcode,store,category,unit\n"
        "Bio Haferdrink,4001234567890,Aldi Süd,Getränke,l\n"
        "Butter Toast,,Edeka,Brot,packung\n"
    ).encode("utf-8")
    res = client.post(
        "/api/admin/catalog/import-csv",
        files={"file": ("catalog.csv", BytesIO(csv_body), "text/csv")},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["created"] >= 2
    assert body["total"] >= 2

    products = client.get("/api/products?q=Haferdrink").json()
    assert any(p["name"] == "Bio Haferdrink" for p in products)
    hit = next(p for p in products if p["name"] == "Bio Haferdrink")
    assert hit["barcode"] == "4001234567890"
