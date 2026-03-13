import React, { useEffect } from 'react';
import AppNavigator from './src/navigation/AppNavigator';
import { registerBackgroundFetchAsync } from './src/services/esp32';

export default function App() {
  useEffect(() => {
    // Attempt to register the background task when the app starts
    registerBackgroundFetchAsync().catch((err) => console.log('Background task init error:', err));
  }, []);

  return <AppNavigator />;
}
