const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();

// Register
router.post('/register', async (req, res) => {
    try {
        const { name, phone, password, role } = req.body;

        // Check if user exists
        db.get(`SELECT id FROM users WHERE phone = ?`, [phone], async (err, row) => {
            if (err) return res.status(500).json({ message: 'Database error' });
            if (row) return res.status(400).json({ message: 'User already exists' });

            // Create new user
            const salt = await bcrypt.genSalt(10);
            const passwordHash = await bcrypt.hash(password, salt);

            db.run(`INSERT INTO users (name, phone, passwordHash, role) VALUES (?, ?, ?, ?)`,
                [name, phone, passwordHash, role],
                function (err) {
                    if (err) return res.status(500).json({ message: 'Error saving user' });

                    const userId = this.lastID;
                    const payload = { user: { id: userId, role: role } };

                    jwt.sign(payload, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '30d' }, (err, token) => {
                        if (err) throw err;
                        res.json({ token, user: { id: userId, name, role, phone } });
                    });
                });
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
});

// Login
router.post('/login', async (req, res) => {
    console.log(`Login attempt for phone: ${req.body.phone}`);
    try {
        const { phone, password } = req.body;

        db.get(`SELECT * FROM users WHERE phone = ?`, [phone], async (err, user) => {
            if (err) {
                console.error('Login DB Error:', err);
                return res.status(500).json({ message: 'Database error' });
            }
            if (!user) {
                console.log('Login failed: User not found', phone);
                return res.status(400).json({ message: 'Invalid credentials' });
            }

            const isMatch = await bcrypt.compare(password, user.passwordHash);
            if (!isMatch) {
                console.log('Login failed: Incorrect password', phone);
                return res.status(400).json({ message: 'Invalid credentials' });
            }

            console.log(`User ${user.id} (${user.role}) authenticated successfully`);

            if (user.role === 'BLIND_USER') {
                console.log('Fetching emergency contacts for blind user (with 3s timeout)...');
                let responded = false;

                // Safety timeout to prevent 503 errors
                const timeoutId = setTimeout(() => {
                    if (!responded) {
                        responded = true;
                        console.warn(`[TIMEOUT] Contact query took > 3s for user ${user.id}. Sending fallback response.`);
                        sendLoginResponse(user, [], 'emergencyContacts', res);
                    }
                }, 3000);

                db.all(`
                    SELECT u.id, u.name, u.phone 
                    FROM users u 
                    JOIN emergency_contacts ec ON u.id = ec.contactId 
                    WHERE ec.userId = ?`, [user.id], (err, contacts) => {

                    if (responded) return; // Already timed out
                    responded = true;
                    clearTimeout(timeoutId);

                    if (err) {
                        console.error('Error fetching contacts:', err);
                        console.log('Sending fallback response to ensure login succeeds...');
                        return sendLoginResponse(user, [], 'emergencyContacts', res);
                    }
                    console.log(`Found ${contacts ? contacts.length : 0} contacts for user ${user.id}`);
                    sendLoginResponse(user, contacts, 'emergencyContacts', res);
                });
            } else {
                // Fetch users this guardian is watching
                db.all(`
                    SELECT u.id, u.name, u.phone, u.lastLat, u.lastLng 
                    FROM users u 
                    JOIN emergency_contacts ec ON u.id = ec.userId 
                    WHERE ec.contactId = ?`, [user.id], (err, watchedUsers) => {

                    if (err) {
                        console.error('Error fetching watched users:', err);
                        return res.status(500).json({ message: 'Error fetching watched users' });
                    }
                    console.log(`Found ${watchedUsers ? watchedUsers.length : 0} watched users`);
                    sendLoginResponse(user, watchedUsers, 'watching', res);
                });
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
});

// Helper to keep logic clean
function sendLoginResponse(user, list, key, res) {
    try {
        const payload = { user: { id: user.id, role: user.role } };
        jwt.sign(payload, process.env.JWT_SECRET || 'fallback_secret', { expiresIn: '30d' }, (err, token) => {
            if (err) {
                console.error('JWT Sign Error:', err);
                return res.status(500).json({ message: 'Error generating token' });
            }
            res.json({
                token,
                user: {
                    id: user.id,
                    name: user.name,
                    role: user.role,
                    phone: user.phone,
                    [key]: list || []
                }
            });
        });
    } catch (e) {
        console.error('sendLoginResponse Crash:', e);
        res.status(500).json({ message: 'Internal Server Error during response generation' });
    }
}

module.exports = router;
