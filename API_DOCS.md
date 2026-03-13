# BlindGuard Backend API Reference

## Base URL
`http://localhost:5000/api`

---

## User Authentication

### 1. Register User
- **Endpoint**: `/auth/register`
- **Method**: `POST`
- **Access**: Public
- **Body**:
  ```json
  {
    "name": "John Doe",
    "phone": "1234567890",
    "password": "securepassword",
    "role": "blind" // or "guardian"
  }
  ```
- **Returns**: User Object + JWT Bearer Token

### 2. Login User
- **Endpoint**: `/auth/login`
- **Method**: `POST`
- **Access**: Public
- **Body**:
  ```json
  {
    "phone": "1234567890",
    "password": "securepassword"
  }
  ```
- **Returns**: User Object + JWT Bearer Token

---

## Emergency Contacts

*Must include Authorization: Bearer <Your_JWT_Token> heading on all these requests.*

### 1. Fetch User Contacts
- **Endpoint**: `/contacts`
- **Method**: `GET`
- **Access**: Private

### 2. Add New Contact
- **Endpoint**: `/contacts`
- **Method**: `POST`
- **Access**: Private
- **Body**:
  ```json
  {
    "name": "Jane Guardian",
    "phone": "9876543210"
  }
  ```

### 3. Delete Contact
- **Endpoint**: `/contacts/:id`
- **Method**: `DELETE`
- **Access**: Private

---

## WebSockets / Real-Time Trackers
Uses `socket.io-client` on the frontend communicating to WS bound on Port `5000`.

- **`join_room`** : Tell the socket which room to listen to. (Currently set to broadcast globally `global_guardians`).
- **`sos_alert`** : The blind client emits this. Sends an unmuted ping and coordinates to the active socket server.
- **`sos_received`**: Guardian client listens for this. Triggers local React Native popup alerts.
- **`location_update`**: Rapid bursts of GPS coordinates broadcast via the Blind User when SOS is active or when walking. Listened to by `receive_location`.
