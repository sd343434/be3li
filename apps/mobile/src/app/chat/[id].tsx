import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, colors, Direction, fonts, Icon, Notice, radius, space, touch, useAuth, useI18n } from '@be3li/mobile-kit';
import { ApiClientError, errorKey, UPLOAD_MAX_BYTES, type ChatMessage, type ChatSummary, type MessageKey } from '@be3li/shared';
import { ReportButton } from '../../features/Report';
import { ScreenHeader } from '../../features/ScreenHeader';

/** A chat photo is private: it is fetched with the session and shown from memory. */
function ChatImage({ id }: { id: string }) {
  const { api } = useAuth();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    void api
      .downloadDocument(id)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setUri(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, id]);
  return uri ? (
    <Image testID="chat-image" source={{ uri }} style={{ width: 200, height: 200, borderRadius: radius.button, backgroundColor: colors.bg }} resizeMode="cover" />
  ) : (
    <View style={{ width: 200, height: 200, borderRadius: radius.button, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={colors.brand} />
    </View>
  );
}

/** محادثة واحدة: رسائل نصية وصور، وأرقام الهواتف مخفية. */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useI18n();
  const { api, status } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<ChatSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const count = useRef(0);

  const load = useCallback(async () => {
    try {
      const result = await api.chats.messages(id);
      setChat(result.chat);
      setMessages(result.messages);
    } catch {
      setMessages((current) => current ?? []);
    }
  }, [api, id]);

  useEffect(() => {
    if (status === 'signedOut') router.replace('/login');
    if (status !== 'signedIn') return;
    void load();
    // New messages arrive by asking again every few seconds.
    const timer = setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [status, load, router]);

  useEffect(() => {
    if (messages && messages.length !== count.current) {
      count.current = messages.length;
      setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
    }
  }, [messages]);

  const fail = (e: unknown) => setError(e instanceof ApiClientError ? errorKey(e.code) : 'error.internal_error');

  async function send(input: { body?: string; imageId?: string }) {
    setBusy(true);
    setError(null);
    try {
      const sent = await api.chats.send(id, input);
      setMessages((current) => [...(current ?? []), sent]);
      if (input.body) setText('');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function attach() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > UPLOAD_MAX_BYTES) return setError('error.upload_too_large');
    setBusy(true);
    try {
      const ref = await api.chats.uploadImage(asset.file ?? { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' });
      await send({ imageId: ref.id });
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }

  const time = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-nu-latn' : 'en', { hour: '2-digit', minute: '2-digit' });

  return (
    <Direction style={{ backgroundColor: colors.screen, paddingTop: insets.top }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader title={chat?.otherName || t('chat.title')} />
        {chat ? (
          <Pressable testID="chat-listing" accessibilityRole="link" onPress={() => router.push(`/listing/${chat.listing.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, padding: space.sm, borderRadius: radius.button, backgroundColor: colors.bg }}>
            <Image source={chat.listing.coverImageId ? { uri: api.mediaUrl(chat.listing.coverImageId) } : undefined} style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.surface }} />
            <AppText numberOfLines={1} style={{ flex: 1, fontFamily: fonts.button, fontSize: 14 }}>{chat.listing.title}</AppText>
            <AppText variant="muted" style={{ fontSize: 13, textDecorationLine: 'underline' }}>{t('chat.viewListing')}</AppText>
          </Pressable>
        ) : null}

        <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.sm }}>
          <AppText variant="muted" style={{ fontSize: 12, lineHeight: 18, textAlign: 'center' }}>{t('chat.safety')}</AppText>
          {messages === null ? (
            <ActivityIndicator color={colors.brand} />
          ) : messages.length === 0 ? (
            <AppText testID="chat-empty" variant="muted" style={{ textAlign: 'center', paddingTop: space.xl }}>{t('chat.start')}</AppText>
          ) : (
            messages.map((m) => (
              <View key={m.id} style={{ alignItems: m.mine ? 'flex-start' : 'flex-end', gap: 2 }}>
                <Pressable
                  testID={m.mine ? 'message-mine' : 'message-theirs'}
                  accessibilityRole={m.mine ? undefined : 'button'}
                  accessibilityHint={m.mine ? undefined : t('chat.reportMessage')}
                  onLongPress={m.mine ? undefined : () => setReporting(m.id)}
                  style={{ maxWidth: '82%', padding: m.imageId && !m.body ? 4 : space.md, borderRadius: radius.card, backgroundColor: m.mine ? colors.ink : colors.bg, gap: space.xs }}
                >
                  {m.imageId ? <ChatImage id={m.imageId} /> : null}
                  {m.body ? <AppText style={{ color: m.mine ? colors.white : colors.ink, fontSize: 15, lineHeight: 24 }}>{m.body}</AppText> : null}
                </Pressable>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <AppText variant="muted" style={{ fontSize: 11, lineHeight: 16 }}>{time.format(new Date(m.createdAt))}</AppText>
                  {!m.mine && reporting !== m.id ? (
                    <Pressable testID="message-report" accessibilityRole="button" accessibilityLabel={t('chat.reportMessage')} hitSlop={10} onPress={() => setReporting(m.id)}>
                      <Icon name="flag" size={14} color={colors.mutedSoft} />
                    </Pressable>
                  ) : null}
                </View>
                {reporting === m.id ? (
                  <View style={{ alignSelf: 'stretch' }}>
                    <ReportButton targetType="message" targetId={m.id} label="chat.reportMessage" />
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>

        {error ? <View style={{ paddingHorizontal: space.lg }}><Notice text={t(error)} /></View> : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.md, paddingBottom: Math.max(insets.bottom, space.md), borderTopWidth: 1, borderTopColor: colors.border }}>
          <Pressable testID="chat-attach" accessibilityRole="button" accessibilityLabel={t('chat.attach')} disabled={busy} onPress={attach} style={{ width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="image" color={colors.ink} />
          </Pressable>
          <TextInput
            testID="chat-input"
            accessibilityLabel={t('chat.placeholder')}
            placeholder={t('chat.placeholder')}
            placeholderTextColor={colors.mutedSoft}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
            style={{ flex: 1, minHeight: touch.min, maxHeight: 120, borderWidth: 1, borderColor: colors.border, borderRadius: 22, paddingHorizontal: space.lg, paddingVertical: 10, fontFamily: fonts.text, fontSize: 15, color: colors.ink, textAlign: locale === 'ar' ? 'right' : 'left' }}
          />
          <Pressable testID="chat-send" accessibilityRole="button" accessibilityLabel={t('chat.send')} disabled={busy || !text.trim()} onPress={() => send({ body: text.trim() })} style={{ width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', opacity: busy || !text.trim() ? 0.5 : 1 }}>
            <Icon name="send" size={20} color={colors.ink} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Direction>
  );
}
