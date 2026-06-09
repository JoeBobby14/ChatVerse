# Multi-User Messaging App

A real-time, multi-user chat application inspired by Line. Built with Python (Flask + SocketIO) and Vanilla JS/HTML/CSS.

## Prerequisites
- Python 3.8+
- MySQL Server running locally

## Setup Instructions

1. **Database Setup**
   - Open MySQL or phpMyAdmin.
   - Run the SQL script located in `backend/schema.sql` to create the database (`chatapp`), tables, and default rooms.
   - (Optional) Run `backend/seed.sql` to add some test users and initial messages.

2. **Configure Credentials**
   - Open `backend/config.py`.
   - Update the `user` and `password` fields in `DB_CONFIG` to match your local MySQL credentials.

3. **Install Dependencies**
   - Navigate to the `backend` folder in your terminal.
   - Run: `pip install -r requirements.txt`

4. **Run the Server**
   - In the `backend` folder, run: `python app.py`
   - The server will start on `http://localhost:5000`

5. **Start Chatting**
   - Open `http://localhost:5000` in your web browser.
   - Create a new account or log in if you used the seed script (Username: `Alice`, Password: `password`).
   - Open a second private window/incognito tab to log in as a second user and test real-time messaging!

## Features
- Real-time messaging with Socket.IO
- Multiple chatrooms
- User registration and authentication
- See all registered users and their join dates
- Search for specific messages within a chatroom
- Modern, dark-themed UI with sender avatars and timestamps
