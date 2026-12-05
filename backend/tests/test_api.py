"""API tests for the Personal Finance Tracker (temp SQLite DB, no real data)."""
import os
import sys
import tempfile

# Point the app at a throwaway database BEFORE importing it.
_tmp = tempfile.mkdtemp(prefix="finance-test-")
os.environ["DATABASE_PATH"] = os.path.join(_tmp, "test-finance.db")
os.environ["JWT_SECRET"] = "test-secret-key-at-least-32-characters-long"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


@pytest.fixture(scope="module")
def auth_headers():
    res = client.post("/api/auth/login",
                      json={"username": "admin", "password": "admin123"})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health_is_public():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_login_ok_and_me(auth_headers):
    res = client.get("/api/auth/me", headers=auth_headers)
    assert res.status_code == 200
    assert res.json()["username"] == "admin"


def test_login_wrong_password():
    res = client.post("/api/auth/login",
                      json={"username": "admin", "password": "wrong"})
    assert res.status_code == 401


def test_protected_routes_require_token():
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/transactions").status_code == 401
    assert client.get("/api/transactions/export.csv").status_code == 401
    bad = {"Authorization": "Bearer not-a-real-token"}
    assert client.get("/api/dashboard", headers=bad).status_code == 401


def test_dashboard_with_token(auth_headers):
    res = client.get("/api/dashboard", headers=auth_headers)
    assert res.status_code == 200
    assert "savings_rate" in res.json()


def test_transaction_and_monthly_report_workflow(auth_headers):
    # Use an old month so seed data cannot interfere with the totals.
    income = client.post("/api/transactions", headers=auth_headers, json={
        "type": "income", "category": "Salary", "amount": 100000,
        "date": "2020-01-05", "description": "Workflow salary",
        "payment_method": "Bank Transfer"})
    assert income.status_code == 201
    expense = client.post("/api/transactions", headers=auth_headers, json={
        "type": "expense", "category": "Food", "amount": 25000,
        "date": "2020-01-10", "description": "Workflow groceries",
        "payment_method": "Cash"})
    assert expense.status_code == 201

    report = client.get("/api/reports/monthly?month=2020-01",
                        headers=auth_headers).json()
    assert report["total_income"] == 100000
    assert report["total_expense"] == 25000
    assert report["balance"] == 75000
    assert report["savings_rate"] == 75.0
    assert report["top_expense"]["description"] == "Workflow groceries"


def test_validation_errors(auth_headers):
    # Amount must be > 0.
    res = client.post("/api/transactions", headers=auth_headers, json={
        "type": "expense", "category": "Food", "amount": -5,
        "date": "2020-01-10", "description": "bad", "payment_method": "Cash"})
    assert res.status_code == 400
    # Invalid date.
    res = client.post("/api/transactions", headers=auth_headers, json={
        "type": "expense", "category": "Food", "amount": 100,
        "date": "10-01-2020", "description": "bad", "payment_method": "Cash"})
    assert res.status_code == 400
    # Unknown category reference.
    res = client.post("/api/transactions", headers=auth_headers, json={
        "type": "expense", "category": "No Such Category", "amount": 100,
        "date": "2020-01-10", "description": "bad", "payment_method": "Cash"})
    assert res.status_code == 400
    # Duplicate category name -> 409.
    res = client.post("/api/categories", headers=auth_headers,
                      json={"name": "Food", "type": "expense"})
    assert res.status_code == 409
    # Deleting a missing record -> 404.
    res = client.delete("/api/transactions/999999", headers=auth_headers)
    assert res.status_code == 404


def test_pagination_search_and_sort(auth_headers):
    for amount in (300, 100, 200):
        res = client.post("/api/transactions", headers=auth_headers, json={
            "type": "expense", "category": "Transport", "amount": amount,
            "date": "2020-02-01", "description": "PaginationMarker ride",
            "payment_method": "Cash"})
        assert res.status_code == 201

    page1 = client.get(
        "/api/transactions?search=PaginationMarker&page=1&page_size=2"
        "&sort_by=amount&sort_dir=asc", headers=auth_headers).json()
    assert page1["total"] == 3
    assert page1["page"] == 1 and page1["page_size"] == 2
    assert [t["amount"] for t in page1["items"]] == [100, 200]

    page2 = client.get(
        "/api/transactions?search=PaginationMarker&page=2&page_size=2"
        "&sort_by=amount&sort_dir=asc", headers=auth_headers).json()
    assert [t["amount"] for t in page2["items"]] == [300]

    bad_sort = client.get("/api/transactions?sort_by=password",
                          headers=auth_headers)
    assert bad_sort.status_code == 400


def test_csv_export(auth_headers):
    res = client.get("/api/transactions/export.csv?search=PaginationMarker",
                     headers=auth_headers)
    assert res.status_code == 200
    assert "text/csv" in res.headers["content-type"]
    lines = res.text.strip().splitlines()
    assert lines[0].startswith("id,type,category,amount,date")
    assert len(lines) == 4  # header + 3 marker transactions
    assert "PaginationMarker ride" in res.text
