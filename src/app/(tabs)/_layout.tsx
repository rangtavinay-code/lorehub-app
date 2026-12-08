import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { Tabs } from "expo-router";
import { useState } from "react";
import { useSession } from "../../lib/session";
import { colors, fonts } from "../../lib/theme";

// The student's photo when they have one; the plain icon if not, or if it won't load.
function AccountIcon({ color, size }: { color: string; size: number }) {
  const avatar = useSession().user?.avatar;
  const [failed, setFailed] = useState<string | null>(null);
  if (!avatar || avatar === failed) return <Ionicons name="person-circle" color={color} size={size} />;
  return (
    <Image
      source={avatar}
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: color }}
      contentFit="cover"
      onError={() => setFailed(avatar)}
    />
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkSoft,
        tabBarStyle: { borderTopColor: colors.line, backgroundColor: colors.white },
        tabBarLabelStyle: { fontFamily: fonts.body, fontSize: 12 },
        sceneStyle: { backgroundColor: colors.primarySofter },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Library", tabBarIcon: ({ color, size }) => <Ionicons name="library" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: "Account", tabBarIcon: ({ color, size }) => <AccountIcon color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
