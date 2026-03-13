# BlindGuard

A production-ready full-stack mobile application tailored for visually impaired users. BlindGuard enables secure navigation, real-time location sharing, and instant SOS alerts with hardware ESP32 integration.

## Architecture

- **Frontend**: React Native with Expo (React Navigation, React Native Maps, Expo Location, Expo Speech TTS).
- **Backend**: Node.js + Express
- **Database**: SQLite (Local file DB to bypass network firewalls)
- **Real-Time Engine**: Socket.IO

---

## 1. Directory Structure

```text
BlindGuard/
├── backend/
│   ├── db.js (SQLite Configuration)
│   ├── routes/ (auth.js, user.js, sos.js)
│   ├── middleware/ (auth.js)
│   ├── server.js
│   └── package.json
└── frontend/
    ├── src/
    │   ├── navigation/AppNavigator.js
    │   ├── screens/ (LoginScreen, SignupScreen, BlindUserDashboard, GuardianDashboard)
    │   └── services/ (api.js, socket.js)
    ├── App.js
    └── package.json
```

---

## 2. API Documentation (REST endpoints)

All protected routes require a `Bearer <token>` in the `Authorization` header.

### Authentication
- `POST /api/auth/register`
  - Body: `{ name, phone, password, role: ['BLIND_USER', 'GUARDIAN'] }`
- `POST /api/auth/login`
  - Body: `{ phone, password }`

### User Profile
- `GET /api/user/profile` (Protected)
  - Returns user data including populated emergency contacts.
- `PUT /api/user/emergency-contacts` (Protected)
  - Body: `{ contactPhone }`
  - Adds a guardian to the user's emergency contacts list.

### SOS System
- `POST /api/sos/trigger` (Protected)
  - Body: `{ lat, lng }`
  - Creates an active SOS alert in the database.
- `POST /api/sos/resolve/:id` (Protected)
  - Resolves an active SOS alert.

### WebSockets (Socket.IO)
- **Events Emitted by Client**:
  - `join_room(userId)`: Starts listening for specific user events.
  - `location_update({ userId, lat, lng, emergencyContacts })`: Broadcasts live GPS.
  - `sos_triggered({ userId, lat, lng, emergencyContacts, sosId })`: Triggers massive immediate alerts.
- **Events Received by Client**:
  - `guardian_location_update`
  - `guardian_sos_alert`

---

## 3. Database Schema (SQLite)

### User `users` Table
```sql
id INTEGER PRIMARY KEY AUTOINCREMENT
name TEXT NOT NULL
phone TEXT UNIQUE NOT NULL
passwordHash TEXT NOT NULL
role TEXT CHECK(role IN ('BLIND_USER', 'GUARDIAN'))
createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
```

### Emergency Contacts `emergency_contacts` Table
```sql
userId INTEGER (Foreign Key)
contactId INTEGER (Foreign Key)
```

### SOS `sos_alerts` Table
```sql
id INTEGER PRIMARY KEY AUTOINCREMENT
blindUserId INTEGER (Foreign Key)
lat REAL NOT NULL
lng REAL NOT NULL
status TEXT DEFAULT 'ACTIVE'
createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
resolvedAt DATETIME
```

---

## 4. Setup and Deployment Instructions

### Prerequisites
- Node.js v18+
- Expo CLI

### Local Setup - Backend
1. Navigate to the `backend` directory.
2. Run `npm install`
3. Create a `.env` file:
   ```env
   PORT=5000
   JWT_SECRET=super_secret_key_change_in_production
   ```
4. Start the server: `npm start` (or `npx nodemon server.js` for development). The SQLite file `blindguard.sqlite` will be auto-generated in the folder!

### Local Setup - Frontend
1. Navigate to the `frontend` directory.
2. Run `npm install`
3. Update `API_URL` and `API_BASE_URL` in `src/services/api.js` and `src/services/socket.js` to point to your local machine's IP address (e.g., `192.168.1.100:5000`).
4. To run on simulator/device: `npx expo start`.

### Production Deployment

#### Backend
- **Hosting**: Render, AWS Elastic Beanstalk, or Heroku.
- **Database**: MongoDB Atlas.
- Ensure to set secure environment variables for `JWT_SECRET` and `MONGO_URI`.

#### Frontend
- For Android: `npx expo build:apk` or build AAB using EAS Build (`eas build -p android`).
- For iOS: Use EAS Build (`eas build -p ios`).
- Ensure necessary runtime permissions (Camera for QR, Location for maps, Bluetooth for ESP32) are defined in `app.json`.

---

## 5. Hardware (ESP32) Workflow
1. The ESP32 is acting as a peripheral. It gathers telemetry (ex: HC-SR04 sonar data).
2. It can emit alerts via a WebSocket server or BLE GATT characteristic over a local hotspot.
3. The React Native app (`BlindUserDashboard`) connects and translates those streams into TTS cues (e.g., `Speech.speak('Obstacle 2 meters ahead.')`).
4. Upon SOS trigger, the mobile app sends an HTTP POST back to ESP32: `POST http://esp32.local/alarm` to trigger a physical buzzer.
