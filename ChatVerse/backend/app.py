

from flask import Flask, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit, join_room, leave_room
from flask_cors import CORS
import models
from config import SECRET_KEY
import os

app = Flask(__name__, static_folder="../frontend", static_url_path="")
app.config["SECRET_KEY"] = SECRET_KEY
CORS(app, resources={r"/*": {"origins": "*"}})
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

# Initialize SQLite Database
models.init_db()

# Track online users: {user_id: {"username": "", "rooms": []}}
online_users = {}


# ─── SERVE FRONTEND ───────────────────────────────────────────────────────────

@app.route("/")
def index():
    return send_from_directory(app.static_folder, "index.html")

@app.route("/chat")
def chat():
    return send_from_directory(app.static_folder, "chat.html")


# ─── AUTH ROUTES ──────────────────────────────────────────────────────────────

@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json()
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return jsonify({"error": "Username and password required"}), 400
    if len(username) < 3:
        return jsonify({"error": "Username must be at least 3 characters"}), 400
    if len(password) < 4:
        return jsonify({"error": "Password must be at least 4 characters"}), 400
    user = models.create_user(username, password)
    if not user:
        return jsonify({"error": "Username already taken"}), 409
    return jsonify({"user": user}), 201


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json()
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    user = models.authenticate_user(username, password)
    if not user:
        return jsonify({"error": "Invalid username or password"}), 401
    return jsonify({"user": user}), 200


# ─── USER ROUTES ──────────────────────────────────────────────────────────────

@app.route("/api/users", methods=["GET"])
def get_users():
    return jsonify(models.get_all_users())


# ─── ROOM ROUTES ──────────────────────────────────────────────────────────────

@app.route("/api/rooms", methods=["GET"])
def get_rooms():
    return jsonify(models.get_all_rooms())


@app.route("/api/rooms/<int:room_id>/messages", methods=["GET"])
def get_messages(room_id):
    limit = request.args.get("limit", 100, type=int)
    messages = models.get_room_messages(room_id, limit)
    return jsonify(messages)


@app.route("/api/rooms/<int:room_id>/search", methods=["GET"])
def search_messages(room_id):
    q = request.args.get("q", "").strip()
    if not q:
        return jsonify([])
    results = models.search_messages(room_id, q)
    return jsonify(results)


@app.route("/api/rooms/dm", methods=["POST"])
def get_dm_room():
    data = request.get_json()
    user1_id = data.get("user1_id")
    user2_id = data.get("user2_id")
    user2_username = data.get("user2_username")
    
    if not user1_id or not user2_id:
        return jsonify({"error": "Missing user IDs"}), 400
        
    room = models.get_or_create_dm_room(user1_id, user2_id)
    # Modify the room display name for the frontend
    room["display_name"] = f"Chat with {user2_username} 💬"
    return jsonify(room)


# ─── SOCKET.IO EVENTS ─────────────────────────────────────────────────────────

@socketio.on("join_room")
def handle_join(data):
    room_id = str(data.get("room_id"))
    user_id = data.get("user_id")
    username = data.get("username")
    join_room(room_id)
    
    # Track online user
    if user_id not in online_users:
        online_users[user_id] = {"username": username, "rooms": []}
    if room_id not in online_users[user_id]["rooms"]:
        online_users[user_id]["rooms"].append(room_id)
    
    # Broadcast user status update
    emit("user_status_update", {
        "online_users": get_online_users_list()
    }, broadcast=True)
    
    emit("system_message", {
        "text": f"{username} joined the room",
        "room_id": room_id
    }, to=room_id)


@socketio.on("leave_room")
def handle_leave(data):
    room_id = str(data.get("room_id"))
    user_id = data.get("user_id")
    username = data.get("username")
    leave_room(room_id)
    
    # Update user tracking
    if user_id in online_users and room_id in online_users[user_id]["rooms"]:
        online_users[user_id]["rooms"].remove(room_id)
        if not online_users[user_id]["rooms"]:
            del online_users[user_id]
    
    # Broadcast user status update
    emit("user_status_update", {
        "online_users": get_online_users_list()
    }, broadcast=True)


@socketio.on("send_message")
def handle_message(data):
    print(f"DEBUG: Received send_message: {data}")
    room_id = data.get("room_id")
    user_id = data.get("user_id")
    content = (data.get("content") or "").strip()
    if not content:
        print("DEBUG: Content empty, returning")
        return
    try:
        message = models.save_message(room_id, user_id, content)
        print(f"DEBUG: Saved message: {message}")
        if message:
            emit("receive_message", message, to=str(room_id))
            # Clear typing indicator
            emit("user_typing", {
                "user_id": user_id,
                "is_typing": False,
                "room_id": room_id
            }, to=str(room_id))
            print("DEBUG: Emitted receive_message")
    except Exception as e:
        print(f"DEBUG: Error saving message: {e}")


@socketio.on("user_typing")
def handle_typing(data):
    room_id = str(data.get("room_id"))
    user_id = data.get("user_id")
    username = data.get("username")
    is_typing = data.get("is_typing", False)
    
    emit("user_typing", {
        "user_id": user_id,
        "username": username,
        "is_typing": is_typing,
        "room_id": room_id
    }, to=room_id, skip_sid=True)  # Don't send back to sender


# ─── HELPER FUNCTIONS ─────────────────────────────────────────────────────────

def get_online_users_list():
    """Return list of all currently online users"""
    return list(online_users.keys())


if __name__ == "__main__":
    print("ChatApp running at http://localhost:5000")
    socketio.run(app, host="0.0.0.0", port=5000, debug=True, allow_unsafe_werkzeug=True)
