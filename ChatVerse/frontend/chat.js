const API = "http://localhost:5000/api";
let socket = null;
let currentUser = null;
let currentRoomId = null;
let isSearching = false;

// Notification state tracking
let unreadCounts = {}; // {room_id: count}
let onlineUsers = new Set(); // Set of online user IDs
let typingUsers = {}; // {room_id: Set of typing user IDs}
let typingTimeout = null;
let isCurrentlyTyping = false;

// Live message updates tracking
let messagePollingInterval = null;
let lastMessageTimestamp = null; // Track latest message time
let hasNewMessages = false;
let newMessagesCount = 0;
let autoScrollEnabled = true; // Auto-scroll to new messages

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

  // Request browser notification permission
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }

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
      // Check if message already exists (avoid duplicates from polling)
      const container = document.getElementById("messages-container");
      const existingMsg = container.querySelector(`[data-message-id="${msg.id}"]`);
      if (!existingMsg) {
        appendMessage(msg);
        
        // Check if we're at the bottom of the chat
        const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
        if (isAtBottom) {
          scrollToBottom();
        } else {
          // Show new messages button if not at bottom
          newMessagesCount++;
          showNewMessagesButton();
        }
      }
      playNotificationSound();
    } else {
      // Increment unread count if not in current room
      if (!unreadCounts[msg.room_id]) unreadCounts[msg.room_id] = 0;
      unreadCounts[msg.room_id]++;
      updateRoomBadge(msg.room_id);
      
      // Show browser notification
      const user = currentUser;
      showBrowserNotification(`New message from ${msg.username}`, msg.content);
    }
    playNotificationSound();
  });

  socket.on("user_status_update", (data) => {
    onlineUsers = new Set(data.online_users);
    updateOnlineStatus();
  });

  socket.on("user_typing", (data) => {
    if (data.room_id != currentRoomId) return;
    
    if (!typingUsers[currentRoomId]) {
      typingUsers[currentRoomId] = new Set();
    }
    
    if (data.is_typing && data.user_id !== currentUser.id) {
      typingUsers[currentRoomId].add(data.user_id);
      displayTypingIndicator(data.username);
    } else {
      typingUsers[currentRoomId].delete(data.user_id);
      if (typingUsers[currentRoomId].size === 0) {
        hideTypingIndicator();
      }
    }
  });

  loadRooms();
  loadUsers();
};

function logout() {
  stopMessagePolling();
  localStorage.removeItem("user");
  window.location.href = "/";
}

// ─── NOTIFICATION FUNCTIONS ──────────────────────────────────────────────────

function showToastNotification(message, type = "info") {
  const container = document.getElementById("notification-toast-container");
  const toast = document.createElement("div");
  toast.className = `notification-toast ${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${getToastIcon(type)}</span>
    <span class="toast-message">${message}</span>
    <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
  `;
  container.appendChild(toast);
  
  // Auto-remove after 5 seconds
  setTimeout(() => {
    if (toast.parentElement) toast.remove();
  }, 5000);
}

function getToastIcon(type) {
  switch(type) {
    case "success": return "✓";
    case "error": return "✕";
    case "warning": return "⚠";
    case "info":
    default: return "ℹ";
  }
}

function showBrowserNotification(title, message) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, {
      body: message,
      icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><circle cx='50' cy='50' r='45' fill='%234a90e2'/><text x='50' y='60' text-anchor='middle' font-size='60' fill='white' font-weight='bold'>C</text></svg>"
    });
  }
}

function playNotificationSound() {
  // Create a simple beep using Web Audio API
  try {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.value = 800; // Frequency in Hz
    oscillator.type = "sine";
    
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.2);
  } catch (e) {
    console.log("Notification sound not available");
  }
}

function updateRoomBadge(roomId) {
  const roomEl = document.getElementById(`room-${roomId}`);
  if (!roomEl) return;
  
  const count = unreadCounts[roomId] || 0;
  let badge = roomEl.querySelector(".unread-badge");
  
  if (count > 0) {
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "unread-badge";
      roomEl.appendChild(badge);
    }
    badge.textContent = count > 99 ? "99+" : count;
  } else if (badge) {
    badge.remove();
  }
}

function clearUnreadCount(roomId) {
  unreadCounts[roomId] = 0;
  const roomEl = document.getElementById(`room-${roomId}`);
  if (roomEl) {
    const badge = roomEl.querySelector(".unread-badge");
    if (badge) badge.remove();
  }
}

function displayTypingIndicator(username) {
  const indicator = document.getElementById("typing-indicator");
  const userNameEl = document.getElementById("typing-user-name");
  
  userNameEl.textContent = username;
  indicator.style.display = "flex";
  
  // Clear previous timeout
  if (typingTimeout) clearTimeout(typingTimeout);
  
  // Auto-hide after 3 seconds if no update
  typingTimeout = setTimeout(() => {
    hideTypingIndicator();
  }, 3000);
}

function hideTypingIndicator() {
  const indicator = document.getElementById("typing-indicator");
  indicator.style.display = "none";
  if (typingTimeout) {
    clearTimeout(typingTimeout);
    typingTimeout = null;
  }
}

