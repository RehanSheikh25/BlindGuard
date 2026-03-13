import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Keyboard } from 'react-native';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { calculateDistance, fetchRouteProfile, geocodeAddress } from '../services/navigation';

export default function NavigationScreen({ navigation }) {
    const [destination, setDestination] = useState('');
    const [isRouting, setIsRouting] = useState(false);
    const [activeRoute, setActiveRoute] = useState(null);
    const [currentStepIndex, setCurrentStepIndex] = useState(0);
    const [lastInstruction, setLastInstruction] = useState('');
    const [currentLocation, setCurrentLocation] = useState(null);
    const [accuracyStatus, setAccuracyStatus] = useState('');
    const [isStabilizing, setIsStabilizing] = useState(false);
    const [choices, setChoices] = useState([]); // New: For multiple discovery results

    // Using refs for values needed inside the watchPositionAsync callback to avoid stale closures
    const locationWatcher = useRef(null);
    const routeRef = useRef(null);
    const stepIndexRef = useRef(0);

    useEffect(() => {
        return () => {
            stopNavigation();
        };
    }, []);

    const stopNavigation = () => {
        if (locationWatcher.current) {
            locationWatcher.current.remove();
            locationWatcher.current = null;
        }
        Speech.stop();
        setActiveRoute(null);
        setLastInstruction('');
        setIsRouting(false);
        setChoices([]);
        routeRef.current = null;
        stepIndexRef.current = 0;
    };

    const handleBack = () => {
        stopNavigation();
        navigation.goBack();
    };

    const announce = (text) => {
        Speech.stop();
        Speech.speak(text);
        setLastInstruction(text);
    };

    const getCurrentPositionWithTimeout = async (options, timeout = 15000) => {
        return Promise.race([
            Location.getCurrentPositionAsync(options),
            new Promise((_, reject) => setTimeout(() => reject(new Error('GPS timeout')), timeout))
        ]);
    };

    const startRoute = async () => {
        if (!destination.trim()) {
            announce('Please enter a destination.');
            return;
        }

        Keyboard.dismiss();
        setIsRouting(true);
        setIsStabilizing(true);
        setAccuracyStatus('Averaging satellite signals...');
        announce(`Stabilizing GPS for ${destination}. Please stay still.`);

        try {
            // Check if GPS is even enabled
            const enabled = await Location.hasServicesEnabledAsync();
            if (!enabled) {
                throw new Error('Please enable GPS/Location services on your device.');
            }

            // 1. Ultra-Robust GPS Stabilization (Smart Sampling)
            const samples = [];
            const MAX_SAMPLES = 3;
            let geocodePromise = null;

            for (let i = 0; i < MAX_SAMPLES; i++) {
                setAccuracyStatus(`Locking Satellites... ${i + 1}/${MAX_SAMPLES}`);
                try {
                    // Try to get high-accuracy position with 8s timeout (aggressive)
                    const sample = await getCurrentPositionWithTimeout({
                        accuracy: Location.Accuracy.BestForNavigation
                    }, 8000);

                    samples.push(sample.coords);

                    // PIPELINE: Start searching as soon as we have the first stable coordinate!
                    if (i === 0) {
                        console.log(`[Pipelined] Starting search on first GPS sample.`);
                        geocodePromise = geocodeAddress(destination, sample.coords);
                    }

                    // Smart Skip: If the first sample is already high accuracy, proceed immediately!
                    if (i === 0 && sample.coords.accuracy <= 10) break;

                } catch (err) {
                    console.warn(`[Navigation] Sample ${i + 1} failed: ${err.message}`);

                    // FALLBACK LOGIC
                    if (i === 0) {
                        // If first sample fails, try a fast lookup or last known
                        setAccuracyStatus('Signal weak. Using network fallback...');
                        try {
                            const fallback = await Location.getCurrentPositionAsync({
                                accuracy: Location.Accuracy.Balanced
                            });
                            samples.push(fallback.coords);
                            geocodePromise = geocodeAddress(destination, fallback.coords);
                        } catch (fallbackErr) {
                            // Last resort: Absolute last known location from cache
                            const lastKnown = await Location.getLastKnownPositionAsync();
                            if (lastKnown) {
                                samples.push(lastKnown.coords);
                                geocodePromise = geocodeAddress(destination, lastKnown.coords);
                            } else {
                                throw new Error("GPS failed. Please ensure you have a clear view of the sky.");
                            }
                        }
                    } else {
                        // If we already have at least one sample, don't crash, just stop sampling
                        console.log("[Navigation] Proceeding with partial samples due to timeout.");
                        break;
                    }
                }
                if (i < MAX_SAMPLES - 1) await new Promise(r => setTimeout(r, 200));
            }

            // Average the coordinates
            const avgLat = samples.reduce((sum, s) => sum + s.latitude, 0) / samples.length;
            const avgLng = samples.reduce((sum, s) => sum + s.longitude, 0) / samples.length;
            const avgAccuracy = samples.reduce((sum, s) => sum + s.accuracy, 0) / samples.length;

            console.log(`[Navigation] GPS Stabilized. Avg Accuracy: ${avgAccuracy.toFixed(1)}m`);

            // 20m Accuracy Barrier check (Slightly relaxed for reliability)
            if (avgAccuracy > 20) {
                announce(`Signal too weak for safe navigation. Please move to an open area.`);
                setIsRouting(false);
                setIsStabilizing(false);
                return;
            }

            const startCoords = { latitude: avgLat, longitude: avgLng };
            setCurrentLocation(startCoords);
            setIsStabilizing(false);

            // 2. Await the results of the pipelined search
            setAccuracyStatus('Finalizing discovery...');

            if (!geocodePromise) {
                // This shouldn't happen unless GPS failed to get even one sample
                throw new Error('GPS signal failed. Please try again in an open area.');
            }

            const results = await geocodePromise;

            if (!results || results.length === 0) {
                throw new Error('No matches found for "' + destination + '". Please be more specific.');
            }

            if (results.length > 1) {
                // RE-CALCULATE Distances using the final stable averaged coordinates
                // to ensure the list shown to the user is perfectly accurate.
                const refinedResults = results.map(r => {
                    const d = calculateDistance(startCoords.latitude, startCoords.longitude, r.latitude, r.longitude);
                    return { ...r, distance: d };
                });

                // Sort one last time by the refined distance
                refinedResults.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));

                setChoices(refinedResults);
                setIsRouting(false);
                announce(`Found ${refinedResults.length} matches near you. Please select your destination from the list.`);
                return;
            }

            // Exactly 1 perfect match found
            const destCoords = results[0];
            confirmSelection(startCoords, destCoords);

        } catch (error) {
            setIsRouting(false);
            setIsStabilizing(false);
            setAccuracyStatus('');
            console.error('[Navigation] Start Error:', error);
            announce(error.message || 'Failed to calculate route. Please try again.');
        }
    };

    const confirmSelection = async (start = null, destCoords) => {
        try {
            const startCoords = start || currentLocation;
            setIsRouting(true);
            setChoices([]);
            setAccuracyStatus('Calculating walking route...');

            const displayName = (destCoords.name || 'Destination').split(',')[0];
            announce(`Heading to ${displayName}. Calculating route.`);

            const routeData = await fetchRouteProfile(startCoords, destCoords, 'foot');
            if (routeData.steps.length === 0) {
                throw new Error('No valid walking route found.');
            }

            routeRef.current = { ...routeData, destinationCoords: destCoords };
            stepIndexRef.current = 0;
            setActiveRoute(routeData);
            setAccuracyStatus('');
            setIsRouting(false);

            // IMMEDIATE VERBAL CUE: Don't wait for GPS watcher to announce the first step!
            if (routeData.steps.length > 0) {
                const firstStep = routeData.steps[0].instruction;
                announce(`Route found. ${firstStep}`);
            }

            startTracking();
        } catch (error) {
            setIsRouting(false);
            setAccuracyStatus('');
            announce("Routing failed. Please try a different destination.");
        }
    };

    const startTracking = async () => {
        locationWatcher.current = await Location.watchPositionAsync(
            {
                accuracy: Location.Accuracy.BestForNavigation,
                timeInterval: 1500, // 1.5 seconds frequency
                distanceInterval: 2,
                // Background support for Android
                foregroundService: {
                    notificationTitle: 'BlindGuard Navigation',
                    notificationBody: 'Live audio guidance is active.',
                    notificationColor: '#1976D2',
                },
            },
            (newLocation) => {
                const currentCoords = newLocation.coords;

                // Accuracy Filter: Ignore updates > 20 meters accuracy during navigation
                if (currentCoords.accuracy > 20) {
                    console.log(`[Navigation] Ignoring low-accuracy update: ${currentCoords.accuracy.toFixed(1)}m`);
                    return;
                }

                setCurrentLocation(currentCoords);
                checkRouteProgress(currentCoords);
            }
        );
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

        // If we are within 15 meters of the turn node, announce the NEXT instruction
        if (distanceToStep < 15) {
            const nextIndex = stepIndex + 1;
            if (nextIndex < route.steps.length) {
                const nextInstruction = route.steps[nextIndex].instruction;
                announce(nextInstruction);
                stepIndexRef.current = nextIndex;
                setCurrentStepIndex(nextIndex);
            } else {
                announce("You have arrived at your destination.");
                stopNavigation();
            }
            return;
        }

        // Off-Route Recalculation Check
        // If the user is more than 30 meters away from the CURRENT target step coordinate,
        // and we haven't reached it yet, they might be off-track.
        if (distanceToStep > 40) {
            console.log('[Navigation] User appears off-track. Triggering dynamic recalculation...');
            announce('Off track. Recalculating your route.');
            // Only recalculate if we have a destination ref
            if (routeRef.current && routeRef.current.destinationCoords) {
                recalculateRoute(currentCoords, routeRef.current.destinationCoords);
            }
        }
    };

    const recalculateRoute = async (startCoords, destCoords) => {
        try {
            const routeData = await fetchRouteProfile(startCoords, destCoords, 'foot');
            if (routeData.steps.length > 0) {
                routeRef.current = routeData;
                stepIndexRef.current = 0;
                setActiveRoute(routeData);
                announce('Route updated. ' + routeData.steps[0].instruction);
            }
        } catch (error) {
            console.error('[Navigation] Recalculation Error:', error);
        }
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <TouchableOpacity onPress={handleBack} style={styles.backButton} accessibilityLabel="Go Back">
                    <Text style={styles.backText}>⬅ Back</Text>
                </TouchableOpacity>
                <Text style={styles.title}>Audio Walker</Text>
            </View>

            {choices.length > 0 ? (
                <View style={styles.choiceContainer}>
                    <Text style={styles.choiceHeader}>Multiple matches found:</Text>
                    {choices.map((item, idx) => (
                        <TouchableOpacity
                            key={idx}
                            style={styles.choiceItem}
                            onPress={() => confirmSelection(null, item)}
                        >
                            <Text style={styles.choiceName} numberOfLines={2}>{item.name}</Text>
                            <Text style={styles.choiceDist}>{item.distance ? `${(item.distance / 1000).toFixed(1)} km away` : 'Distance unknown'}</Text>
                        </TouchableOpacity>
                    ))}
                    <TouchableOpacity style={styles.cancelChoice} onPress={() => setChoices([])}>
                        <Text style={styles.cancelChoiceText}>Go Back</Text>
                    </TouchableOpacity>
                </View>
            ) : !activeRoute ? (
                <View style={styles.inputContainer}>
                    <Text style={styles.label}>Where do you want to walk to?</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="E.g., Central Park, Starbucks"
                        placeholderTextColor="#aaa"
                        value={destination}
                        onChangeText={setDestination}
                        accessibilityLabel="Enter destination"
                        accessibilityHint="Use your keyboard dictation to speak your destination"
                    />

                    <TouchableOpacity
                        style={styles.goButton}
                        onPress={startRoute}
                        disabled={isRouting}
                        accessibilityLabel="Start Walking Route"
                    >
                        {isRouting ? (
                            <View style={styles.loadingContainer}>
                                <ActivityIndicator color="#fff" size="large" />
                                {accuracyStatus ? <Text style={styles.accuracyStatusText}>{accuracyStatus}</Text> : null}
                            </View>
                        ) : (
                            <Text style={styles.goText}>Start Route</Text>
                        )}
                    </TouchableOpacity>

                    {/* Quick Selection Categories */}
                    <Text style={styles.quickTitle}>Quick Nearby Search</Text>
                    <View style={styles.quickGrid}>
                        {['Hospital', 'ATM', 'Pharmacy', 'Bus Stop'].map(cat => (
                            <TouchableOpacity
                                key={cat}
                                style={styles.catButton}
                                onPress={() => { setDestination(cat); setTimeout(startRoute, 100); }}
                            >
                                <Text style={styles.catText}>{cat}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            ) : (
                <View style={styles.activeContainer}>
                    <MapView
                        style={styles.map}
                        initialRegion={{
                            latitude: currentLocation?.latitude || 0,
                            longitude: currentLocation?.longitude || 0,
                            latitudeDelta: 0.01,
                            longitudeDelta: 0.01,
                        }}
                        region={currentLocation ? {
                            latitude: currentLocation.latitude,
                            longitude: currentLocation.longitude,
                            latitudeDelta: 0.005,
                            longitudeDelta: 0.005,
                        } : undefined}
                        showsUserLocation={true}
                    >
                        {/* Destination Marker */}
                        {activeRoute && activeRoute.steps.length > 0 && (
                            <Marker
                                coordinate={activeRoute.steps[activeRoute.steps.length - 1].coord}
                                title={destination}
                                pinColor="red"
                            />
                        )}

                        {/* Intersection Turn Markers */}
                        {activeRoute && activeRoute.steps.length > 0 && activeRoute.steps.map((step, index) => {
                            // Don't draw a turn marker on the final destination coordinate
                            if (index === activeRoute.steps.length - 1) return null;
                            return (
                                <Marker
                                    key={`turn-${index}`}
                                    coordinate={step.coord}
                                    title={`Turn ${index + 1}`}
                                    description={step.instruction}
                                    pinColor="blue"
                                />
                            );
                        })}

                        {/* Route Polyline */}
                        {activeRoute && activeRoute.polyline && (
                            <Polyline
                                coordinates={activeRoute.polyline}
                                strokeColor="#1976D2"
                                strokeWidth={6}
                            />
                        )}
                    </MapView>

                    <View style={styles.audioOverlay}>
                        <View style={styles.pulseIndicator}>
                            <ActivityIndicator color="#00FF00" size="large" />
                            <Text style={styles.trackingText}>GPS Tracking Active</Text>
                        </View>

                        <Text style={styles.instructionText}>
                            {lastInstruction || "Following Route..."}
                        </Text>

                        <TouchableOpacity
                            style={styles.repeatButton}
                            onPress={() => announce(lastInstruction)}
                            accessibilityLabel="Repeat Instruction"
                        >
                            <Text style={styles.repeatText}>🔊 Repeat</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.cancelButton}
                            onPress={stopNavigation}
                            accessibilityLabel="Cancel Route"
                        >
                            <Text style={styles.cancelText}>❌ Cancel Route</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingTop: 50,
        paddingHorizontal: 20,
        paddingBottom: 20,
        backgroundColor: '#111',
        borderBottomWidth: 1,
        borderColor: '#333'
    },
    backButton: {
        padding: 10,
        marginRight: 10,
    },
    backText: {
        color: '#1976D2',
        fontSize: 18,
        fontWeight: 'bold',
    },
    title: {
        color: '#fff',
        fontSize: 22,
        fontWeight: 'bold',
    },
    inputContainer: {
        flex: 1,
        padding: 20,
        justifyContent: 'center',
    },
    label: {
        color: '#fff',
        fontSize: 20,
        marginBottom: 20,
        fontWeight: 'bold',
        textAlign: 'center'
    },
    input: {
        backgroundColor: '#222',
        color: '#fff',
        padding: 20,
        fontSize: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: '#1976D2',
        marginBottom: 30,
    },
    goButton: {
        backgroundColor: '#28a745',
        padding: 25,
        borderRadius: 15,
        alignItems: 'center',
    },
    goText: {
        color: '#fff',
        fontSize: 24,
        fontWeight: 'bold',
    },
    loadingContainer: {
        alignItems: 'center',
    },
    accuracyStatusText: {
        color: '#FFFC00',
        fontSize: 14,
        marginTop: 10,
        fontWeight: 'bold',
    },
    activeContainer: {
        flex: 1,
    },
    map: {
        flex: 0.5,
        width: '100%',
    },
    audioOverlay: {
        flex: 0.5,
        padding: 20,
        backgroundColor: '#000',
        justifyContent: 'center',
        alignItems: 'center',
        borderTopWidth: 2,
        borderColor: '#333'
    },
    pulseIndicator: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 40,
        backgroundColor: '#111',
        padding: 15,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#00FF00'
    },
    trackingText: {
        color: '#00FF00',
        fontSize: 18,
        fontWeight: 'bold',
        marginLeft: 10,
    },
    instructionText: {
        color: '#fff',
        fontSize: 28,
        fontWeight: 'bold',
        textAlign: 'center',
        marginBottom: 50,
        minHeight: 100,
    },
    repeatButton: {
        backgroundColor: '#1976D2',
        padding: 25,
        borderRadius: 15,
        width: '100%',
        alignItems: 'center',
        marginBottom: 20,
    },
    repeatText: {
        color: '#fff',
        fontSize: 24,
        fontWeight: 'bold',
    },
    cancelButton: {
        backgroundColor: '#D32F2F',
        padding: 25,
        borderRadius: 15,
        width: '100%',
        alignItems: 'center',
    },
    cancelText: {
        color: '#fff',
        fontSize: 24,
        fontWeight: 'bold',
    },
    quickTitle: {
        color: '#aaa',
        fontSize: 16,
        textAlign: 'center',
        marginTop: 40,
        marginBottom: 15,
        textTransform: 'uppercase',
        letterSpacing: 1
    },
    quickGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
    },
    catButton: {
        backgroundColor: '#111',
        borderWidth: 1,
        borderColor: '#333',
        width: '48%',
        padding: 15,
        borderRadius: 10,
        marginBottom: 15,
        alignItems: 'center'
    },
    catText: {
        color: '#fff',
        fontSize: 16,
        fontWeight: 'bold',
    },
    choiceContainer: {
        flex: 1,
        padding: 20,
        backgroundColor: '#000',
    },
    choiceHeader: {
        color: '#fff',
        fontSize: 24,
        fontWeight: 'bold',
        marginBottom: 20,
        textAlign: 'center'
    },
    choiceItem: {
        backgroundColor: '#111',
        padding: 20,
        borderRadius: 15,
        borderWidth: 1,
        borderColor: '#1976D2',
        marginBottom: 15,
    },
    choiceName: {
        color: '#fff',
        fontSize: 18,
        fontWeight: 'bold',
        marginBottom: 5,
    },
    choiceDist: {
        color: '#1976D2',
        fontSize: 16,
    },
    cancelChoice: {
        marginTop: 20,
        padding: 20,
        alignItems: 'center',
    },
    cancelChoiceText: {
        color: '#D32F2F',
        fontSize: 20,
        fontWeight: 'bold',
    }
});
