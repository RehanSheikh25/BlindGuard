const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'blindguard.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database', err.message);
  } else {
    console.log('Connected to the SQLite database.');

    // Create Users Table
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      passwordHash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('BLIND_USER', 'GUARDIAN')),
      lastLat REAL,
      lastLng REAL,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);

    // Migration: Add location columns if they don't exist
    db.run("ALTER TABLE users ADD COLUMN lastLat REAL", (err) => { });
    db.run("ALTER TABLE users ADD COLUMN lastLng REAL", (err) => { });

    // Create Emergency Contacts Table mapping (Many to Many)
    db.run(`CREATE TABLE IF NOT EXISTS emergency_contacts (
      userId INTEGER,
      contactId INTEGER,
      PRIMARY KEY (userId, contactId),
      FOREIGN KEY(userId) REFERENCES users(id),
      FOREIGN KEY(contactId) REFERENCES users(id)
    )`);

    // Create SOS Table
    db.run(`CREATE TABLE IF NOT EXISTS sos_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      blindUserId INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'RESOLVED')),
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      resolvedAt DATETIME,
      FOREIGN KEY(blindUserId) REFERENCES users(id)
    )`);
  }
});

module.exports = db;
