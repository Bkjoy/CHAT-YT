import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "reviews.db"
UNLOCK_DB_PATH = Path(__file__).resolve().parent / "pipeline_unlocks.db"
GMAIL_PATTERN = re.compile(r"^[a-zA-Z0-9._%+-]+@(gmail\.com|googlemail\.com)$", re.IGNORECASE)
EMAIL_PATTERN = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_reviews_db() -> None:
    with _get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                gmail TEXT NOT NULL,
                rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
                comment TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def validate_gmail(email: str) -> str:
    cleaned = (email or "").strip().lower()
    if not GMAIL_PATTERN.match(cleaned):
        raise ValueError("Please enter a valid Gmail address (e.g. yourname@gmail.com).")
    return cleaned


def add_review(name: str, gmail: str, rating: int, comment: str) -> dict:
    clean_name = (name or "").strip()
    if len(clean_name) < 2 or len(clean_name) > 60:
        raise ValueError("Name must be between 2 and 60 characters.")

    clean_gmail = validate_gmail(gmail)

    if not isinstance(rating, int) or rating < 1 or rating > 5:
        raise ValueError("Rating must be between 1 and 5 stars.")

    clean_comment = (comment or "").strip()
    if len(clean_comment) < 5 or len(clean_comment) > 1500:
        raise ValueError("Review must be between 5 and 1500 characters.")

    created_at = datetime.now(timezone.utc).isoformat()
    init_reviews_db()

    with _get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO reviews (name, gmail, rating, comment, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (clean_name, clean_gmail, rating, clean_comment, created_at),
        )
        review_id = cursor.lastrowid
        conn.commit()

    # Return only public fields — never leak gmail in public responses
    return {
        "id": review_id,
        "name": clean_name,
        "rating": rating,
        "comment": clean_comment,
        "created_at": created_at,
    }


def list_reviews(include_email: bool = False) -> dict:
    init_reviews_db()
    with _get_conn() as conn:
        rows = conn.execute(
            "SELECT id, name, gmail, rating, comment, created_at FROM reviews ORDER BY id DESC"
        ).fetchall()

    breakdown = {str(star): 0 for star in range(1, 6)}
    total_rating = 0
    items = []

    for row in rows:
        star = int(row["rating"])
        breakdown[str(star)] = breakdown.get(str(star), 0) + 1
        total_rating += star

        entry = {
            "id": row["id"],
            "name": row["name"],
            "rating": star,
            "comment": row["comment"],
            "created_at": row["created_at"],
        }
        if include_email:
            entry["gmail"] = row["gmail"]
        items.append(entry)

    total_reviews = len(items)
    average_rating = round(total_rating / total_reviews, 2) if total_reviews else 0.0

    return {
        "total_reviews": total_reviews,
        "average_rating": average_rating,
        "breakdown": breakdown,
        "reviews": items,
    }


def _get_unlock_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(UNLOCK_DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS pipeline_unlocks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def record_pipeline_unlock(email: str) -> dict:
    cleaned = (email or "").strip().lower()
    if not EMAIL_PATTERN.match(cleaned) or len(cleaned) > 120:
        raise ValueError("Please enter a valid email address.")

    created_at = datetime.now(timezone.utc).isoformat()
    with _get_unlock_conn() as conn:
        conn.execute(
            "INSERT INTO pipeline_unlocks (email, created_at) VALUES (?, ?)",
            (cleaned, created_at),
        )
        conn.commit()

    return {"ok": True, "email": cleaned, "created_at": created_at}


def list_pipeline_unlocks() -> list[dict]:
    with _get_unlock_conn() as conn:
        rows = conn.execute(
            "SELECT id, email, created_at FROM pipeline_unlocks ORDER BY id DESC"
        ).fetchall()
    return [{"id": r["id"], "email": r["email"], "created_at": r["created_at"]} for r in rows]
