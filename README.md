# Personal Finance Tracker

A full-stack personal finance app for tracking income and expenses in Pakistani Rupees (PKR), with categories and a monthly report showing income vs expenses, balance and savings rate.

## Login

- Username: `admin`
- Password: `admin123`

The admin user is seeded automatically on first run. Change it with the `ADMIN_USERNAME` / `ADMIN_PASSWORD` environment variables (see `.env.example`) before using the app for real data. All API routes except `/api/health` and `/api/auth/login` require a JWT bearer token; the frontend stores the token in `localStorage` and sends it as an `Authorization` header.

## Features

- **Authentication** — login page, JWT tokens (HS256, PyJWT, configurable expiry), PBKDF2-HMAC password hashing with per-user salt, route guard and logout.
- **Dashboard** — total balance, total income/expenses, this-month figures, savings rate, a 6-month income-vs-expenses bar chart, top expense categories and recent transactions. All numbers are computed from the database.
- **Transactions (CRUD)** — add, edit, delete and search income/expense entries; filter by type. Server-side **pagination, search and sorting** (`page`, `page_size`, `search`, `sort_by`, `sort_dir`) with Previous/Next controls, plus **CSV export** of the filtered list. Fields: type, category, amount, date, description, payment method (Cash, Bank Transfer, Debit Card, EasyPaisa, JazzCash).
- **Categories (CRUD)** — manage income/expense categories with colours. Category names are unique (duplicates return HTTP 409). Renaming a category also renames it on existing transactions.
- **Monthly Report** — pick any month to see income vs expenses by category, balance, savings rate, transaction count and the largest expense.
- **Validation** — Pydantic validation on every input (required fields, amount > 0, valid dates, known category for the transaction type) with clear 400 / 401 / 404 / 409 errors. SQLite foreign keys are enforced (`PRAGMA foreign_keys=ON`).
- **Seed data** — on first run the SQLite database is created automatically with realistic sample data (salary, freelance income, hostel dues, food, transport, family support, etc.) dated relative to today, so the dashboard and report look alive immediately.

## Tech Stack

- Frontend: React + Vite + JavaScript + Tailwind CSS (single-page app, dark zinc sidebar fintech theme with a balance card and category spending bars)
- Backend: Python FastAPI with REST APIs, PyJWT for authentication
- Database: SQLite (Python standard library `sqlite3`, auto-created as `backend/finance.db`)

## Quick Start (Windows)

Double-click **`START_PERSONAL_FINANCE_TRACKER.bat`**. It checks Python/Node, creates the backend virtual environment, installs libraries, starts the backend (port 8000) and frontend (port 5173), and opens http://127.0.0.1:5173 in your browser. Log in with `admin` / `admin123`.

## Manual Setup

Backend:

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate   |   Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Frontend (in a second terminal):

```bash
cd frontend
npm install
npm run dev
```

Then open http://127.0.0.1:5173 and log in with `admin` / `admin123`. The Vite dev server proxies `/api` requests to the backend on port 8000.

## Configuration

Copy `.env.example` to `.env` (project root or `backend/`) to change settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `JWT_SECRET` | dev-only default | Secret used to sign JWT tokens — **change before real use** |
| `JWT_EXPIRE_MINUTES` | `1440` | Token lifetime in minutes |
| `ADMIN_USERNAME` | `admin` | Seeded admin username |
| `ADMIN_PASSWORD` | `admin123` | Seeded admin password |
| `DATABASE_PATH` | `backend/finance.db` | SQLite database path |

## API Endpoints

All endpoints except health and login require `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check (public) |
| POST | `/api/auth/login` | Log in, returns JWT access token |
| GET | `/api/auth/me` | Current logged-in user |
| GET | `/api/dashboard` | Totals, balance, savings rate, monthly trend, recent transactions |
| GET | `/api/transactions?search=&type=&category=&month=&page=&page_size=&sort_by=&sort_dir=` | Paginated list: `{items, total, page, page_size}` |
| GET | `/api/transactions/export.csv?search=&type=&category=&month=` | Download filtered transactions as CSV |
| POST | `/api/transactions` | Create transaction |
| PUT | `/api/transactions/{id}` | Update transaction |
| DELETE | `/api/transactions/{id}` | Delete transaction |
| GET | `/api/categories?type=` | List categories |
| POST | `/api/categories` | Create category (409 on duplicate name) |
| PUT | `/api/categories/{id}` | Update category (renames on transactions too) |
| DELETE | `/api/categories/{id}` | Delete category |
| GET | `/api/reports/monthly?month=YYYY-MM` | Monthly income/expense report by category |

Interactive API docs are available at http://127.0.0.1:8000/docs while the backend is running.

## Tests

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests/test_api.py -q
```

Tests run against a temporary SQLite database and cover health, login (ok/wrong), 401/200 auth behaviour, the transaction + monthly-report workflow (including savings rate), validation errors, pagination/search/sort and CSV export.

## Project Structure

```
personal-finance-tracker/
├── START_PERSONAL_FINANCE_TRACKER.bat
├── .env.example
├── backend/
│   ├── main.py               # FastAPI app, auth, SQLite schema + seed data
│   ├── requirements.txt
│   ├── requirements-dev.txt  # pytest + httpx for tests
│   └── tests/test_api.py
└── frontend/
    ├── package.json
    ├── vite.config.js        # /api proxy to localhost:8000
    ├── tailwind.config.js
    └── src/
        ├── main.jsx
        ├── App.jsx           # Login, Dashboard, Transactions, Categories, Monthly Report
        └── index.css
```

To reset the data, stop the backend and delete `backend/finance.db`; it will be recreated with seed data (and the admin user) on the next start.
