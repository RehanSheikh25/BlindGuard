import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import MapView, { Marker, Circle, Polyline } from 'react-native-maps';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { socketService } from '../services/socket';
import { calculateDistance, fetchRouteProfile } from '../services/navigation';

export default function GuardianDashboard({ navigation }) {
    const [userData, setUserData] = useState(null);
    const [trackedUserLocation, setTrackedUserLocation] = useState(null);
    const [activeSOS, setActiveSOS] = useState(false);
    const [showMap, setShowMap] = useState(true);
    const [backendConnected, setBackendConnected] = useState(false);

    // Navigation State
    const [guardianLocation, setGuardianLocation] = useState(null);
    const [navigationRoute, setNavigationRoute] = useState(null);
    const [isNavigating, setIsNavigating] = useState(false);
    const [lastInstruction, setLastInstruction] = useState('');

    const routeDestRef = useRef(null);
    const locationWatcher = useRef(null);
    const stepIndexRef = useRef(0);
    const routeRef = useRef(null);

    useEffect(() => {
        loadUserAndConnect();

        // Monitor socket connectivity
        const intervalId = setInterval(() => {
            setBackendConnected(socketService.socket?.connected || false);
        }, 2000);

        return () => {
            clearInterval(intervalId);
            socketService.disconnect();
            if (locationWatcher.current) {
                locationWatcher.current.remove();
            }
            Speech.stop();
        };
    }, []);

    const loadUserAndConnect = async () => {
        try {
            console.log('GuardianDashboard: Loading user data...');
            const dataStr = await AsyncStorage.getItem('userData');
            if (dataStr) {
                let user;
                try {
                    user = JSON.parse(dataStr);
                } catch (parseErr) {
                    console.error('GuardianDashboard: JSON Parse error', parseErr);
                    return;
                }

                console.log('GuardianDashboard: User data loaded:', user.id, user.role);
                setUserData(user);

                // If user has a 'watching' list from login, use the first one's last location
                if (user.watching && Array.isArray(user.watching) && user.watching.length > 0) {
                    const firstUser = user.watching[0];
                    console.log('GuardianDashboard: Found watched user:', firstUser.name);
                    if (firstUser.lastLat !== null && firstUser.lastLng !== null) {
                        const lat = Number(firstUser.lastLat);
                        const lng = Number(firstUser.lastLng);

                        if (!isNaN(lat) && !isNaN(lng)) {
                            console.log('GuardianDashboard: Setting initial location:', lat, lng);
                            setTrackedUserLocation({
                                latitude: lat,
                                longitude: lng,
                            });
                        }
                    }
                }

                if (user.id) {
                    socketService.connect(user.id);
                }

                // Listen for standard location updates
                socketService.onGuardianLocationUpdate((data) => {
                    console.log('GuardianDashboard: Received location update:', data);
                    if (data && data.lat !== null && data.lng !== null) {
                        const lat = Number(data.lat);
                        const lng = Number(data.lng);
                        if (!isNaN(lat) && !isNaN(lng)) {
                            const newLoc = { latitude: lat, longitude: lng };
                            setTrackedUserLocation(newLoc);

                            // Dynamic Recalculation Check for navigation
                            if (isNavigating && routeDestRef.current) {
                                const distToOldDest = calculateDistance(
                                    newLoc.latitude, newLoc.longitude,
                                    routeDestRef.current.latitude, routeDestRef.current.longitude
                                );
                                // If the blind user moved more than 50 meters from the destination we routed to, recalculate
                                if (distToOldDest > 50 && guardianLocation) {
                                    console.log('[Guardian] Blind User moved significantly! Recalculating rescue route.');
                                    calculateRescueRoute(guardianLocation, newLoc);
                                }
                            }
                        }
                    }
                });

                // Listen for SOS
                socketService.onGuardianSosAlert((data) => {
                    console.log('GuardianDashboard: Received SOS Alert!', data);
                    if (data && data.lat !== null && data.lng !== null) {
                        const lat = Number(data.lat);
                        const lng = Number(data.lng);
                        if (!isNaN(lat) && !isNaN(lng)) {
                            setTrackedUserLocation({
                                latitude: lat,
                                longitude: lng,
                            });
                            setActiveSOS(true);
                            Alert.alert('EMERGENCY!', `SOS triggered by user ${data?.userId || 'Unknown'}!`);
                        }
                    }
                });
            } else {
                console.log('GuardianDashboard: No user data found in storage');
            }
        } catch (e) {
            console.error('Failed to load guardian dashboard:', e);
            Alert.alert('Error', 'Dashboard failed to load properly. Please login again.');
        }
    };

    const handleLogout = async () => {
        await AsyncStorage.clear();
        socketService.disconnect();
        navigation.replace('Login');
    };

    const acknowledgeAlert = () => {
        setActiveSOS(false);
        // In production, hit backend to resolve SOS
        Alert.alert('Acknowledged', 'SOS status dismissed locally.');
    };

    const announce = (text) => {
        Speech.stop();
        Speech.speak(text);
        setLastInstruction(text);
    };

    const calculateRescueRoute = async (startLoc, destLoc) => {
        try {
            const routeData = await fetchRouteProfile(startLoc, destLoc, 'driving');
            if (routeData.steps.length > 0) {
                setNavigationRoute(routeData);
                routeRef.current = routeData;
                stepIndexRef.current = 0;
                routeDestRef.current = destLoc;
                announce('Rescue route calculated. ' + routeData.steps[0].instruction);
            }
        } catch (error) {
            console.error('[Guardian] Rescue Route Error:', error);
            announce('Failed to calculate route to the user.');
        }
    };

    const startRescueNavigation = async () => {
        if (!trackedUserLocation) return;

        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') throw new Error('Permission denied');

            setIsNavigating(true);

            // Get current position once and proceed immediately
            const currentLoc = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.BestForNavigation
            });

            console.log(`[Guardian] Starting rescue navigation immediately. Guardian Accuracy: ${currentLoc.coords.accuracy}m`);

            setGuardianLocation(currentLoc.coords);
            await calculateRescueRoute(currentLoc.coords, trackedUserLocation);

            // Start continuous tracking
            locationWatcher.current = await Location.watchPositionAsync(
                {
                    accuracy: Location.Accuracy.BestForNavigation,
                    timeInterval: 3000,
                    distanceInterval: 5
                },
                (newLocation) => {
                    const currentCoords = newLocation.coords;
                    setGuardianLocation(currentCoords);
                    checkRouteProgress(currentCoords);
                }
            );

        } catch (e) {
            console.error('Start Rescue error:', e);
            setIsNavigating(false);
            Alert.alert('Error', 'Could not locate your GPS to start navigation.');
        }
    };

    const checkRouteProgress = (currentCoords) => {
        const route = routeRef.current;
        const stepIndex = stepIndexRef.current;
        if (!route || stepIndex >= route.steps.length) return;

        const currentStep = route.steps[stepIndex];
        const distanceToStep = calculateDistance(
            currentCoords.latitude, currentCoords.longitude,
            currentStep.coord.latitude, currentStep.coord.longitude
        );

        // Within 15m of turn, give next instruction
        if (distanceToStep < 15) {
            const nextIndex = stepIndex + 1;
            if (nextIndex < route.steps.length) {
                const nextInstruction = route.steps[nextIndex].instruction;
                announce(nextInstruction);
                stepIndexRef.current = nextIndex;
            } else {
                announce("You have arrived at the user's location.");
                stopNavigation();
            }
        }
    };

    const stopNavigation = () => {
        setIsNavigating(false);
        setNavigationRoute(null);
        routeRef.current = null;
        if (locationWatcher.current) {
            locationWatcher.current.remove();
            locationWatcher.current = null;
        }
    };


    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                    <Text style={styles.headerTitle}>Guardian Dashboard</Text>
                    <Text style={[styles.backendStatus, backendConnected ? styles.bgOnline : styles.bgOffline]}>
                        API: {backendConnected ? 'ONLINE' : 'OFFLINE'}
                    </Text>
                </View>
                {userData && <Text style={styles.welcomeText}>User: {userData.name}</Text>}
                <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
                    <Text style={styles.logoutButtonText}>Logout</Text>
                </TouchableOpacity>
            </View>

            {
                activeSOS && (
                    <View style={styles.alertBanner}>
                        <Text style={styles.alertText}>🚨 SOS ACTIVE! 🚨</Text>
                        <TouchableOpacity style={styles.ackButton} onPress={acknowledgeAlert}>
                            <Text style={styles.ackText}>Dismiss</Text>
                        </TouchableOpacity>
                    </View>
                )
            }

            {
                activeSOS && trackedUserLocation && !isNavigating && (
                    <TouchableOpacity style={styles.rescueButton} onPress={startRescueNavigation}>
                        <Text style={styles.rescueText}>🚗 START RESCUE NAVIGATION</Text>
                    </TouchableOpacity>
                )
            }

            {
                isNavigating && (
                    <View style={styles.navBanner}>
                        <Text style={styles.navInstruction}>{lastInstruction || 'Following Route...'}</Text>
                        <TouchableOpacity style={styles.stopNavBtn} onPress={stopNavigation}>
                            <Text style={styles.stopNavText}>Stop Rescue</Text>
                        </TouchableOpacity>
                    </View>
                )
            }

            {
                trackedUserLocation && (
                    <View style={styles.debugInfo}>
                        <View style={styles.debugRow}>
                            <Text style={styles.debugText}>
                                Status: {trackedUserLocation ? 'Tracking Active' : 'Waiting for Data...'}
                            </Text>
                            <TouchableOpacity
                                style={[styles.safeModeBtn, !showMap && styles.safeModeActive]}
                                onPress={() => setShowMap(!showMap)}
                            >
                                <Text style={styles.safeModeText}>{showMap ? "Turn Off Map" : "Show Map"}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )
            }

            {
                showMap && trackedUserLocation && !isNaN(trackedUserLocation.latitude) && !isNaN(trackedUserLocation.longitude) ? (
                    <MapView
                        style={styles.map}
                        key={`map-${trackedUserLocation.latitude}-${trackedUserLocation.longitude}`}
                        initialRegion={{
                            latitude: trackedUserLocation.latitude,
                            longitude: trackedUserLocation.longitude,
                            latitudeDelta: 0.05,
                            longitudeDelta: 0.05,
                        }}
                    >
                        <Marker
                            coordinate={trackedUserLocation}
                            title="Blind User Position"
                            pinColor={activeSOS ? "red" : "blue"}
                        />

                        {guardianLocation && (
                            <Marker
                                coordinate={guardianLocation}
                                title="Your Position"
                                pinColor="green"
                            />
                        )}

                        {navigationRoute && navigationRoute.polyline && (
                            <Polyline
                                coordinates={navigationRoute.polyline}
                                strokeColor="#D32F2F"
                                strokeWidth={5}
                            />
                        )}
                    </MapView>
                ) : (
                    <View style={styles.waitingContainer}>
                        {!showMap && trackedUserLocation ? (
                            <Text style={styles.safeModeMsg}>Map is hidden. Monitoring data only.</Text>
                        ) : (
                            <ActivityIndicator size="large" color="#007BFF" />
                        )}
                        <Text style={styles.waitingText}>
                            {trackedUserLocation ? "Location Data Active" : "Waiting for user location..."}
                        </Text>
                    </View>
                )
            }
        </View >
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f5f5f5',
    },
    header: {
        paddingHorizontal: 20,
        paddingVertical: 15,
        backgroundColor: '#fff',
        borderBottomWidth: 1,
        borderColor: '#ddd',
        paddingTop: 40,
    },
    headerTitleRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#007BFF',
    },
    backendStatus: {
        fontSize: 10,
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
    welcomeText: {
        fontSize: 14,
        color: '#666',
        marginTop: 5,
        marginBottom: 10,
    },
    logoutButton: {
        backgroundColor: '#FF3B30',
        paddingVertical: 8,
        paddingHorizontal: 15,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 5,
    },
    logoutButtonText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 15,
    },
    alertBanner: {
        backgroundColor: '#D32F2F',
        padding: 15,
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    alertText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 16,
    },
    ackButton: {
        backgroundColor: '#fff',
        padding: 8,
        borderRadius: 5,
    },
    ackText: {
        color: '#D32F2F',
        fontWeight: 'bold',
    },
    subHeaderText: {
        fontSize: 14,
        color: '#666',
        marginTop: 4,
    },
    debugInfo: {
        padding: 10,
        backgroundColor: '#eee',
        borderBottomWidth: 1,
        borderColor: '#ccc',
    },
    debugText: {
        fontWeight: 'bold',
        fontSize: 12,
        color: '#333',
    },
    debugRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    safeModeBtn: {
        padding: 6,
        backgroundColor: '#007BFF',
        borderRadius: 4,
    },
    safeModeActive: {
        backgroundColor: '#28a745',
    },
    safeModeText: {
        color: '#fff',
        fontSize: 10,
        fontWeight: 'bold',
    },
    safeModeMsg: {
        fontSize: 16,
        color: '#28a745',
        fontWeight: 'bold',
        marginBottom: 10,
    },
    coordsText: {
        fontSize: 12,
        color: '#555',
        fontFamily: 'monospace',
    },
    map: {
        flex: 1,
        width: '100%',
    },
    waitingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    waitingText: {
        fontSize: 18,
        color: '#666',
    },
    rescueButton: {
        backgroundColor: '#28a745',
        padding: 15,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rescueText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 18,
    },
    navBanner: {
        backgroundColor: '#111',
        padding: 15,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    navInstruction: {
        color: '#00FF00',
        fontSize: 14,
        fontWeight: 'bold',
        flex: 1,
        marginRight: 10,
    },
    accuracyLoading: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    accuracyText: {
        color: '#FFFC00',
        fontSize: 12,
        fontWeight: 'bold',
        marginLeft: 10,
    },
    stopNavBtn: {
        backgroundColor: '#D32F2F',
        padding: 8,
        borderRadius: 5,
    },
    stopNavText: {
        color: '#fff',
        fontWeight: 'bold',
    }
});