function updateOnlineStatus() {
  const isOnline = onlineUsers.has(currentUser.id);
  const statusEl = document.getElementById("online-status");
  statusEl.innerHTML = isOnline ? "🟢 Online" : "🔴 Offline";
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
      
      // Add unread badge if exists
      if (unreadCounts[room.id]) {
        updateRoomBadge(room.id);
      }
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
      const onlineStatus = onlineUsers.has(user.id) ? "🟢" : "🔴";
      el.innerHTML = `
        <div class="avatar" style="background-color: ${user.avatar_color}">${initial}</div>
        <div class="item-info">
          <div class="item-name">${user.username} <span class="online-dot">${onlineStatus}</span></div>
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
      stopMessagePolling();
      socket.emit("leave_room", { room_id: currentRoomId, username: currentUser.username, user_id: currentUser.id });
      const prevEl = document.getElementById(`room-${currentRoomId}`);
      if (prevEl) prevEl.classList.remove("active");
    }

    currentRoomId = room.id;
    clearUnreadCount(currentRoomId);
    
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
    hideTypingIndicator();
    
    // Join new room
    socket.emit("join_room", { room_id: currentRoomId, username: currentUser.username, user_id: currentUser.id });
    
    // Fetch old messages
    await fetchMessages();
    
    // Start live message polling for this room
    startMessagePolling();
    
    // Focus on message input
    document.getElementById("message-input").focus();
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
    
    // Track latest message timestamp for polling
    if (messages.length > 0) {
      lastMessageTimestamp = messages[messages.length - 1].sent_at;
    }
    
    // Reset new messages indicator
    hasNewMessages = false;
    newMessagesCount = 0;
    hideNewMessagesButton();
  } catch (err) {
    console.error("Failed to fetch messages", err);
  }
}

// ─── LIVE MESSAGE POLLING ────────────────────────────────────────────────────

function startMessagePolling() {
  // Stop any existing polling
  if (messagePollingInterval) {
    clearInterval(messagePollingInterval);
  }
  
  // Poll for new messages every 1.5 seconds
  messagePollingInterval = setInterval(async () => {
    if (!currentRoomId) return;
    
    try {
      const res = await fetch(`${API}/rooms/${currentRoomId}/messages?limit=50`);
      const messages = await res.json();
      
      if (messages.length === 0) return;
      
      // Check if there are newer messages
      const latestMessage = messages[messages.length - 1];
      
      if (lastMessageTimestamp && latestMessage.sent_at > lastMessageTimestamp) {
        // New messages arrived
        const container = document.getElementById("messages-container");
        const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
        
        // Add only new messages
        messages.forEach(msg => {
          if (!msg.sent_at || msg.sent_at <= lastMessageTimestamp) return;
          
          // Check if message already exists (to avoid duplicates)
          const existingMsg = container.querySelector(`[data-message-id="${msg.id}"]`);
          if (existingMsg) return;
          
          appendMessage(msg);
        });
        
        lastMessageTimestamp = latestMessage.sent_at;
        
        // Show "new messages" button if not at bottom
        if (!isAtBottom && !isSearching) {
          newMessagesCount++;
          showNewMessagesButton();
          playNotificationSound();
        } else if (isAtBottom) {
          scrollToBottom();
        }
      }
    } catch (err) {
      console.error("Failed to poll messages", err);
    }
  }, 1500);
}

function stopMessagePolling() {
  if (messagePollingInterval) {
    clearInterval(messagePollingInterval);
    messagePollingInterval = null;
  }
}

function showNewMessagesButton() {
  let button = document.getElementById("new-messages-btn");
  if (!button) {
    const chatArea = document.getElementById("active-chat");
    button = document.createElement("button");
    button.id = "new-messages-btn";
    button.className = "new-messages-button";
    button.innerHTML = `📬 ${newMessagesCount} new message${newMessagesCount > 1 ? 's' : ''}`;
    button.onclick = scrollToNewMessages;
    chatArea.appendChild(button);
  } else {
    button.innerHTML = `📬 ${newMessagesCount} new message${newMessagesCount > 1 ? 's' : ''}`;
    button.style.display = "block";
  }
}

function hideNewMessagesButton() {
  const button = document.getElementById("new-messages-btn");
  if (button) {
    button.style.display = "none";
  }
}

function scrollToNewMessages() {
  scrollToBottom();
  hideNewMessagesButton();
  newMessagesCount = 0;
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
  el.setAttribute("data-message-id", msg.id); // Track message by ID
  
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
  isCurrentlyTyping = false;
  
  // Notify that user stopped typing
  socket.emit("user_typing", {
    room_id: currentRoomId,
    user_id: currentUser.id,
    username: currentUser.username,
    is_typing: false
  });
}

// Add typing indicator on message input
document.addEventListener("DOMContentLoaded", () => {
  const messageInput = document.getElementById("message-input");
  if (messageInput) {
    messageInput.addEventListener("input", () => {
      const content = messageInput.value.trim();
      
      if (content.length > 0 && !isCurrentlyTyping) {
        isCurrentlyTyping = true;
        socket.emit("user_typing", {
          room_id: currentRoomId,
          user_id: currentUser.id,
          username: currentUser.username,
          is_typing: true
        });
      } else if (content.length === 0 && isCurrentlyTyping) {
        isCurrentlyTyping = false;
        socket.emit("user_typing", {
          room_id: currentRoomId,
          user_id: currentUser.id,
          username: currentUser.username,
          is_typing: false
        });
      }
    });
  }
});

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
