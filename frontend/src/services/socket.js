import { io } from 'socket.io-client';
import { API_BASE_URL } from '../config';
const SOCKET_URL = API_BASE_URL.replace('/api', '');

class SocketService {
    constructor() {
        this.socket = null;
    }

    connect(userId) {
        if (!this.socket) {
            this.socket = io(SOCKET_URL, {
                extraHeaders: {
                    'Bypass-Tunnel-Reminder': 'true',
                    'bypass-tunnel-reminder': 'true',
                    'User-Agent': 'Mozilla/5.0'
                }
            });
            this.socket.on('connect', () => {
                console.log('Connected to socket server');
                if (userId) {
                    this.socket.emit('join_room', userId);
                }
            });
        } else if (userId) {
            // If already connected, ensure we are in the correct room
            this.socket.emit('join_room', userId);
        }
    }

    emitLocationUpdate(data) {
        if (this.socket) {
            this.socket.emit('location_update', data);
        }
    }

    emitSosTrigger(data) {
        if (this.socket) {
            this.socket.emit('sos_triggered', data);
        }
    }

    onGuardianLocationUpdate(callback) {
        if (this.socket) {
            this.socket.on('guardian_location_update', callback);
        }
    }

    onGuardianSosAlert(callback) {
        if (this.socket) {
            this.socket.on('guardian_sos_alert', callback);
        }
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
    }
}

export const socketService = new SocketService();
