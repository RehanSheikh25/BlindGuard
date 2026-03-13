import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LoginScreen from '../screens/LoginScreen';
import SignupScreen from '../screens/SignupScreen';
import BlindUserDashboard from '../screens/BlindUserDashboard';
import GuardianDashboard from '../screens/GuardianDashboard';
import NavigationScreen from '../screens/NavigationScreen';

const Stack = createNativeStackNavigator();

export default function AppNavigator({ initialRouteName = "Login" }) {
    return (
        <NavigationContainer>
            <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false }}>
                <Stack.Screen name="Login" component={LoginScreen} />
                <Stack.Screen name="Signup" component={SignupScreen} />
                <Stack.Screen name="BlindUserDashboard" component={BlindUserDashboard} />
                <Stack.Screen name="GuardianDashboard" component={GuardianDashboard} />
                <Stack.Screen name="NavigationScreen" component={NavigationScreen} />
            </Stack.Navigator>
        </NavigationContainer>
    );
}
