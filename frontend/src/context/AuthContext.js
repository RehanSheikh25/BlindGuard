import React, { createContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../config';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadUser();
    }, []);

    const loadUser = async () => {
        try {
            const token = await AsyncStorage.getItem('userToken');
            const userData = await AsyncStorage.getItem('userData');
            if (token && userData) {
                setUser(JSON.parse(userData));
            }
        } catch (e) {
            console.log('Failed to load user', e);
        }
        setLoading(false);
    };

    const login = async (phone, password) => {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Bypass-Tunnel-Reminder': 'true',
                    'bypass-tunnel-reminder': 'true',
                    'User-Agent': 'Mozilla/5.0'
                },
                body: JSON.stringify({ phone, password }),
            });

            const contentType = response.headers.get("content-type");
            if (contentType && contentType.indexOf("application/json") !== -1) {
                const data = await response.json();
                if (response.ok) {
                    await AsyncStorage.setItem('userToken', data.token);
                    await AsyncStorage.setItem('userData', JSON.stringify(data.user));
                    setUser(data.user);
                } else {
                    throw new Error(data.message || 'Login failed');
                }
            } else {
                const text = await response.text();
                console.log('Non-JSON response received:', text.substring(0, 100));
                throw new Error('Server returned an invalid response. Please check your tunnel.');
            }
        } catch (error) {
            console.error('Login Error:', error);
            throw error;
        }
    };

    const register = async (name, phone, password, role) => {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Bypass-Tunnel-Reminder': 'true'
                },
                body: JSON.stringify({ name, phone, password, role }),
            });

            const contentType = response.headers.get("content-type");
            if (contentType && contentType.indexOf("application/json") !== -1) {
                const data = await response.json();
                if (response.ok) {
                    await AsyncStorage.setItem('userToken', data.token);
                    await AsyncStorage.setItem('userData', JSON.stringify(data.user));
                    setUser(data.user);
                } else {
                    throw new Error(data.message || 'Registration failed');
                }
            } else {
                throw new Error('Server returned an invalid response.');
            }
        } catch (error) {
            throw error;
        }
    };

    const logout = async () => {
        await AsyncStorage.removeItem('userToken');
        await AsyncStorage.removeItem('userData');
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, loading, login, register, logout, API_BASE_URL }}>
            {children}
        </AuthContext.Provider>
    );
};
