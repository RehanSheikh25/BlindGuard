const express = require('express');
const router = express.Router();
const db = require('../db');
const authMiddleware = require('../middleware/auth');

// Get profile
router.get('/profile', authMiddleware, (req, res) => {
    try {
        const userId = req.user.user.id;

        db.get(`SELECT id, name, phone, role FROM users WHERE id = ?`, [userId], (err, user) => {
            if (err || !user) return res.status(404).json({ message: 'User not found' });

            if (user.role === 'BLIND_USER') {
                // Fetch emergency contacts for blind user
                db.all(`
            SELECT u.id, u.name, u.phone 
            FROM users u 
            JOIN emergency_contacts ec ON u.id = ec.contactId 
            WHERE ec.userId = ?`, [userId], (err, contacts) => {
                    if (err) return res.status(500).json({ message: 'Error fetching contacts' });
                    user.emergencyContacts = contacts;
                    res.json(user);
                });
            } else {
                // Fetch users this guardian is watching
                db.all(`
            SELECT u.id, u.name, u.phone, u.lastLat, u.lastLng 
            FROM users u 
            JOIN emergency_contacts ec ON u.id = ec.userId 
            WHERE ec.contactId = ?`, [userId], (err, usersBeingWatched) => {
                    if (err) return res.status(500).json({ message: 'Error fetching watched users' });
                    user.watching = usersBeingWatched;
                    res.json(user);
                });
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

// Update emergency contacts
router.put('/emergency-contacts', authMiddleware, (req, res) => {
    try {
        const { contactPhone } = req.body;
        const userId = req.user.user.id;

        // Find guardian by phone
        db.get(`SELECT id FROM users WHERE phone = ? AND role = 'GUARDIAN'`, [contactPhone], (err, contactUser) => {
            if (err || !contactUser) {
                return res.status(404).json({ message: 'Guardian user not found with that phone number' });
            }

            // Insert mapping (IGNORE handles duplicates silently in mature SQLite, but we use strict bounds so we'll just try/catch)
            db.run(`INSERT OR IGNORE INTO emergency_contacts (userId, contactId) VALUES (?, ?)`, [userId, contactUser.id], function (err) {
                if (err) return res.status(500).json({ message: 'Error adding contact' });

                // Return updated list
                db.all(`
          SELECT u.id, u.name, u.phone 
          FROM users u 
          JOIN emergency_contacts ec ON u.id = ec.contactId 
          WHERE ec.userId = ?`, [userId], (err, contacts) => {
                    if (err) return res.status(500).json({ message: 'Error fetching contacts' });
                    res.json(contacts);
                });
            });
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

module.exports = router;
