import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerUser } from '../services/api';

export default function SignupScreen({ navigation }) {
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [isGuardian, setIsGuardian] = useState(false);
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const handleSignup = async () => {
        if (!name || !phone || !password) {
            return Alert.alert('Error', 'Please fill all fields');
        }
        setLoading(true);
        const role = isGuardian ? 'GUARDIAN' : 'BLIND_USER';
        try {
            const data = await registerUser(name, phone, password, role);
            await AsyncStorage.setItem('userToken', data.token);
            await AsyncStorage.setItem('userRole', data.user.role);
            await AsyncStorage.setItem('userData', JSON.stringify(data.user));

            navigation.replace(data.user.role === 'BLIND_USER' ? 'BlindUserDashboard' : 'GuardianDashboard');
        } catch (error) {
            Alert.alert('Signup Error', error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <View style={styles.container}>
            <Text style={styles.title} accessibilityRole="header">Sign Up</Text>

            <TextInput
                style={styles.input}
                placeholder="Full Name"
                value={name}
                onChangeText={setName}
            />

            <TextInput
                style={styles.input}
                placeholder="Phone Number"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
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

            <View style={styles.switchContainer}>
                <Text style={styles.switchLabel} accessibilityLabel={isGuardian ? "Role selected: Guardian" : "Role selected: Blind User"}>
                    {isGuardian ? 'Role: Guardian' : 'Role: Blind User'}
                </Text>
                <Switch
                    trackColor={{ false: "#767577", true: "#81b0ff" }}
                    thumbColor={isGuardian ? "#007BFF" : "#f4f3f4"}
                    onValueChange={setIsGuardian}
                    value={isGuardian}
                />
            </View>

            <TouchableOpacity
                style={styles.button}
                onPress={handleSignup}
                disabled={loading}
            >
                <Text style={styles.buttonText}>{loading ? 'Loading...' : 'Register'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={styles.linkButton}
                onPress={() => navigation.navigate('Login')}
            >
                <Text style={styles.linkText}>Already have an account? Login</Text>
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
    switchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 20,
        paddingHorizontal: 10,
    },
    switchLabel: {
        fontSize: 20,
        fontWeight: 'bold',
    },
    button: {
        backgroundColor: '#007BFF',
        padding: 20,
        borderRadius: 10,
        alignItems: 'center',
        marginBottom: 15,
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
    }
});
