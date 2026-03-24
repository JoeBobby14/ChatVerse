-- Seed Data (Optional)
-- This file contains optional seed data if you want to prepopulate messages.
-- The schema.sql already creates the default chatrooms.

-- Insert two test users (Password is 'password' for both)
-- password_hash is for 'password'
INSERT OR IGNORE INTO users (username, password_hash, avatar_color) VALUES 
('Alice', '$2b$12$e/aI2.M2f6e1xPpwE7oK7u6tF1N5v66A6QpY1q1tPq0i9Z0K/M/m2', '#E74C3C'),
('Bob', '$2b$12$e/aI2.M2f6e1xPpwE7oK7u6tF1N5v66A6QpY1q1tPq0i9Z0K/M/m2', '#3498DB');

-- Insert a welcome message in the General room (ID 1) from Alice (ID 1)
INSERT INTO messages (room_id, user_id, content) VALUES
(1, 1, 'Welcome to ChatApp! This is the general discussion room.'),
(1, 2, 'Hi Alice! This app looks great.');
