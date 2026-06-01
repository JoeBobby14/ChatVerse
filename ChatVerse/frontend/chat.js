const API = "http://localhost:5000/api";
let socket = null;
let currentUser = null;
let currentRoomId = null;
let isSearching = false;

// ─── INITIALIZATION ──────────────────────────────────────────────────────────

window.onload = () => {
  const userStr = localStorage.getItem("user");
  if (!userStr) {
    window.location.href = "/";
    return;
  }
  currentUser = JSON.parse(userStr);
  
  // Set current user badge
  document.getElementById("my-name").textContent = currentUser.username;
  const avatar = document.getElementById("my-avatar");
  avatar.textContent = currentUser.username.charAt(0).toUpperCase();
  avatar.style.backgroundColor = currentUser.avatar_color;

  // Initialize Socket.io
  socket = io();

  socket.on("connect", () => {
    console.log("Connected to Socket.IO");
  });

  socket.on("system_message", (data) => {
    if (data.room_id == currentRoomId && !isSearching) {
      appendSystemMessage(data.text);
    }
  });

  socket.on("receive_message", (msg) => {
    if (msg.room_id == currentRoomId && !isSearching) {
      appendMessage(msg);
      scrollToBottom();
    }
  });

  loadRooms();
  loadUsers();
};

function logout() {
  localStorage.removeItem("user");
  window.location.href = "/";
}

// ─── SIDEBAR TAB SWITCHING ───────────────────────────────────────────────────

function switchSidebarTab(tab) {
  document.getElementById("tab-rooms").classList.toggle("active", tab === "rooms");
  document.getElementById("tab-users").classList.toggle("active", tab === "users");
  
  if (tab === "rooms") {
    document.getElementById("list-rooms").style.display = "block";
    document.getElementById("list-users").style.display = "none";
  } else {
    document.getElementById("list-rooms").style.display = "none";
    document.getElementById("list-users").style.display = "block";
  }
}

// ─── LOAD DATA ───────────────────────────────────────────────────────────────

async function loadRooms() {
  try {
    const res = await fetch(`${API}/rooms`);
    const rooms = await res.json();
    const container = document.getElementById("list-rooms");
    container.innerHTML = "";
    
    if (rooms.length === 0) {
      container.innerHTML = `<div class="empty-list">No rooms available</div>`;
      return;
    }
    
    rooms.forEach(room => {
      const el = document.createElement("div");
      el.className = "list-item";
      el.id = `room-${room.id}`;
      el.onclick = () => joinRoom(room);
      el.innerHTML = `
        <div class="room-icon">#</div>
        <div class="item-info">
          <div class="item-name">${room.name}</div>
          <div class="item-desc">${room.description || "General Chat"}</div>
        </div>
      `;
      container.appendChild(el);
    });
  } catch (err) {
    console.error("Failed to load rooms", err);
  }
}

async function loadUsers() {
  try {
    const res = await fetch(`${API}/users`);
    const users = await res.json();
    const container = document.getElementById("list-users");
    container.innerHTML = "";
    
    if (users.length === 0) {
      container.innerHTML = `<div class="empty-list">No users found</div>`;
      return;
    }
    
    users.forEach(user => {
      if (user.id === currentUser.id) return; // Optional: skip oneself

      const el = document.createElement("div");
      el.className = "list-item";
      el.onclick = () => openDirectMessage(user);
      
      const initial = user.username.charAt(0).toUpperCase();
      el.innerHTML = `
        <div class="avatar" style="background-color: ${user.avatar_color}">${initial}</div>
        <div class="item-info">
          <div class="item-name">${user.username}</div>
          <div class="item-desc">Joined ${user.created_at.split(' ')[0]}</div>
        </div>
      `;
      container.appendChild(el);
    });
  } catch (err) {
    console.error("Failed to load users", err);
  }
}

