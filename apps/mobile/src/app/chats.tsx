import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { AppText, colors, fonts, radius, space, useAuth, useI18n } from '@be3li/mobile-kit';
import type { ChatSummary } from '@be3li/shared';
import { ListScreen } from '../features/ListScreen';

/** المحادثات: كل محادثة على إعلان، الأحدث أولاً. */
export default function ChatsScreen() {
  const { t, locale } = useI18n();
  const { api, status } = useAuth();
  const router = useRouter();
  const [chats, setChats] = useState<ChatSummary[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (status === 'signedIn') void api.chats.list().then(setChats).catch(() => setChats([]));
    }, [api, status]),
  );

  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <ListScreen title={t('chat.title')} loading={chats === null} empty={chats?.length === 0 ? t('chat.empty') : null}>
      {chats?.map((c) => (
        <Pressable key={c.id} testID="chat-row" accessibilityRole="link" onPress={() => router.push(`/chat/${c.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: c.unread ? colors.bg : colors.surface }}>
          <Image source={c.listing.coverImageId ? { uri: api.mediaUrl(c.listing.coverImageId) } : undefined} style={{ width: 52, height: 52, borderRadius: radius.button, backgroundColor: colors.bg }} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText numberOfLines={1} style={{ fontFamily: fonts.button, fontSize: 15 }}>{c.otherName || t('orders.buyer')}</AppText>
            <AppText numberOfLines={1} variant="muted" style={{ fontSize: 12, lineHeight: 18 }}>{c.listing.title}</AppText>
            <AppText numberOfLines={1} style={{ fontSize: 14, fontFamily: c.unread ? fonts.button : fonts.text }}>
              {c.lastMessage ? `${c.lastMessage.mine ? t('chat.you') : ''}${c.lastMessage.body || `📷 ${t('chat.photo')}`}` : t('chat.start')}
            </AppText>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            {c.lastMessage ? <AppText variant="muted" style={{ fontSize: 11, lineHeight: 16 }}>{time.format(new Date(c.lastMessage.createdAt))}</AppText> : null}
            {c.unread ? <View testID="chat-unread" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand }} /> : null}
          </View>
        </Pressable>
      ))}
    </ListScreen>
  );
}
