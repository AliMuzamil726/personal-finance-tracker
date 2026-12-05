"""Personal Finance Tracker API - FastAPI + SQLite.

Production features: JWT authentication (HS256), PBKDF2 password hashing,
Pydantic validation, pagination/search/sort, CSV export.
Seeded login: admin / admin123 (change via ADMIN_USERNAME / ADMIN_PASSWORD).
"""
import csv
import hashlib
import hmac
import io
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from datetime import date as date_type
from typing import Literal

import jwt
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field, field_validator

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_env_file():
    """Load KEY=VALUE pairs from backend/.env or ../.env (existing env wins)."""
    for path in (os.path.join(BASE_DIR, ".env"),
                 os.path.join(os.path.dirname(BASE_DIR), ".env")):
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file()

DB_PATH = os.environ.get("DATABASE_PATH") or os.path.join(BASE_DIR, "finance.db")
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-only-change-me-finance-secret")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.environ.get("JWT_EXPIRE_MINUTES", "1440"))
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "admin123")

app = FastAPI(title="Personal Finance Tracker API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Return clear 400 responses for invalid input instead of raw 422 payloads."""
    messages = []
    for err in exc.errors():
        loc = ".".join(str(part) for part in err["loc"] if part != "body")
        messages.append(f"{loc}: {err['msg']}" if loc else err["msg"])
    return JSONResponse(status_code=400,
                        content={"detail": "; ".join(messages) or "Invalid input"})


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def rows(cursor):
    return [dict(r) for r in cursor.fetchall()]



# ---------- Authentication (JWT + PBKDF2) ----------
def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 260_000)
    return f"pbkdf2_sha256$260000${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _algo, iterations, salt, expected = stored.split("$")
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt), int(iterations))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest.hex(), expected)


def create_access_token(user) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user["username"],
        "user_id": user["id"],
        "role": user["role"],
        "iat": now,
        "exp": now + timedelta(minutes=JWT_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def require_auth(authorization: str | None = Header(default=None)):
    """Dependency protecting every /api route except health and login."""
    unauthorized = HTTPException(
        401, "Not authenticated. Please log in.",
        headers={"WWW-Authenticate": "Bearer"})
    if not authorization or not authorization.lower().startswith("bearer "):
        raise unauthorized
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token. Please log in again.",
                            headers={"WWW-Authenticate": "Bearer"})
    username = payload.get("sub")
    if not username:
        raise unauthorized
    conn = get_db()
    user = conn.execute(
        "SELECT id, username, role FROM users WHERE username=?", (username,)).fetchone()
    conn.close()
    if not user:
        raise unauthorized
    return dict(user)


