import sqlite3
import bcrypt
import os
from config import DB_FILE, SECRET_KEY


def get_connection():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    # Enable foreign keys
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    conn = get_connection()
    schema_path = os.path.join(os.path.dirname(__file__), "schema.sql")
    if os.path.exists(schema_path):
        with open(schema_path, "r", encoding="utf-8") as f:
            script = f.read()
            conn.executescript(script)
    
    seed_path = os.path.join(os.path.dirname(__file__), "seed.sql")
    if os.path.exists(seed_path):
        with open(seed_path, "r", encoding="utf-8") as f:
            script = f.read()
            conn.executescript(script)
    
    conn.commit()
    conn.close()


# ─── USER FUNCTIONS ──────────────────────────────────────────────────────────

def create_user(username, password):
    conn = get_connection()
    cursor = conn.cursor()
    password_hash = bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
    # Pick a random avatar color from a palette
    colors = ["#E74C3C", "#3498DB", "#2ECC71", "#9B59B6", "#F39C12",
              "#1ABC9C", "#E67E22", "#E91E63", "#00BCD4", "#FF5722"]
    import random
    color = random.choice(colors)
    try:
        cursor.execute(
            "INSERT INTO users (username, password_hash, avatar_color) VALUES (?, ?, ?)",
            (username, password_hash, color)
        )
        conn.commit()
        user_id = cursor.lastrowid
        return {"id": user_id, "username": username, "avatar_color": color}
    except sqlite3.IntegrityError:
        return None
    finally:
        conn.close()


def authenticate_user(username, password):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM users WHERE username = ?", (username,))
    user = cursor.fetchone()
    conn.close()
    if user and bcrypt.checkpw(password.encode(), user["password_hash"].encode()):
        return {"id": user["id"], "username": user["username"], "avatar_color": user["avatar_color"]}
    return None


def get_all_users():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, avatar_color, created_at FROM users ORDER BY username")
    users = cursor.fetchall()
    conn.close()
    result = []
    for u in users:
        d = dict(u)
        result.append(d)
    return result


# ─── ROOM FUNCTIONS ───────────────────────────────────────────────────────────

def get_all_rooms():
    conn = get_connection()
    cursor = conn.cursor()
    # Don't show DM rooms in the public list
    cursor.execute("SELECT * FROM chatrooms WHERE name NOT LIKE 'dm_%' ORDER BY name")
    rooms = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rooms]


def get_or_create_dm_room(user1_id, user2_id):
    id1, id2 = sorted([int(user1_id), int(user2_id)])
    room_name = f"dm_{id1}_{id2}"
    
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM chatrooms WHERE name = ?", (room_name,))
    room = cursor.fetchone()
    
    if not room:
        cursor.execute("INSERT INTO chatrooms (name, description) VALUES (?, ?)", 
                       (room_name, "Direct Message"))
        conn.commit()
        room_id = cursor.lastrowid
        cursor.execute("SELECT * FROM chatrooms WHERE id = ?", (room_id,))
        room = cursor.fetchone()
        
    conn.close()
    return dict(room)



# ─── MESSAGE FUNCTIONS ────────────────────────────────────────────────────────

def get_room_messages(room_id, limit=100):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT m.id, m.room_id, m.content, m.sent_at,
               u.id AS user_id, u.username, u.avatar_color
        FROM messages m
        JOIN users u ON m.user_id = u.id
        WHERE m.room_id = ?
        ORDER BY m.sent_at ASC
        LIMIT ?
    """, (room_id, limit))
    messages = cursor.fetchall()
    conn.close()
    return [dict(msg) for msg in messages]


def save_message(room_id, user_id, content):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO messages (room_id, user_id, content) VALUES (?, ?, ?)",
        (room_id, user_id, content)
    )
    conn.commit()
    msg_id = cursor.lastrowid
    # Fetch back with user info
    cursor.execute("""
        SELECT m.id, m.room_id, m.content, m.sent_at,
               u.id AS user_id, u.username, u.avatar_color
        FROM messages m
        JOIN users u ON m.user_id = u.id
        WHERE m.id = ?
    """, (msg_id,))
    message = cursor.fetchone()
    conn.close()
    if message:
        return dict(message)
    return None


def search_messages(room_id, query):
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT m.id, m.room_id, m.content, m.sent_at,
               u.id AS user_id, u.username, u.avatar_color
        FROM messages m
        JOIN users u ON m.user_id = u.id
        WHERE m.room_id = ? AND m.content LIKE ?
        ORDER BY m.sent_at ASC
    """, (room_id, f"%{query}%"))
    messages = cursor.fetchall()
    conn.close()
    return [dict(msg) for msg in messages]
