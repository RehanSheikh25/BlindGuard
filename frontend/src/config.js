import Constants from 'expo-constants';

// --- CONFIGURATION ---
// 1. For Local PC Testing: Leave PRODUCTION_URL as null.
// 2. For Standalone APK: Replace null with your deployed backend URL (e.g. https://my-app.render.com)
const PRODUCTION_URL = 'https://blindguard-server.onrender.com';

let hostUri = Constants?.expoConfig?.hostUri || Constants?.manifest?.hostUri || Constants?.manifest2?.extra?.expoGo?.debuggerHost;
let detectedIp = '192.168.1.100';

if (hostUri) {
    detectedIp = hostUri.split(':')[0];
}

export const API_BASE_URL = PRODUCTION_URL
    ? `${PRODUCTION_URL}/api`
    : `http://${detectedIp}:5000/api`;

console.log(`[Config] Backend Target: ${API_BASE_URL}`);
