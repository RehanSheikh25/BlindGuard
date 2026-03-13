import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { triggerSOS } from './api';

const ESP32_IP = 'http://192.168.4.1/events';
const BACKGROUND_FETCH_TASK = 'background-esp32-fetch';
const SOS_COOLDOWN_MS = 60000; // 1 minute cooldown to prevent spam if button is held

TaskManager.defineTask(BACKGROUND_FETCH_TASK, async () => {
    try {
        console.log('[ESP32-BG] Fetching ESP32 events in background...');

        // Timeout using Promise.race since fetch doesn't have native timeout
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

        const response = await fetch(ESP32_IP, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) return BackgroundFetch.BackgroundFetchResult.Failed;

        const data = await response.json();

        if (data.trigger_sos) {
            console.log('[ESP32-BG] SOS EVENT DETECTED!');

            // DEBOUNCE LOGIC: Prevent multiple triggers if hardware switch is held down
            const lastSosTimeStr = await AsyncStorage.getItem('last_esp_sos_time');
            const now = Date.now();
            if (lastSosTimeStr && (now - parseInt(lastSosTimeStr, 10)) < SOS_COOLDOWN_MS) {
                console.log(`[ESP32-BG] SOS Trigger ignored (Cooldown active. Held switch protection)`);
                return BackgroundFetch.BackgroundFetchResult.NoData;
            }

            await AsyncStorage.setItem('last_esp_sos_time', now.toString());

            const token = await AsyncStorage.getItem('userToken');

            if (token) {
                // Request cached or last known location for speed
                const loc = await Location.getLastKnownPositionAsync({}) || await Location.getCurrentPositionAsync({});
                await triggerSOS(token, loc.coords.latitude, loc.coords.longitude);
                console.log('[ESP32-BG] Triggered backend SOS APIs from background task!');
            }
            return BackgroundFetch.BackgroundFetchResult.NewData;
        }

        return BackgroundFetch.BackgroundFetchResult.NoData;
    } catch (error) {
        console.log('[ESP32-BG] Fetch failed:', error.message);
        return BackgroundFetch.BackgroundFetchResult.Failed;
    }
});

export const registerBackgroundFetchAsync = async () => {
    return BackgroundFetch.registerTaskAsync(BACKGROUND_FETCH_TASK, {
        minimumInterval: 60 * 15, // 15 minutes minimum interval per OS limits
        stopOnTerminate: false,
        startOnBoot: true,
    });
};

export const unregisterBackgroundFetchAsync = async () => {
    return BackgroundFetch.unregisterTaskAsync(BACKGROUND_FETCH_TASK);
};

let fgInterval = null;

export const startForegroundPolling = (onStatusChange, onEvent, onLog) => {
    if (fgInterval) return;
    onLog('Started Fast-Polling ESP32 (3s interval)');

    fgInterval = setInterval(async () => {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 2000); // Strict 2s timeout

            const response = await fetch(ESP32_IP, { signal: controller.signal });
            clearTimeout(timeoutId);

            if (response.ok) {
                onStatusChange(true);
                const data = await response.json();

                if (data.trigger_sos) {
                    // DEBOUNCE LOGIC for foreground polling
                    AsyncStorage.getItem('last_esp_sos_time').then(lastSosTimeStr => {
                        const now = Date.now();
                        if (lastSosTimeStr && (now - parseInt(lastSosTimeStr, 10)) < SOS_COOLDOWN_MS) {
                            onLog(`[BLOCKED] SOS ignored (Hardware switch held)`);
                        } else {
                            AsyncStorage.setItem('last_esp_sos_time', now.toString()).then(() => {
                                onLog(`[CRITICAL] SOS Signal received from ESP32`);
                                onEvent('SOS_TRIGGERED', data);
                            });
                        }
                    });
                } else if (data.message) {
                    onLog(`[EVENT] ${data.message}`);
                    onEvent('MESSAGE', data);
                }
            } else {
                onStatusChange(false);
            }
        } catch (error) {
            // Connection failed/timed out
            onStatusChange(false);
        }
    }, 3000); // 3 seconds interval
};

export const stopForegroundPolling = (onLog) => {
    if (fgInterval) {
        clearInterval(fgInterval);
        fgInterval = null;
        if (onLog) onLog('Stopped Fast-Polling');
    }
};

export const testESP32Connection = async () => {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);

        const response = await fetch(ESP32_IP, { signal: controller.signal });
        clearTimeout(timeoutId);
        return response.ok;
    } catch (e) {
        return false;
    }
};
