import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, Text as RNText, View } from "react-native";

/**
 * Root render-crash boundary. Sits above ThemeProvider, so it uses plain styles
 * (no theme hooks) and works even if providers failed. One calm screen, one button.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FROG_RENDER_CRASH", error.message, info.componentStack);
  }
  reset = () => this.setState({ error: null });
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View testID="screen-error" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12, backgroundColor: "#faf7f2" }}>
        <RNText accessibilityRole="header" style={{ fontSize: 22, fontWeight: "600", color: "#211816", textAlign: "center" }}>Something went sideways</RNText>
        <RNText style={{ fontSize: 17, color: "#6b625c", textAlign: "center" }}>Your workouts are safe. Try again, and if it keeps happening, restart Frog.</RNText>
        <Pressable testID="error-retry" accessibilityRole="button" onPress={this.reset} style={{ marginTop: 8, minHeight: 48, paddingHorizontal: 28, borderRadius: 24, backgroundColor: "#afcfab", alignItems: "center", justifyContent: "center" }}>
          <RNText style={{ fontSize: 17, fontWeight: "600", color: "#211816" }}>Try again</RNText>
        </Pressable>
        <RNText testID="error-detail" style={{ fontSize: 13, color: "#8a817a", textAlign: "center" }} numberOfLines={2}>{this.state.error.message}</RNText>
      </View>
    );
  }
}
