import { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { fonts, useI18n } from '@be3li/mobile-kit';

/** The current time, refreshed every second while the screen is shown. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const two = (n: number) => String(n).padStart(2, '0');

/** «2 يوم 05:14:09» above a day, «05:14:09» below it. Never negative. */
export function formatRemaining(ms: number, days: (count: number) => string): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const clock = `${two(Math.floor((total % 86400) / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  // The clock is isolated so its digits keep their order inside Arabic text.
  const isolated = `\u2066${clock}\u2069`;
  return d > 0 ? `${days(d)} ${isolated}` : isolated;
}

/** Time left until `until`, ticking. */
export function Countdown({ until, style, testID }: { until: string; style?: StyleProp<TextStyle>; testID?: string }) {
  const { t } = useI18n();
  const now = useNow();
  return (
    <Text testID={testID} style={[{ fontFamily: fonts.heading }, style]}>
      {formatRemaining(new Date(until).getTime() - now, (count) => t('auction.days', { count }))}
    </Text>
  );
}