async function openDirectMessage(targetUser) {
  try {
    const res = await fetch(`${API}/rooms/dm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        user1_id: currentUser.id, 
        user2_id: targetUser.id,
        user2_username: targetUser.username
      })
    });
    const room = await res.json();
    if (room.display_name) {
      room.name = room.display_name;
    }
    joinRoom(room);
  } catch (err) {
    console.error("Failed to open DM", err);
    alert("Failed to open direct message");
  }
}

// ─── CHAT ROOM LOGIC ─────────────────────────────────────────────────────────

async function joinRoom(room) {
  try {
    console.log("Joining room:", room);
    // Leave previous room if any
    if (currentRoomId) {
      socket.emit("leave_room", { room_id: currentRoomId, username: currentUser.username });
      const prevEl = document.getElementById(`room-${currentRoomId}`);
      if (prevEl) prevEl.classList.remove("active");
    }

    currentRoomId = room.id;
    const currentEl = document.getElementById(`room-${room.id}`);
    if (currentEl) currentEl.classList.add("active");
    
    // Show chat area
    document.getElementById("welcome-screen").style.display = "none";
    document.getElementById("active-chat").style.display = "flex";
    
    // Header Setup
    document.getElementById("chat-header-name").textContent = room.name;
    document.getElementById("chat-header-desc").textContent = room.description || "Start chatting";
    
    // Reset Search
    clearSearch();
    
    // Join new room
    socket.emit("join_room", { room_id: currentRoomId, username: currentUser.username });
    
    // Fetch old messages
    await fetchMessages();
  } catch (e) {
    console.error("Error in joinRoom:", e);
    alert("Error joining room: " + e.message);
  }
}

async function fetchMessages() {
  try {
    const res = await fetch(`${API}/rooms/${currentRoomId}/messages`);
    const messages = await res.json();
    renderMessages(messages);
  } catch (err) {
    console.error("Failed to fetch messages", err);
  }
}

// ─── RENDERING MESSAGES ──────────────────────────────────────────────────────

function renderMessages(messages, highlightQuery = "") {
  const container = document.getElementById("messages-container");
  container.innerHTML = "";
  
  if (messages.length === 0) {
    appendSystemMessage(highlightQuery ? "No messages found for this search" : "No messages yet. Be the first to say hi!");
    return;
  }
  
  let lastDate = "";
  
  messages.forEach(msg => {
    // Basic date grouping
    const msgDate = msg.sent_at.split(' ')[0];
    if (msgDate !== lastDate) {
      const divider = document.createElement("div");
      divider.className = "msg-date-divider";
      divider.innerHTML = `<span>${msgDate}</span>`;
      container.appendChild(divider);
      lastDate = msgDate;
    }
    appendMessage(msg, highlightQuery);
  });
  
  scrollToBottom();
}

function appendSystemMessage(text) {
  const container = document.getElementById("messages-container");
  const el = document.createElement("div");
  el.className = "system-msg";
  el.textContent = text;
  container.appendChild(el);
}

function appendMessage(msg, highlightQuery = "") {
  const container = document.getElementById("messages-container");
  const isOwn = msg.user_id === currentUser.id;
  
  const el = document.createElement("div");
  el.className = `message ${isOwn ? "own" : "other"} ${highlightQuery ? "highlighted" : ""}`;
  
  const initial = msg.username.charAt(0).toUpperCase();
  const timeStr = msg.sent_at.substring(11, 16); // Only HH:MM
  
  // Very basic text highlighting (for UI visual only, not complex dom matching)
  let contentHtml = msg.content;
  if (highlightQuery) {
    const regex = new RegExp(`(${highlightQuery})`, 'gi');
    contentHtml = msg.content.replace(regex, `<span style="background: yellow; color: black; font-weight: bold;">$1</span>`);
  } else {
    // Sanitize normal messages slightly
    contentHtml = msg.content.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  el.innerHTML = `
    ${!isOwn ? `<div class="avatar msg-avatar" style="background-color: ${msg.avatar_color}">${initial}</div>` : ""}
    <div class="msg-body">
      ${!isOwn ? `<div class="sender-name">${msg.username}</div>` : ""}
      <div class="bubble">${contentHtml}</div>
      <div class="timestamp">${timeStr}</div>
    </div>
  `;
  container.appendChild(el);
}

function scrollToBottom() {
  const container = document.getElementById("messages-container");
  container.scrollTop = container.scrollHeight;
}

// ─── SENDING A MESSAGE ───────────────────────────────────────────────────────

function sendMessage(e) {
  e.preventDefault();
  if (!currentRoomId) return;
  
  const input = document.getElementById("message-input");
  const content = input.value.trim();
  if (!content) return;
  
  // If searching, back to normal view before sending
  if (isSearching) {
    clearSearch();
  }
  
  socket.emit("send_message", {
    room_id: currentRoomId,
    user_id: currentUser.id,
    content: content
  });
  
  input.value = "";
  input.focus();
}

// ─── SEARCH ──────────────────────────────────────────────────────────────────

function handleSearch(e) {
  if (e.key === "Enter") {
    executeSearch();
  }
}

async function executeSearch() {
  if (!currentRoomId) return;
  const q = document.getElementById("search-input").value.trim();
  const infoEl = document.getElementById("search-results-info");
  
  if (!q) {
    clearSearch();
    return;
  }
  
  isSearching = true;
  
  try {
    const res = await fetch(`${API}/rooms/${currentRoomId}/search?q=${encodeURIComponent(q)}`);
    const results = await res.json();
    
    infoEl.textContent = `Found ${results.length} result(s) for "${q}"`;
    infoEl.classList.add("visible");
    
    renderMessages(results, q);
  } catch (err) {
    console.error("Search failed", err);
  }
}

function clearSearch() {
  if (!currentRoomId) return;
  isSearching = false;
  document.getElementById("search-input").value = "";
  document.getElementById("search-results-info").classList.remove("visible");
  fetchMessages();
}
