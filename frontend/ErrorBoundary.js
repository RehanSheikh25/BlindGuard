import React, { Component } from 'react';
import { View, Text, ScrollView } from 'react-native';

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({
            error: error,
            errorInfo: errorInfo
        });
        console.error("Uncaught error:", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <View style={{ flex: 1, padding: 50, backgroundColor: '#ffcccc' }}>
                    <Text style={{ fontSize: 24, fontWeight: 'bold', color: 'red', marginBottom: 20 }}>
                        Something went wrong.
                    </Text>
                    <ScrollView>
                        <Text style={{ fontFamily: 'monospace', color: '#333' }}>
                            {this.state.error && this.state.error.toString()}
                            {'\n\n'}
                            {this.state.errorInfo && this.state.errorInfo.componentStack}
                        </Text>
                    </ScrollView>
                </View>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
