import { io } from 'socket.io-client';

// Use localhost for iOS simulator or 10.0.2.2 for Android emulator
// Update this to your actual local IP address when testing on a physical device.
let SOCKET_URL = 'http://10.0.2.2:5000';

const socket = io(SOCKET_URL, {
    autoConnect: false,
});

export default socket;
