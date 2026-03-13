const express = require('express');
const router = express.Router();
const db = require('../db');
const authMiddleware = require('../middleware/auth');
const twilio = require('twilio');

// Initialize Twilio Client (will fail gracefully if credentials are empty strings)
const twilioClient = new twilio(
    process.env.TWILIO_ACCOUNT_SID || 'AC_dummy_sid',
    process.env.TWILIO_AUTH_TOKEN || 'dummy_token'
);

// Trigger SOS
// Trigger SOS
router.post('/trigger', authMiddleware, (req, res) => {
    try {
        const { lat, lng } = req.body;
        const userId = req.user.user.id;
        const userName = req.user.user.name || 'A user';

        db.run(`INSERT INTO sos_alerts (blindUserId, lat, lng) VALUES (?, ?, ?)`,
            [userId, lat, lng],
            function (err) {
                if (err) {
                    console.error(err);
                    return res.status(500).json({ message: 'Server Error saving SOS' });
                }

                const sosId = this.lastID;

                // Send Twilio SMS to all linked Guardian Emergency Contacts
                if (process.env.TWILIO_PHONE_NUMBER) {
                    db.all(`
                        SELECT u.phone 
                        FROM users u 
                        JOIN emergency_contacts ec ON u.id = ec.contactId 
                        WHERE ec.userId = ?`, [userId], (err, contacts) => {

                        if (!err && contacts.length > 0) {
                            const googleMapsLink = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
                            const messageBody = `🚨 BLINDGUARD SOS ALERT! 🚨\n\n${userName} has triggered an emergency.\n\nLive Location:\n${googleMapsLink}`;

                            contacts.forEach(contact => {
                                twilioClient.messages.create({
                                    body: messageBody,
                                    from: process.env.TWILIO_PHONE_NUMBER,
                                    to: contact.phone
                                }).then(message => console.log(`Twilio SOS SMS sent to ${contact.phone}: ${message.sid}`))
                                    .catch(err => console.error(`Twilio Error for ${contact.phone}:`, err.message));
                            });
                        }
                    });
                }

                res.json({ message: 'SOS Triggered', sosId });
            });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

// Resolve SOS
router.post('/resolve/:id', authMiddleware, (req, res) => {
    try {
        const sosId = req.params.id;
        const userId = req.user.user.id;

        db.get(`SELECT blindUserId FROM sos_alerts WHERE id = ?`, [sosId], (err, sos) => {
            if (err || !sos) return res.status(404).json({ message: 'SOS not found' });

            if (sos.blindUserId !== userId) {
                return res.status(401).json({ message: 'Not authorized' });
            }

            db.run(`UPDATE sos_alerts SET status = 'RESOLVED', resolvedAt = CURRENT_TIMESTAMP WHERE id = ?`, [sosId], function (err) {
                if (err) return res.status(500).json({ message: 'Error resolving SOS' });
                res.json({ message: 'SOS Resolved', sosId });
            });
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

module.exports = router;
