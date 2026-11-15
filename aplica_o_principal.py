from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import sqlite3
import os
import pandas as pd
from datetime import datetime
from typing import Optional, List

app = FastAPI(title="Personal Finance Analyzer", version="1.0.0")

DB_PATH = "data/pfa_database.db"
REPORTS_DIR = "reports"
os.makedirs("data", exist_ok=True)
os.makedirs(REPORTS_DIR, exist_ok=True)

def init_db():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        institution TEXT,
        type TEXT NOT NULL,
        initial_balance REAL DEFAULT 0.0,
        credit_limit REAL,
        closing_day INTEGER,
        due_day INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        type TEXT NOT NULL
    )
    """)
    
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS subcategories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER,
        name TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id)
    )
    """)
    
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        due_date TEXT,
        type TEXT NOT NULL,
        category_id INTEGER,
        subcategory_id INTEGER,
        account_id INTEGER,
        destination_account_id INTEGER,
        payment_method TEXT,
        status TEXT NOT NULL,
        is_recurring BOOLEAN DEFAULT 0,
        establishment TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (category_id) REFERENCES categories(id),
        FOREIGN KEY (account_id) REFERENCES accounts(id)
    )
    """)
    
    conn.commit()
    conn.close()

init_db()

@app.get("/", response_class=JSONResponse)
def read_root():
    return {
        "system": "Personal Finance Analyzer",
        "status": "Online",
        "mode": "Local Offline",
        "database": DB_PATH,
        "message": "Sistema rodando perfeitamente. Utilize a interface web ou endpoints da API."
    }

@app.get("/api/summary")
def get_financial_summary(month: Optional[str] = None):
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    if not month:
        month = datetime.now().strftime("%Y-%m")
        
    cursor.execute("""
    SELECT 
        SUM(CASE WHEN type = 'income' AND status IN ('paid', 'received') THEN amount ELSE 0 END) as total_income,
        SUM(CASE WHEN type = 'expense' AND status IN ('paid', 'pending') AND (destination_account_id IS NULL) THEN amount ELSE 0 END) as total_expense
    FROM transactions 
    WHERE strftime('%Y-%m', date) = ?
    """, (month,))
    
    res = cursor.fetchone()
    income = res["total_income"] or 0.0
    expense = res["total_expense"] or 0.0
    balance = income - expense
    
    cursor.execute("SELECT SUM(initial_balance) as total FROM accounts")
    acc_res = cursor.fetchone()
    total_bank = (acc_res["total"] or 0.0) + balance

    conn.close()
    
    return {
        "month": month,
        "total_available_balance": total_bank,
        "monthly_income": income,
        "monthly_expense": expense,
        "monthly_result": balance,
        "savings_rate": round((balance / income * 100) if income > 0 else 0.0, 2)
    }

@app.post("/api/transactions")
def create_transaction(
    description: str = Form(...),
    amount: float = Form(...),
    date: str = Form(...),
    type: str = Form(...),
    account_id: int = Form(...),
    category_id: Optional[int] = Form(None),
    status: str = Form("paid"),
    payment_method: str = Form("pix"),
    establishment: Optional[str] = Form(None),
    notes: Optional[str] = Form(None)
):
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("""
    INSERT INTO transactions (description, amount, date, type, account_id, category_id, status, payment_method, establishment, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (description, amount, date, type, account_id, category_id, status, payment_method, establishment, notes))
    conn.commit()
    conn.close()
    return {"status": "success", "message": "Lançamento cadastrado com sucesso."}

@app.get("/api/transactions")
def list_transactions():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM transactions ORDER BY date DESC LIMIT 100")
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]