def init_db():
    conn = get_db()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'admin',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK (type IN ('income','expense')),
            color TEXT NOT NULL DEFAULT '#0f766e',
            UNIQUE(name)
        );
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL CHECK (type IN ('income','expense')),
            category TEXT NOT NULL,
            amount REAL NOT NULL CHECK (amount > 0),
            date TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        """
    )
    # Unique category name also for databases created by older versions.
    try:
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name ON categories(name)")
    except sqlite3.IntegrityError:
        pass
    if not conn.execute("SELECT 1 FROM users WHERE username=?",
                        (ADMIN_USERNAME,)).fetchone():
        conn.execute(
            "INSERT INTO users(username, password_hash, role) VALUES(?,?,?)",
            (ADMIN_USERNAME, hash_password(ADMIN_PASSWORD), "admin"))
    if conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0] == 0:
        cats = [
            ("Salary", "income", "#0f766e"), ("Freelance", "income", "#15803d"),
            ("Business", "income", "#0369a1"), ("Other Income", "income", "#7c3aed"),
            ("Food", "expense", "#dc2626"), ("Transport", "expense", "#ea580c"),
            ("Hostel & Rent", "expense", "#b45309"), ("Utilities", "expense", "#0891b2"),
            ("Education", "expense", "#2563eb"), ("Health", "expense", "#db2777"),
            ("Shopping", "expense", "#9333ea"), ("Mobile & Internet", "expense", "#475569"),
            ("Family Support", "expense", "#65a30d"), ("Other", "expense", "#64748b"),
        ]
        conn.executemany("INSERT INTO categories(name,type,color) VALUES(?,?,?)", cats)

    if conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0] == 0:
        today = date.today()

        def d(days_ago):
            return (today - timedelta(days=days_ago)).isoformat()

        # (type, category, amount PKR, days_ago, description, method)
        seed = [
            ("income", "Salary", 85000, 2, "Monthly salary - SAWiE Limited", "Bank Transfer"),
            ("income", "Freelance", 45000, 6, "Dashboard project payment - Lahore client", "Bank Transfer"),
            ("income", "Freelance", 28000, 18, "Restaurant website advance", "EasyPaisa"),
            ("income", "Salary", 85000, 32, "Monthly salary - SAWiE Limited", "Bank Transfer"),
            ("income", "Freelance", 38000, 40, "School management system payment", "JazzCash"),
            ("income", "Salary", 80000, 63, "Monthly salary - SAWiE Limited", "Bank Transfer"),
            ("income", "Other Income", 12000, 70, "Sold old laptop accessories", "Cash"),
            ("expense", "Hostel & Rent", 15000, 1, "Iqbal Hostel monthly dues, Multan", "Cash"),
            ("expense", "Food", 1450, 1, "Chicken biryani and raita with friends", "Cash"),
            ("expense", "Transport", 900, 2, "Rickshaw and bus fare to university", "Cash"),
            ("expense", "Mobile & Internet", 1800, 3, "Monthly mobile package and hostel Wi-Fi share", "EasyPaisa"),
            ("expense", "Food", 6200, 4, "Weekly groceries from local store", "Debit Card"),
            ("expense", "Family Support", 20000, 5, "Sent home to Karor Lal Esan", "Bank Transfer"),
            ("expense", "Education", 4500, 7, "Semester notes, printing and lab manual", "Cash"),
            ("expense", "Utilities", 3200, 9, "Electricity bill share", "EasyPaisa"),
            ("expense", "Shopping", 6800, 11, "Shirt and shoes from Multan bazaar", "Debit Card"),
            ("expense", "Transport", 5500, 13, "Bus ticket Multan to home and back", "Cash"),
            ("expense", "Food", 980, 14, "Tea and keema dinner", "Cash"),
            ("expense", "Health", 2500, 16, "Clinic visit and medicine", "Cash"),
            ("expense", "Hostel & Rent", 15000, 31, "Iqbal Hostel monthly dues, Multan", "Cash"),
            ("expense", "Food", 8900, 35, "Mess and groceries", "Debit Card"),
            ("expense", "Family Support", 15000, 36, "Sent home", "Bank Transfer"),
            ("expense", "Mobile & Internet", 1800, 38, "Mobile package", "JazzCash"),
            ("expense", "Education", 12000, 44, "Course fee - web development", "Debit Card"),
            ("expense", "Transport", 4200, 47, "Fuel and local travel", "Cash"),
            ("expense", "Hostel & Rent", 14000, 61, "Hostel dues", "Cash"),
            ("expense", "Food", 7600, 66, "Mess and groceries", "Cash"),
            ("expense", "Utilities", 2800, 68, "Electricity and water share", "EasyPaisa"),
            ("expense", "Shopping", 3900, 72, "Winter jacket", "Debit Card"),
        ]
        conn.executemany(
            "INSERT INTO transactions(type,category,amount,date,description,payment_method)"
            " VALUES(?,?,?,?,?,?)",
            [(t, c, a, d(days), desc, m) for t, c, a, days, desc, m in seed],
        )
    conn.commit()
    conn.close()


init_db()


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("username")
    @classmethod
    def strip_username(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("username is required")
        return v


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    type: Literal["income", "expense"]
    color: str = Field(default="#0f766e", pattern=r"^#[0-9a-fA-F]{6}$")

    @field_validator("name")
    @classmethod
    def strip_name(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("category name is required")
        return v


class TransactionIn(BaseModel):
    type: Literal["income", "expense"]
    category: str = Field(min_length=1, max_length=80)
    amount: float = Field(gt=0, le=1_000_000_000_000)
    date: date_type
    description: str = Field(default="", max_length=500)
    payment_method: Literal[
        "Cash", "Bank Transfer", "Debit Card", "EasyPaisa", "JazzCash"] = "Cash"

    @field_validator("category", "description")
    @classmethod
    def strip_text(cls, v):
        return v.strip()

    @field_validator("category")
    @classmethod
    def category_required(cls, v):
        if not v:
            raise ValueError("category is required")
        return v


def ensure_category_exists(type_: str, category: str):
    """Referenced-id style check: the category must exist for this type."""
    conn = get_db()
    found = conn.execute(
        "SELECT 1 FROM categories WHERE name=? AND type=?",
        (category, type_)).fetchone()
    conn.close()
    if not found:
        raise HTTPException(
            400, f"Category '{category}' does not exist for type '{type_}'. "
                 "Create the category first.")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "personal-finance-tracker", "database": "sqlite"}


@app.post("/api/auth/login")
def login(payload: LoginIn):
    conn = get_db()
    user = conn.execute("SELECT * FROM users WHERE username=?",
                        (payload.username,)).fetchone()
    conn.close()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(401, "Invalid username or password")
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "expires_in": JWT_EXPIRE_MINUTES * 60,
        "user": {"id": user["id"], "username": user["username"], "role": user["role"]},
    }


@app.get("/api/auth/me")
def me(user=Depends(require_auth)):
    return user


@app.get("/api/dashboard", dependencies=[Depends(require_auth)])
def dashboard():
    conn = get_db()
    totals = {
        r["type"]: r["total"]
        for r in conn.execute(
            "SELECT type, COALESCE(SUM(amount),0) total FROM transactions GROUP BY type"
        )
    }
    income = totals.get("income", 0)
    expense = totals.get("expense", 0)
    month = date.today().strftime("%Y-%m")
    month_totals = {
        r["type"]: r["total"]
        for r in conn.execute(
            "SELECT type, COALESCE(SUM(amount),0) total FROM transactions"
            " WHERE substr(date,1,7)=? GROUP BY type",
            (month,),
        )
    }
    by_category = rows(conn.execute(
        "SELECT category, type, SUM(amount) total, COUNT(*) count FROM transactions"
        " GROUP BY category, type ORDER BY total DESC"
    ))
    trend = rows(conn.execute(
        "SELECT substr(date,1,7) month,"
        " SUM(CASE WHEN type='income' THEN amount ELSE 0 END) income,"
        " SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) expense"
        " FROM transactions GROUP BY month ORDER BY month DESC LIMIT 6"
    ))[::-1]
    recent = rows(conn.execute(
        "SELECT * FROM transactions ORDER BY date DESC, id DESC LIMIT 8"
    ))
    count = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    cat_count = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
    conn.close()
    return {
        "total_income": income,
        "total_expense": expense,
        "balance": income - expense,
        "savings_rate": round((income - expense) / income * 100, 1) if income else 0,
        "income_this_month": month_totals.get("income", 0),
        "expense_this_month": month_totals.get("expense", 0),
        "transaction_count": count,
        "category_count": cat_count,
        "by_category": by_category,
        "monthly_trend": trend,
        "recent": recent,
    }


# ---------- Categories CRUD ----------
@app.get("/api/categories", dependencies=[Depends(require_auth)])
def list_categories(type: str = Query(default="")):
    conn = get_db()
    if type:
        data = rows(conn.execute(
            "SELECT * FROM categories WHERE type=? ORDER BY name", (type,)))
    else:
        data = rows(conn.execute("SELECT * FROM categories ORDER BY type, name"))
    conn.close()
    return data


@app.post("/api/categories", status_code=201, dependencies=[Depends(require_auth)])
def create_category(payload: CategoryIn):
    conn = get_db()
    try:
        cur = conn.execute(
            "INSERT INTO categories(name,type,color) VALUES(?,?,?)",
            (payload.name.strip(), payload.type, payload.color),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(409, "A category with this name already exists")
    item = dict(conn.execute("SELECT * FROM categories WHERE id=?", (cur.lastrowid,)).fetchone())
    conn.close()
    return item


@app.put("/api/categories/{category_id}", dependencies=[Depends(require_auth)])
def update_category(category_id: int, payload: CategoryIn):
    conn = get_db()
    old = conn.execute("SELECT * FROM categories WHERE id=?", (category_id,)).fetchone()
    if not old:
        conn.close()
        raise HTTPException(404, "Category not found")
    try:
        conn.execute(
            "UPDATE categories SET name=?, type=?, color=? WHERE id=?",
            (payload.name.strip(), payload.type, payload.color, category_id),
        )
        # Keep existing transactions in sync when a category is renamed.
        conn.execute(
            "UPDATE transactions SET category=?, type=? WHERE category=? AND type=?",
            (payload.name.strip(), payload.type, old["name"], old["type"]),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(409, "A category with this name already exists")
    item = dict(conn.execute("SELECT * FROM categories WHERE id=?", (category_id,)).fetchone())
    conn.close()
    return item


@app.delete("/api/categories/{category_id}", dependencies=[Depends(require_auth)])
def delete_category(category_id: int):
    conn = get_db()
    cur = conn.execute("DELETE FROM categories WHERE id=?", (category_id,))
    conn.commit()
    conn.close()
    if cur.rowcount == 0:
        raise HTTPException(404, "Category not found")
    return {"deleted": True, "id": category_id}


# ---------- Transactions CRUD ----------
TX_SORT_COLUMNS = {
    "id": "id", "date": "date", "amount": "amount", "category": "category",
    "type": "type", "description": "description", "payment_method": "payment_method",
}
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _transaction_filters(search, type, category, month):
    if type and type not in ("income", "expense"):
        raise HTTPException(400, "type must be 'income' or 'expense'")
    if month and not MONTH_RE.match(month):
        raise HTTPException(400, "month must be in YYYY-MM format")
    where, params = ["1=1"], []
    if search:
        where.append("(description LIKE ? OR category LIKE ? OR payment_method LIKE ?)")
        params += [f"%{search}%"] * 3
    if type:
        where.append("type=?")
        params.append(type)
    if category:
        where.append("category=?")
        params.append(category)
    if month:
        where.append("substr(date,1,7)=?")
        params.append(month)
    return " AND ".join(where), params


@app.get("/api/transactions", dependencies=[Depends(require_auth)])
def list_transactions(search: str = "", type: str = "", category: str = "",
                      month: str = "", page: int = Query(default=1, ge=1),
                      page_size: int = Query(default=10, ge=1, le=100),
                      sort_by: str = "date", sort_dir: str = "desc"):
    if sort_by not in TX_SORT_COLUMNS:
        raise HTTPException(
            400, f"sort_by must be one of: {', '.join(sorted(TX_SORT_COLUMNS))}")
    if sort_dir not in ("asc", "desc"):
        raise HTTPException(400, "sort_dir must be 'asc' or 'desc'")
    where, params = _transaction_filters(search, type, category, month)
    conn = get_db()
    total = conn.execute(
        f"SELECT COUNT(*) FROM transactions WHERE {where}", params).fetchone()[0]
    items = rows(conn.execute(
        f"SELECT * FROM transactions WHERE {where}"
        f" ORDER BY {TX_SORT_COLUMNS[sort_by]} {sort_dir.upper()}, id DESC"
        " LIMIT ? OFFSET ?",
        (*params, page_size, (page - 1) * page_size)))
    conn.close()
    return {"items": items, "total": total, "page": page, "page_size": page_size,
            "total_pages": max(1, -(-total // page_size))}


@app.get("/api/transactions/export.csv", dependencies=[Depends(require_auth)])
def export_transactions_csv(search: str = "", type: str = "", category: str = "",
                            month: str = ""):
    where, params = _transaction_filters(search, type, category, month)
    conn = get_db()
    data = rows(conn.execute(
        f"SELECT * FROM transactions WHERE {where} ORDER BY date DESC, id DESC", params))
    conn.close()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "type", "category", "amount", "date", "description",
                     "payment_method", "created_at"])
    for t in data:
        writer.writerow([t["id"], t["type"], t["category"], t["amount"], t["date"],
                         t["description"], t["payment_method"], t["created_at"]])
    return Response(
        content=output.getvalue(), media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="transactions.csv"'})


@app.post("/api/transactions", status_code=201, dependencies=[Depends(require_auth)])
def create_transaction(payload: TransactionIn):
    ensure_category_exists(payload.type, payload.category)
    conn = get_db()
    cur = conn.execute(
        "INSERT INTO transactions(type,category,amount,date,description,payment_method)"
        " VALUES(?,?,?,?,?,?)",
        (payload.type, payload.category, payload.amount, payload.date.isoformat(),
         payload.description, payload.payment_method),
    )
    conn.commit()
    item = dict(conn.execute("SELECT * FROM transactions WHERE id=?", (cur.lastrowid,)).fetchone())
    conn.close()
    return item


@app.put("/api/transactions/{transaction_id}", dependencies=[Depends(require_auth)])
def update_transaction(transaction_id: int, payload: TransactionIn):
    conn = get_db()
    old = conn.execute("SELECT * FROM transactions WHERE id=?",
                       (transaction_id,)).fetchone()
    conn.close()
    if not old:
        raise HTTPException(404, "Transaction not found")
    ensure_category_exists(payload.type, payload.category)
    conn = get_db()
    conn.execute(
        "UPDATE transactions SET type=?, category=?, amount=?, date=?, description=?,"
        " payment_method=? WHERE id=?",
        (payload.type, payload.category, payload.amount, payload.date.isoformat(),
         payload.description, payload.payment_method, transaction_id),
    )
    conn.commit()
    item = dict(conn.execute("SELECT * FROM transactions WHERE id=?", (transaction_id,)).fetchone())
    conn.close()
    return item


@app.delete("/api/transactions/{transaction_id}", dependencies=[Depends(require_auth)])
def delete_transaction(transaction_id: int):
    conn = get_db()
    cur = conn.execute("DELETE FROM transactions WHERE id=?", (transaction_id,))
    conn.commit()
    conn.close()
    if cur.rowcount == 0:
        raise HTTPException(404, "Transaction not found")
    return {"deleted": True, "id": transaction_id}


# ---------- Monthly report (domain workflow) ----------
@app.get("/api/reports/monthly", dependencies=[Depends(require_auth)])
def monthly_report(month: str = Query(default="")):
    month = month or date.today().strftime("%Y-%m")
    if not MONTH_RE.match(month):
        raise HTTPException(400, "month must be in YYYY-MM format")
    conn = get_db()
    totals = {
        r["type"]: r["total"]
        for r in conn.execute(
            "SELECT type, COALESCE(SUM(amount),0) total FROM transactions"
            " WHERE substr(date,1,7)=? GROUP BY type",
            (month,),
        )
    }
    income_by = rows(conn.execute(
        "SELECT category, SUM(amount) total, COUNT(*) count FROM transactions"
        " WHERE substr(date,1,7)=? AND type='income' GROUP BY category ORDER BY total DESC",
        (month,),
    ))
    expense_by = rows(conn.execute(
        "SELECT category, SUM(amount) total, COUNT(*) count FROM transactions"
        " WHERE substr(date,1,7)=? AND type='expense' GROUP BY category ORDER BY total DESC",
        (month,),
    ))
    count = conn.execute(
        "SELECT COUNT(*) FROM transactions WHERE substr(date,1,7)=?", (month,)
    ).fetchone()[0]
    top_expense = conn.execute(
        "SELECT * FROM transactions WHERE substr(date,1,7)=? AND type='expense'"
        " ORDER BY amount DESC LIMIT 1",
        (month,),
    ).fetchone()
    conn.close()
    income, expense = totals.get("income", 0), totals.get("expense", 0)
    return {
        "month": month,
        "total_income": income,
        "total_expense": expense,
        "balance": income - expense,
        "savings_rate": round((income - expense) / income * 100, 1) if income else 0,
        "transaction_count": count,
        "income_by_category": income_by,
        "expense_by_category": expense_by,
        "top_expense": dict(top_expense) if top_expense else None,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
