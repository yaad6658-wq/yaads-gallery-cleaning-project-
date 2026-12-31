import * as Haptics from 'expo-haptics';

export function buzz(kind: 'tick' | 'keep' | 'toss' | 'party') {
  const run =
    kind === 'tick' ? Haptics.selectionAsync()
    : kind === 'keep' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    : kind === 'toss' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  run.catch(() => {}); // Vibration is a bonus; phones without it should not notice.
}
