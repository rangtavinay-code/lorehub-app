import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Opening } from "../components/Opening";
import { SessionProvider, missingSteps, useSession } from "../lib/session";
import { colors } from "../lib/theme";

export default function RootLayout() {
  const [loaded] = useFonts({
    OpenSauce: require("../../assets/fonts/OpenSauce-Regular.ttf"),
    OpenSauceBlack: require("../../assets/fonts/OpenSauce-Black.ttf"),
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <StatusBar style="dark" />
        {loaded && <Routes />}
        <Opening loaded={loaded} />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

// Three gates: signed out -> login; signed in but missing details -> onboarding (cannot skip); else the app.
function Routes() {
  const { ready, user } = useSession();
  const needsOnboarding = !!user && missingSteps(user).length > 0;

  if (!ready) return null; // restoring a saved login

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.primarySofter } }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={needsOnboarding}>
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user && !needsOnboarding}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="book/[id]" />
        <Stack.Screen name="reader/[chapterId]" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Screen name="auth-callback" />
    </Stack>
  );
}
