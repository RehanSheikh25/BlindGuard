import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loginUser, getHealth } from '../services/api';

export default function LoginScreen({ navigation }) {
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [checkResult, setCheckResult] = useState(null); // 'ok' or 'fail'

    const [showPassword, setShowPassword] = useState(false);

    useEffect(() => {
        checkToken();
        handleCheckConnection(); // Auto-ping on mount
    }, []);

    const checkToken = async () => {
        try {
            const token = await AsyncStorage.getItem('userToken');
            const role = await AsyncStorage.getItem('userRole');
            if (token && role) {
                navigation.replace(role === 'BLIND_USER' ? 'BlindUserDashboard' : 'GuardianDashboard');
            }
        } catch (e) {
            // ignore
        }
    };

    const handleCheckConnection = async () => {
        setCheckResult(null);
        setLoading(true);
        try {
            const ok = await getHealth();
            setCheckResult(ok ? 'ok' : 'fail');
            if (!ok) {
                Alert.alert('Server Offline', 'Cannot reach the BlindGuard backend server. Please ensure the server is running on the same Wi-Fi network.');
            }
        } catch (error) {
            console.error('[UI] Connection Check Error:', error);
            setCheckResult('fail');
            Alert.alert('Connection Error', 'Failed to connect to the backend server. Please check your Wi-Fi connection.');
        } finally {
            setLoading(false);
        }
    };

    const handleLogin = async () => {
        const cleanPhone = phone.trim();
        const cleanPassword = password.trim();

        if (!cleanPhone || !cleanPassword) {
            return Alert.alert('Error', 'Please fill all fields');
        }

        console.log(`[UI] Login Attempt for: ${cleanPhone}`);
        setLoading(true);
        try {
            const data = await loginUser(cleanPhone, cleanPassword);
            console.log('[UI] Login Success:', data.user.id, data.user.role);

            // Fast consolidated storage
            await Promise.all([
                AsyncStorage.setItem('userToken', data.token),
                AsyncStorage.setItem('userRole', data.user.role),
                AsyncStorage.setItem('userData', JSON.stringify(data.user))
            ]);

            navigation.replace(data.user.role === 'BLIND_USER' ? 'BlindUserDashboard' : 'GuardianDashboard');
        } catch (error) {
            console.error('[UI] Login Catch Block:', error);
            Alert.alert('Login Error', error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <Text style={styles.title} accessibilityRole="header">BlindGuard Login</Text>

            <View style={styles.connectionBadge}>
                <TouchableOpacity
                    style={[styles.smallCheckBtn, checkResult === 'ok' && styles.btnSuccess, checkResult === 'fail' && styles.btnError]}
                    onPress={handleCheckConnection}
                    disabled={loading}
                >
                    <Text style={styles.smallCheckText}>
                        {loading ? 'Pinging Server...' : (checkResult === 'ok' ? 'Server: Online ✓' : (checkResult === 'fail' ? 'Server: Offline ✗' : 'Check Connection'))}
                    </Text>
                </TouchableOpacity>
            </View>

            <TextInput
                style={styles.input}
                placeholder="Phone Number"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                accessibilityLabel="Enter your phone number"
            />

            <View style={styles.passwordContainer}>
                <TextInput
                    style={styles.passwordInput}
                    placeholder="Password"
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
                    accessibilityLabel="Enter your password"
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.toggleButton}>
                    <Text style={styles.toggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity
                style={[styles.button, checkResult === 'fail' && styles.buttonDisabled]}
                onPress={handleLogin}
                disabled={loading || checkResult === 'fail'}
                accessibilityHint="Double tap to login"
            >
                <Text style={styles.buttonText}>{loading ? 'Loading...' : 'Login'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={styles.linkButton}
                onPress={() => navigation.navigate('Signup')}
            >
                <Text style={styles.linkText}>New user? Sign up here</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 20,
        justifyContent: 'center',
        backgroundColor: '#fff',
    },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        marginBottom: 40,
        textAlign: 'center',
        color: '#333'
    },
    input: {
        borderWidth: 2,
        borderColor: '#ddd',
        padding: 15,
        fontSize: 18,
        borderRadius: 10,
        marginBottom: 20,
    },
    passwordContainer: {
        flexDirection: 'row',
        borderWidth: 2,
        borderColor: '#ddd',
        borderRadius: 10,
        marginBottom: 20,
        alignItems: 'center',
    },
    passwordInput: {
        flex: 1,
        padding: 15,
        fontSize: 18,
    },
    toggleButton: {
        padding: 15,
    },
    toggleText: {
        color: '#007BFF',
        fontWeight: 'bold',
        fontSize: 16,
    },
    button: {
        backgroundColor: '#007BFF',
        padding: 20,
        borderRadius: 10,
        alignItems: 'center',
        marginBottom: 15,
    },
    buttonDisabled: {
        backgroundColor: '#aaa',
    },
    buttonText: {
        color: '#fff',
        fontSize: 20,
        fontWeight: 'bold',
    },
    linkButton: {
        padding: 10,
        alignItems: 'center',
    },
    linkText: {
        color: '#007BFF',
        fontSize: 18,
    },
    connectionBadge: {
        alignItems: 'center',
        marginBottom: 20,
    },
    smallCheckBtn: {
        backgroundColor: '#6c757d',
        paddingVertical: 8,
        paddingHorizontal: 20,
        borderRadius: 20,
    },
    btnSuccess: {
        backgroundColor: '#28a745',
    },
    btnError: {
        backgroundColor: '#dc3545',
    },
    smallCheckText: {
        color: '#fff',
        fontSize: 14,
        fontWeight: 'bold',
    }
});
