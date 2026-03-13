require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const db = require('./db'); // Init SQLite
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/user');
const sosRoutes = require('./routes/sos');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Middleware
app.use(cors());
app.use(express.json());

// Global Request Logger
app.use((req, res, next) => {
    console.log(`[HTTP] ${new Date().toLocaleTimeString()} - ${req.method} ${req.originalUrl}`);
    next();
});

// Share DB instance with routes
app.use((req, res, next) => {
    req.db = db;
    next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/sos', sosRoutes);

// Socket.io for Real-time Tracking and SOS Alerts
io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join_room', (userId) => {
        if (!userId) return;
        const roomName = userId.toString();
        socket.join(roomName);
        console.log(`[Socket] User ${userId} joined room: ${roomName}`);
    });

    socket.on('location_update', (data) => {
        if (!data || !data.userId || data.lat === undefined || data.lng === undefined) return;
        const { userId, lat, lng, emergencyContacts } = data;

        // Persist to DB for immediate retrieval on guardian login
        db.run(`UPDATE users SET lastLat = ?, lastLng = ? WHERE id = ?`, [lat, lng, userId], (err) => {
            if (err) console.error('Error updating location in DB:', err.message);
        });

        if (emergencyContacts && Array.isArray(emergencyContacts)) {
            emergencyContacts.forEach(contactId => {
                if (contactId) {
                    socket.to(contactId.toString()).emit('guardian_location_update', { userId, lat, lng });
                }
            });
        }
    });

    socket.on('sos_triggered', (data) => {
        console.log(`[SOS] Triggered by ${data?.userId} for contacts:`, data?.emergencyContacts);
        if (!data || !data.userId || data.lat === undefined || data.lng === undefined) {
            console.log('[SOS] Invalid data rejected');
            return;
        }
        const { userId, lat, lng, emergencyContacts, sosId } = data;
        if (emergencyContacts && Array.isArray(emergencyContacts)) {
            emergencyContacts.forEach(contactId => {
                if (contactId) {
                    const roomName = contactId.toString();
                    console.log(`[SOS] Sending alert to room: ${roomName}`);
                    socket.to(roomName).emit('guardian_sos_alert', { userId, lat, lng, sosId });
                }
            });
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', mode: 'SQLite' }));

// Global Error Handler
app.use((err, req, res, next) => {
    console.error('Unhandled Server Error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT} (SQLite Mode) on all interfaces`));
