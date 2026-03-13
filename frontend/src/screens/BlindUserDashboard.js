import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, Dimensions, ActivityIndicator, Linking, Platform, Animated } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { socketService } from '../services/socket';
import { triggerSOS, addEmergencyContact, getUserProfile } from '../services/api';
import { startForegroundPolling, stopForegroundPolling, testESP32Connection } from '../services/esp32';

const { width } = Dimensions.get('window');

export default function BlindUserDashboard({ navigation }) {
    const [userData, setUserData] = useState(null);
    const [location, setLocation] = useState(null);
    const [isLocating, setIsLocating] = useState(false);
    const [sosActive, setSosActive] = useState(false);
    const [espConnected, setEspConnected] = useState(false);
    const [guardianPhone, setGuardianPhone] = useState('');
    const [addingContact, setAddingContact] = useState(false);
    const [espLogs, setEspLogs] = useState([]);
    const [backendConnected, setBackendConnected] = useState(false);

    const addLog = (msg) => {
        setEspLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));
    };

    useEffect(() => {
        loadUserAndConnect();
        startLocationTracking();

        // Monitor socket connectivity
        const intervalId = setInterval(() => {
            setBackendConnected(socketService.socket?.connected || false);
        }, 2000);

        return () => {
            clearInterval(intervalId);
            socketService.disconnect();
            stopForegroundPolling();
        };
    }, []);

    useEffect(() => {
        if (espConnected) {
            startForegroundPolling(
                (connected) => setEspConnected(connected),
                (eventType, data) => {
                    if (eventType === 'SOS_TRIGGERED' && !sosActive) {
                        handleSOS(); // Forward hardware SOS to UI and backend
                    }
                },
                addLog
            );
        } else {
            stopForegroundPolling(addLog);
        }
    }, [espConnected]);

    const loadUserAndConnect = async () => {
        try {
            // First, load from cache for immediate UI update
            const cachedData = await AsyncStorage.getItem('userData');
            if (cachedData) {
                const profile = JSON.parse(cachedData);
                setUserData(profile);
                socketService.connect(profile.id);
            }

            // Then, refresh from server in the background
            const token = await AsyncStorage.getItem('userToken');
            if (token) {
                const profile = await getUserProfile(token);
                await AsyncStorage.setItem('userData', JSON.stringify(profile));
                setUserData(profile);
                socketService.connect(profile.id);

                if (!cachedData) {
                    Speech.speak(`Welcome, ${profile.name}. BlindGuard is active.`);
                }
            }
        } catch (e) {
            console.error('Failed to load user and connect:', e);
        }
    };

    const handleAddGuardian = async () => {
        if (!guardianPhone) return;
        setAddingContact(true);
        try {
            const token = await AsyncStorage.getItem('userToken');
            const newContacts = await addEmergencyContact(token, guardianPhone);
            const updatedUser = { ...userData, emergencyContacts: newContacts };
            setUserData(updatedUser);
            await AsyncStorage.setItem('userData', JSON.stringify(updatedUser));
            setGuardianPhone('');
            Alert.alert('Success', 'Guardian linked successfully!');
            Speech.speak('Guardian linked.');
        } catch (err) {
            Alert.alert('Error', err.message);
            Speech.speak('Failed to link Guardian.');
        } finally {
            setAddingContact(false);
        }
    };

    const startLocationTracking = async () => {
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
            Speech.speak('Location permission denied.');
            return;
        }

        Location.watchPositionAsync(
            {
                accuracy: Location.Accuracy.BestForNavigation,
                timeInterval: 1500, // 1.5 seconds frequency
                distanceInterval: 2,
            },
            (loc) => {
                // Only send updates if accuracy is reasonable (ignore clearly bad data)
                if (loc.coords.accuracy > 100) return;

                setLocation(loc.coords);
                if (userData) {
                    socketService.emitLocationUpdate({
                        userId: userData.id,
                        lat: loc.coords.latitude,
                        lng: loc.coords.longitude,
                        emergencyContacts: userData.emergencyContacts ? userData.emergencyContacts.map(c => c.id) : [],
                    });
                }
            }
        );
    };

    const handleSOS = async () => {
        try {
            Speech.speak('Requesting fresh GPS coordinates...');
            // Force a fresh high-accuracy position (no timeout to ensure lock)
            const freshLoc = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.BestForNavigation
            });

            const token = await AsyncStorage.getItem('userToken');
            const res = await triggerSOS(token, freshLoc.coords.latitude, freshLoc.coords.longitude);

            setSosActive(true);
            Speech.speak('SOS Alert Triggered. Guardians have been notified.');

            console.log('[SOS] Emitting SOS Trigger via Socket:', {
                userId: userData.id,
                contacts: userData.emergencyContacts ? userData.emergencyContacts.map(c => c.id) : [],
                sosId: res.sosId,
            });

            socketService.emitSosTrigger({
                userId: userData.id,
                lat: freshLoc.coords.latitude,
                lng: freshLoc.coords.longitude,
                emergencyContacts: userData.emergencyContacts ? userData.emergencyContacts.map(c => c.id) : [],
                sosId: res.sosId,
            });

            // Backend automatically sends Twilio SMS to all Guardian phones now.
            // Here you would also send signal to ESP32: e.g., fetch('http://esp32-ip/trigger-alarm')
        } catch (error) {
            Speech.speak('Failed to trigger SOS. Check internet connection.');
        }
    };

    const announceLocation = async () => {
        if (!location) {
            Speech.speak('Location not available yet. Please wait.');
            return;
        }

        setIsLocating(true);
        Speech.speak('Locating you now... Please wait.');

        try {
            const geocodeResult = await Location.reverseGeocodeAsync({
                latitude: location.latitude,
                longitude: location.longitude
            });

            if (geocodeResult && geocodeResult.length > 0) {
                const place = geocodeResult[0];
                const street = place.street || place.name || 'an unknown street';
                const city = place.city || place.subregion || 'your city';

                const announcement = `You are currently near ${street}, ${city}.`;
                console.log('[Location] Announced:', announcement);
                Speech.speak(announcement);
            } else {
                Speech.speak('Sorry, I could not determine your exact street address.');
            }
        } catch (error) {
            console.error('[Location] Reverse geocode error:', error);
            Speech.speak('Sorry, there was an error finding your location.');
        } finally {
            setIsLocating(false);
        }
    };

    const handleConnectDevice = async () => {
        Speech.speak('Checking ESP32 connection...');
        addLog('Pinging ESP32...');
        const isReachable = await testESP32Connection();

        if (isReachable) {
            setEspConnected(true);
            addLog('Connected to ESP32 successfully!');
            Speech.speak('ESP32 device connected.');
        } else {
            setEspConnected(false);
            addLog('ESP32 unreachable. Please connect to its Wi-Fi network.');
            Speech.speak('ESP32 not found. Redirecting to Wi-Fi settings.');
            try {
                if (Platform.OS === 'android') {
                    await Linking.sendIntent('android.settings.WIFI_SETTINGS');
                } else {
                    await Linking.openSettings();
                }
            } catch (error) {
                console.error('Failed to open settings:', error);
                Alert.alert('Error', 'Could not open Wi-Fi settings automatically.');
            }
        }
    };

    const handleLogout = () => {
        Speech.speak('Logging out of BlindGuard.');
        Animated.sequence([
            Animated.timing(logoutScale, { toValue: 0.8, duration: 100, useNativeDriver: true }),
            Animated.timing(logoutScale, { toValue: 1, duration: 100, useNativeDriver: true })
        ]).start(async () => {
            await AsyncStorage.clear();
            socketService.disconnect();
            navigation.replace('Login');
        });
    };

    const logoutScale = useRef(new Animated.Value(1)).current;

    return (
        <View style={styles.container}>
            {/* Dashing Top-Right Logout Button */}
            <Animated.View style={[styles.topRightLogout, { transform: [{ scale: logoutScale }] }]}>
                <TouchableOpacity
                    onPress={handleLogout}
                    accessibilityLabel="Log Out"
                    accessibilityHint="Double tap to log out of the application"
                    style={styles.logoutBtnInner}
                >
                    <Text style={styles.logoutBtnText}>🚪</Text>
                </TouchableOpacity>
            </Animated.View>

            {/* Massive SOS Button filling the top half of the screen */}
            <TouchableOpacity
                style={[styles.sosButton, sosActive && styles.sosActive]}
                onPress={handleSOS}
                accessibilityLabel="Emergency SOS Button"
                accessibilityHint="Double tap to immediately alert your guardians"
            >
                <Text style={styles.sosText}>{sosActive ? 'SOS ACTIVE' : 'PRESS FOR SOS'}</Text>
            </TouchableOpacity>

            <View style={styles.addGuardianContainer}>
                <TextInput
                    style={styles.guardianInput}
                    placeholder="Guardian Phone Number"
                    placeholderTextColor="#999"
                    keyboardType="phone-pad"
                    value={guardianPhone}
                    onChangeText={setGuardianPhone}
                    accessibilityLabel="Enter guardian phone number"
                />
                <TouchableOpacity
                    style={styles.addGuardianBtn}
                    onPress={handleAddGuardian}
                    disabled={addingContact}
                    accessibilityLabel="Link Guardian Device"
                >
                    {addingContact ? <ActivityIndicator color="#fff" /> : <Text style={styles.addGuardianText}>Link Guardian</Text>}
                </TouchableOpacity>
            </View>

            <View style={styles.logContainer}>
                <View style={styles.logHeaderRow}>
                    <Text style={styles.logTitle}>ESP32 Event Log</Text>
                    <Text style={[styles.backendStatus, backendConnected ? styles.bgOnline : styles.bgOffline]}>
                        API: {backendConnected ? 'ONLINE' : 'OFFLINE'}
                    </Text>
                </View>
                <View style={styles.logBox}>
                    {espLogs.length === 0 ? (
                        <Text style={styles.logItem}>No events yet.</Text>
                    ) : (
                        espLogs.map((log, i) => <Text key={i} style={styles.logItem}>{log}</Text>)
                    )}
                </View>
            </View>

            <View style={styles.controlsContainer}>
                <View style={styles.rowControls}>
                    <TouchableOpacity
                        style={[styles.controlButton, styles.halfButton]}
                        onPress={() => navigation.navigate('NavigationScreen')}
                        accessibilityLabel="Start Navigation"
                        accessibilityHint="Double tap to open real-time audio navigation"
                    >
                        <Text style={styles.controlText}>🧭 Navigate</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.controlButton, styles.halfButton]}
                        onPress={announceLocation}
                        disabled={isLocating}
                        accessibilityLabel="Where Am I?"
                        accessibilityHint="Double tap to hear your current street address"
                    >
                        <Text style={styles.controlText}>
                            {isLocating ? '⏳ Locating...' : '📍 Where Am I'}
                        </Text>
                    </TouchableOpacity>
                </View>

                <TouchableOpacity
                    style={[styles.controlButton, espConnected ? styles.espActive : styles.espInactive]}
                    onPress={handleConnectDevice}
                    accessibilityLabel="Toggle Device Connection"
                    accessibilityHint="Double tap to open Wi-Fi settings to connect your hardware device"
                >
                    <Text style={styles.controlText}>
                        {espConnected ? '🔌 Device Active' : '🔌 Connect Device'}
                    </Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000', // High contrast
    },
    topRightLogout: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 50 : 30, // Account for status bar
        right: 20,
        zIndex: 100, // Ensure it floats above the SOS button
        backgroundColor: 'rgba(255, 255, 255, 0.2)',
        borderRadius: 25,
        elevation: 5,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.3,
        shadowRadius: 3,
    },
    logoutBtnInner: {
        width: 50,
        height: 50,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 25,
        backgroundColor: '#1976D2',
        borderWidth: 2,
        borderColor: '#fff',
    },
    logoutBtnText: {
        fontSize: 24,
    },
    sosButton: {
        flex: 0.6,
        backgroundColor: '#D32F2F', // Deep red
        justifyContent: 'center',
        alignItems: 'center',
        width: width,
    },
    sosActive: {
        backgroundColor: '#ff0000', // Brighter red when active
    },
    sosText: {
        color: '#fff',
        fontSize: 48,
        fontWeight: '900',
        textAlign: 'center',
    },
    addGuardianContainer: {
        flexDirection: 'row',
        paddingHorizontal: 20,
        paddingTop: 20,
        backgroundColor: '#000'
    },
    guardianInput: {
        flex: 1,
        backgroundColor: '#222',
        color: '#fff',
        padding: 15,
        borderRadius: 10,
        fontSize: 16,
        marginRight: 10,
        borderWidth: 1,
        borderColor: '#444'
    },
    addGuardianBtn: {
        backgroundColor: '#1976D2',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
        borderRadius: 10,
    },
    addGuardianText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 16
    },
    controlsContainer: {
        flex: 0.4,
        padding: 20,
        justifyContent: 'space-around',
    },
    rowControls: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    halfButton: {
        flex: 0.48,
        padding: 15,
    },
    controlButton: {
        backgroundColor: '#333',
        padding: 20,
        borderRadius: 15,
        alignItems: 'center',
        marginVertical: 10,
    },
    espActive: {
        backgroundColor: '#388E3C', // Green
    },
    espInactive: {
        backgroundColor: '#555',
    },
    controlText: {
        color: '#fff',
        fontSize: 18,
        fontWeight: 'bold',
        textAlign: 'center'
    },
    logContainer: {
        flex: 0.3,
        paddingHorizontal: 20,
        paddingTop: 10,
    },
    logTitle: {
        color: '#aaa',
        fontSize: 16,
        fontWeight: 'bold',
    },
    logHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 5,
    },
    backendStatus: {
        fontSize: 12,
        fontWeight: 'bold',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 4,
        overflow: 'hidden',
    },
    bgOnline: {
        backgroundColor: '#28a745',
        color: '#fff',
    },
    bgOffline: {
        backgroundColor: '#dc3545',
        color: '#fff',
    },
    logBox: {
        flex: 1,
        backgroundColor: '#111',
        padding: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#333',
        overflow: 'hidden'
    },
    logItem: {
        color: '#00FF00', // Hacker matrix green for hardware logs
        fontSize: 14,
        marginBottom: 4,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    }
});
