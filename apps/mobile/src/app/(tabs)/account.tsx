import { ScrollView } from 'react-native';
import { AccountPanel, space } from '@be3li/mobile-kit';

export default function Account() {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg }}>
      <AccountPanel />
    </ScrollView>
  );
}
