import React, { useState, useEffect, useContext, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Vibration } from 'react-native';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import socket from '../utils/socket';
import { AuthContext } from '../context/AuthContext';

export default function BlindDashboard() {
    const { user, logout } = useContext(AuthContext);
    const [sosActive, setSosActive] = useState(false);
    const [location, setLocation] = useState(null);
    const watchIdRef = useRef(null);

    useEffect(() => {
        socket.connect();
        socket.emit('join_room', { room: 'global_guardians' });

        return () => {
            socket.disconnect();
            if (watchIdRef.current) {
                watchIdRef.current.remove();
            }
        };
    }, []);

    const triggerSOS = async () => {
        Speech.speak('SOS Triggered. Contacting guardians and sharing location.');
        Vibration.vibrate([500, 500, 500, 500], true); // Vibrate pattern continuously
        setSosActive(true);

        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
            Speech.speak('Location permission denied. Cannot share location.');
            Alert.alert('Permission to access location was denied');
            return;
        }

        const loc = await Location.getCurrentPositionAsync({});
        setLocation(loc.coords);

        // Emit SOS
        socket.emit('sos_alert', {
            user: { id: user._id, name: user.name, phone: user.phone },
            location: loc.coords,
            room: 'global_guardians' // or specific guardian ID room
        });

        // Start tracking
        watchIdRef.current = await Location.watchPositionAsync(
            {
                accuracy: Location.Accuracy.High,
                timeInterval: 3000,
                distanceInterval: 1,
            },
            (newLoc) => {
                setLocation(newLoc.coords);
                socket.emit('location_update', {
                    user: user._id,
                    location: newLoc.coords,
                    room: 'global_guardians'
                });
            }
        );
    };

    const cancelSOS = () => {
        Speech.speak('SOS Cancelled.');
        Vibration.cancel();
        setSosActive(false);
        if (watchIdRef.current) {
            watchIdRef.current.remove();
            watchIdRef.current = null;
        }
    };

    return (
        <View style={styles.container}>
            <Text style={styles.greeting} accessibilityRole="header">
                Hello, {user?.name}
            </Text>

            {!sosActive ? (
                <TouchableOpacity
                    style={styles.sosButton}
                    onPress={triggerSOS}
                    delayLongPress={500}
                    accessibilityRole="button"
                    accessibilityLabel="Trigger Emergency SOS"
                    accessibilityHint="Double tap and hold to send an emergency alert"
                >
                    <Text style={styles.sosText}>SOS</Text>
                </TouchableOpacity>
            ) : (
                <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={cancelSOS}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel SOS Alert"
                >
                    <Text style={styles.cancelText}>CANCEL SOS</Text>
                </TouchableOpacity>
            )}

            {location && (
                <Text style={styles.infoText} accessibilityLiveRegion="polite">
                    Location: {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
                </Text>
            )}

            <TouchableOpacity
                style={styles.logoutButton}
                onPress={logout}
                accessibilityRole="button"
                accessibilityLabel="Logout"
            >
                <Text style={styles.logoutText}>LOGOUT</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000000',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    greeting: {
        color: '#FFFFFF',
        fontSize: 32,
        fontWeight: 'bold',
        position: 'absolute',
        top: 60,
    },
    infoText: {
        color: '#00FF00',
        fontSize: 20,
        marginTop: 30,
        fontWeight: 'bold',
    },
    sosButton: {
        backgroundColor: '#FF0000', // Red for SOS
        width: 300,
        height: 300,
        borderRadius: 150,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 10,
        shadowColor: '#fff',
        shadowOpacity: 0.3,
        shadowRadius: 20,
    },
    sosText: {
        color: '#FFFFFF',
        fontSize: 80,
        fontWeight: 'bold',
    },
    cancelButton: {
        backgroundColor: '#FFFF00', // Yellow to cancel
        width: 300,
        height: 300,
        borderRadius: 150,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cancelText: {
        color: '#000000',
        fontSize: 40,
        fontWeight: 'bold',
    },
    logoutButton: {
        position: 'absolute',
        bottom: 40,
        padding: 20,
        backgroundColor: '#333333',
        borderRadius: 10,
        width: '100%',
        alignItems: 'center',
    },
    logoutText: {
        color: '#FFFFFF',
        fontSize: 24,
        fontWeight: 'bold',
    }
});
