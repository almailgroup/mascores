/** Cross-platform haptics: native Capacitor Haptics on iOS/Android, Web Vibration fallback. */
export async function triggerBackHomeHaptic() {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      const { Haptics, NotificationType, ImpactStyle } = await import("@capacitor/haptics");
      try {
        await Haptics.notification({ type: NotificationType.Success });
        return;
      } catch {
        await Haptics.impact({ style: ImpactStyle.Heavy });
        return;
      }
    }
  } catch {
    // Web fallback below.
  }
  try {
    navigator.vibrate?.([22, 36, 30]);
  } catch {
    // Unsupported browser.
  }
}

export async function triggerSelectionHaptic() {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.isNativePlatform()) {
      const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
      await Haptics.impact({ style: ImpactStyle.Light });
      return;
    }
  } catch {
    // Web fallback below.
  }
  try {
    navigator.vibrate?.(10);
  } catch {
    // Unsupported browser.
  }
}