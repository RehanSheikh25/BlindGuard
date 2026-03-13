import { API_BASE_URL } from '../config';

// Robust Network Request Wrapper with Automatic Retries
export const fetchWithRetry = async (url, options, retries = 3, backoff = 1000) => {
    try {
        const response = await fetch(url, options);
        return response;
    } catch (error) {
        if (retries > 0 && error.message.includes('Network request failed')) {
            console.warn(`[Network] Request to ${url} failed. Retrying in ${backoff}ms... (${retries} attempts left)`);
            await new Promise(res => setTimeout(res, backoff));
            return fetchWithRetry(url, options, retries - 1, backoff * 2);
        } else {
            throw error;
        }
    }
};
export const loginUser = async (phone, password) => {
    try {
        const url = `${API_BASE_URL}/auth/login?t=${Date.now()}`;
        console.log(`[API] Fetching: ${url}`);
        const response = await fetchWithRetry(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0'
            },
            body: JSON.stringify({ phone, password })
        });

        const contentType = response.headers.get("content-type");
        if (contentType && contentType.indexOf("application/json") !== -1) {
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || 'Login failed');
            }
            return data;
        } else {
            const text = await response.text();
            console.log(`[API] Server Status: ${response.status}`);
            console.log('[API] Server Error Text:', text.substring(0, 300));

            if (response.status === 503) {
                throw new Error('503: Tunnel Busy or Connection Timeout. Please wait 5 seconds and try again, or check your PC browser.');
            }

            if (text.includes("friendly reminder") || text.includes("tunnel")) {
                throw new Error('Tunnel verification needed. Please open the link in your browser first.');
            }
            throw new Error(`Server returned status ${response.status} (Not JSON).`);
        }
    } catch (error) {
        console.error('API Login Error:', error);
        throw error;
    }
};

export const registerUser = async (name, phone, password, role) => {
    try {
        const response = await fetchWithRetry(`${API_BASE_URL}/auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': 'Mozilla/5.0'
            },
            body: JSON.stringify({ name, phone, password, role })
        });

        const contentType = response.headers.get("content-type");
        if (contentType && contentType.indexOf("application/json") !== -1) {
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || 'Registration failed');
            }
            return data;
        } else {
            throw new Error('Server returned an invalid response.');
        }
    } catch (error) {
        throw error;
    }
};

export const triggerSOS = async (token, lat, lng) => {
    const response = await fetchWithRetry(`${API_BASE_URL}/sos/trigger`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'User-Agent': 'Mozilla/5.0'
        },
        body: JSON.stringify({ lat, lng })
    });
    if (!response.ok) throw new Error('Failed to trigger SOS');
    return response.json();
};

export const addEmergencyContact = async (token, contactPhone) => {
    const response = await fetchWithRetry(`${API_BASE_URL}/user/emergency-contacts`, {
        method: 'PUT',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'User-Agent': 'Mozilla/5.0'
        },
        body: JSON.stringify({ contactPhone })
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to add contact');
    }
    return response.json();
};

export const getHealth = async () => {
    try {
        const url = `${API_BASE_URL}/health?t=${Date.now()}`;
        // Health check doesn't need aggressive retries, just a fast fail
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        const response = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
            console.log(`[API] Health Check Failed Status: ${response.status}`);
        }
        return response.ok;
    } catch (e) {
        console.error('[API] Health Check Error:', e.message);
        return false;
    }
};

export const getUserProfile = async (token) => {
    const response = await fetchWithRetry(`${API_BASE_URL}/user/profile`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${token}`,
            'User-Agent': 'Mozilla/5.0'
        }
    });
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to fetch profile');
    }
    return response.json();
};
