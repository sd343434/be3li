import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Switch, View } from 'react-native';
import { AppText, Button, colors, Field, fonts, Icon, Notice, radius, space, useAuth, useI18n, type IconName } from '@be3li/mobile-kit';
import {
  ApiClientError,
  AUCTION_DURATION_DAYS,
  canPublish,
  conditionKey,
  errorKey,
  ITEM_CONDITIONS,
  LISTING_MAX_IMAGES,
  UPLOAD_MAX_BYTES,
  VIDEO_MAX_BYTES,
  VIDEO_MAX_SECONDS,
  type AttributeField,
  type CategoryNode,
  type ItemCondition,
  type Market,
  type MessageKey,
  type SubscriptionInfo,
} from '@be3li/shared';
import { Chips } from '../../features/Chips';
import { Badge } from '../../features/ListingCard';
import { usePlatform } from '../../features/platform';
import { SellerStatusCard } from '../../features/SellerStatusCard';

type Step = 'type' | 'category' | 'content' | 'preview' | 'done';
interface Photo {
  id: string;
  uri: string;
}

const TYPES: { id: 'photo' | 'reel' | 'auction'; title: MessageKey; hint: MessageKey; icon: IconName; bg: string; fg: string }[] = [
  { id: 'photo', title: 'publish.typePhoto', hint: 'publish.typePhotoHint', icon: 'image', bg: colors.brand, fg: colors.ink },
  { id: 'reel', title: 'publish.typeReel', hint: 'publish.typeReelHint', icon: 'reels', bg: colors.ink, fg: colors.white },
  { id: 'auction', title: 'publish.typeAuction', hint: 'publish.typeAuctionHint', icon: 'auction', bg: colors.auction, fg: colors.white },
];

/** «أضف إعلان»: النوع ← السوق ← التصنيف ← المحتوى والسعر ← معاينة ← نشر. */
export default function Add() {
  const { t, locale } = useI18n();
  const { user, api, refreshUser } = useAuth();
  const { categories, price: formatPrice } = usePlatform();
  const router = useRouter();

  const [step, setStep] = useState<Step>('type');
  const [kind, setKind] = useState<'photo' | 'reel' | 'auction'>('photo');
  const [increment, setIncrement] = useState('1');
  const [buyNowPrice, setBuyNowPrice] = useState('');
  const [durationDays, setDurationDays] = useState<(typeof AUCTION_DURATION_DAYS)[number]>(3);
  const [video, setVideo] = useState<{ id: string } | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [market, setMarket] = useState<Market>('new');
  const [main, setMain] = useState<CategoryNode | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState<ItemCondition | null>(null);
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [city, setCity] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [delivery, setDelivery] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ key: MessageKey; detail?: string } | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(null);

  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refreshUser();
      // Real estate opens only with a paid subscription.
      void api.subscription.get().then(setSubscription).catch(() => undefined);
    }, [refreshUser, api]),
  );

  if (!user || !canPublish(user)) {
    return (
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
        <AppText variant="heading" accessibilityRole="header">{t('nav.add')}</AppText>
        <AppText variant="muted">{t('seller.addNeedsApproval')}</AppText>
        <SellerStatusCard />
      </ScrollView>
    );
  }

  const name = (c: { nameAr: string; nameEn: string }) => (locale === 'ar' ? c.nameAr : c.nameEn);
  const sub = main?.children.find((c) => c.id === categoryId) ?? null;
  // A sub-category's fields are its main category's plus its own.
  const fields: AttributeField[] = [...(main?.attributesSchema ?? []), ...(sub?.attributesSchema ?? [])];
  // Real estate is never auctioned, and needs an active subscription.
  const publishable = categories.filter((c) => !c.isRealEstate || kind !== 'auction');
  const estate = main?.isRealEstate ?? false;
  const estateLocked = estate && subscription?.status !== 'active';

  function fail(e: unknown) {
    setError(
      e instanceof ApiClientError
        ? { key: errorKey(e.code), detail: e.code === 'listing_invalid' || e.code === 'auction_invalid' ? e.message : undefined }
        : { key: 'error.internal_error' },
    );
  }

  async function addPhotos() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: !reel,
      selectionLimit: maxPhotos - photos.length,
      quality: 0.8,
    });
    if (result.canceled) return;
    setUploading(true);
    try {
      for (const asset of result.assets.slice(0, maxPhotos - photos.length)) {
        if (asset.fileSize && asset.fileSize > UPLOAD_MAX_BYTES) {
          setError({ key: 'error.upload_too_large' });
          continue;
        }
        // In a browser the picker hands over a File; on a phone, a local file URI.
        const ref = await api.uploadListingImage(
          asset.file ?? { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' },
        );
        setPhotos((current) => [...current, { id: ref.id, uri: asset.uri }]);
      }
    } catch (e) {
      fail(e);
    } finally {
      setUploading(false);
    }
  }

  async function addVideo() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], videoMaxDuration: VIDEO_MAX_SECONDS, quality: 1 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > VIDEO_MAX_BYTES) return setError({ key: 'error.upload_too_large' });
    // The phone already knows the length: refuse a long video before uploading it.
    if (asset.duration && asset.duration / 1000 > VIDEO_MAX_SECONDS + 0.5) return setError({ key: 'error.video_too_long' });
    setUploadingVideo(true);
    try {
      const ref = await api.uploadListingVideo(asset.file ?? { uri: asset.uri, name: asset.fileName ?? 'reel.mp4', type: asset.mimeType ?? 'video/mp4' });
      setVideo({ id: ref.id });
    } catch (e) {
      fail(e);
    } finally {
      setUploadingVideo(false);
    }
  }

  const reel = kind === 'reel';
  const auction = kind === 'auction';
  // A buy-now price is optional, but when given it must be above the start price.
  const auctionReady = !auction || (Number(increment) > 0 && (buyNowPrice === '' || Number(buyNowPrice) > Number(price)));
  const maxPhotos = reel ? 1 : LISTING_MAX_IMAGES;
  const missingField = fields.some((f) => f.required && !attributes[f.key]?.trim());
  const contentReady =
    photos.length >= 1 &&
    !uploading &&
    (!reel || (video !== null && !uploadingVideo)) &&
    title.trim().length >= 3 &&
    description.trim().length >= 10 &&
    Number(price) > 0 &&
    city.trim().length >= 2 &&
    Number(quantity) >= 1 &&
    auctionReady &&
    (market === 'new' || condition !== null) &&
    !missingField;

  async function publish() {
    if (!categoryId) return;
    setBusy(true);
    setError(null);
    try {
      const listing = await api.listings.create({
        categoryId,
        market,
        title,
        description,
        price,
        condition: market === 'used' ? (condition ?? undefined) : undefined,
        attributes,
        city,
        quantity: Number(quantity),
        deliveryEnabled: delivery,
        imageIds: photos.map((p) => p.id),
        ...(reel ? { listingType: 'reel' as const, videoId: video?.id } : {}),
        ...(auction
          ? { listingType: 'auction' as const, quantity: 1, deliveryEnabled: true, auction: { startPrice: price, minIncrement: increment, buyNowPrice: buyNowPrice || undefined, durationDays } }
          : {}),
      });
      setPublishedId(listing.id);
      setStep('done');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setStep('type');
    setMain(null);
    setCategoryId(null);
    setPhotos([]);
    setVideo(null);
    setTitle('');
    setDescription('');
    setPrice('');
    setCondition(null);
    setAttributes({});
    setQuantity('1');
    setPublishedId(null);
    setError(null);
    setIncrement('1');
    setBuyNowPrice('');
    setDurationDays(3);
  }

  const errorNotice = error ? <Notice text={`${t(error.key)}${error.detail ? `\n${error.detail}` : ''}`} /> : null;
  const sectionTitle = (key: MessageKey) => <AppText variant="label" style={{ fontSize: 15 }}>{t(key)}</AppText>;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}>
      <AppText variant="heading" accessibilityRole="header">{t('publish.title')}</AppText>

      {step === 'type' ? (
        <>
          {sectionTitle('publish.type')}
          {TYPES.map((type) => {
            const available = true;
            const chosen = type.id === kind;
            return (
              <Pressable
                key={type.id}
                testID={`type-${type.id}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: chosen, disabled: !available }}
                disabled={!available}
                onPress={() => {
                  setKind(type.id);
                  // A reel has one cover; photos chosen for a photo listing do not carry over.
                  setPhotos([]);
                  setVideo(null);
                }}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.card,
                  borderWidth: 1.5, borderColor: chosen ? colors.ink : colors.border, opacity: available ? 1 : 0.55,
                }}
              >
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: type.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={type.icon} color={type.fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontFamily: fonts.heading, fontSize: 16 }}>{t(type.title)}</AppText>
                  <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t(type.hint)}</AppText>
                </View>
                {available ? null : <Badge label={t('common.soon')} tone="muted" />}
              </Pressable>
            );
          })}
          {sectionTitle('publish.market')}
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {(['new', 'used'] as Market[]).map((m) => {
              const active = market === m;
              const tint = m === 'new' ? colors.brand : colors.used;
              return (
                <Pressable
                  key={m}
                  testID={`pick-market-${m}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setMarket(m)}
                  style={{ flex: 1, minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? tint : colors.surface, borderWidth: 1.5, borderColor: active ? tint : colors.border }}
                >
                  <AppText style={{ fontFamily: fonts.button, fontSize: 16, color: active ? (m === 'new' ? colors.ink : colors.white) : m === 'new' ? colors.ink : colors.usedText }}>
                    {t(`market.${m}`)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <Button testID="next" variant="ink" label={t('publish.next')} onPress={() => setStep('category')} />
        </>
      ) : null}

      {step === 'category' ? (
        <>
          {sectionTitle('publish.category')}
          <Chips
            wrap
            testID="pick-category"
            value={main?.id ?? null}
            onChange={(id) => {
              const next = publishable.find((c) => c.id === id) ?? null;
              setMain(next);
              // A category without sub-categories is itself the choice.
              setCategoryId(next && next.children.length === 0 ? next.id : null);
              setAttributes({});
            }}
            options={publishable.map((c) => ({ value: c.id as string | null, label: name(c) }))}
          />
          {main && main.children.length > 0 ? (
            <>
              {sectionTitle('publish.subcategory')}
              <Chips
                wrap
                testID="pick-subcategory"
                value={categoryId}
                onChange={setCategoryId}
                options={main.children.map((c) => ({ value: c.id as string | null, label: name(c) }))}
              />
            </>
          ) : null}
          {estateLocked ? (
            <>
              <Notice tone="info" text={t('sub.needed')} />
              <Button testID="go-subscribe" label={t('sub.open')} onPress={() => router.push('/subscription')} />
            </>
          ) : null}
          <Button testID="next" variant="ink" label={t('publish.next')} onPress={() => setStep('content')} disabled={!categoryId || estateLocked} />
          <Button variant="text" label={t('publish.back')} onPress={() => setStep('type')} />
        </>
      ) : null}

      {step === 'content' ? (
        <>
          {reel ? (
            <View style={{ gap: space.sm }}>
              {sectionTitle('publish.video')}
              <Pressable
                testID="add-video"
                accessibilityRole="button"
                disabled={uploadingVideo}
                onPress={addVideo}
                style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, borderRadius: radius.button, borderWidth: 1.5, borderStyle: video ? 'solid' : 'dashed', borderColor: video ? colors.used : colors.mutedSoft }}
              >
                {uploadingVideo ? <ActivityIndicator color={colors.brand} /> : <Icon name={video ? 'check' : 'reels'} color={video ? colors.usedText : colors.muted} />}
                <AppText style={{ fontFamily: fonts.button, fontSize: 15, color: video ? colors.usedText : colors.ink }}>
                  {t(uploadingVideo ? 'publish.uploadingVideo' : video ? 'publish.videoReady' : 'publish.addVideo')}
                </AppText>
              </Pressable>
              <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t('publish.videoHint')}</AppText>
            </View>
          ) : null}

          <View style={{ gap: space.sm }}>
            {sectionTitle(reel ? 'publish.cover' : 'publish.photos')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {photos.map((photo, index) => (
                <View key={photo.id} testID="photo-thumb" style={{ width: 92, height: 92 }}>
                  <Image source={{ uri: photo.uri }} style={{ width: 92, height: 92, borderRadius: radius.button, backgroundColor: colors.bg }} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t('publish.removePhoto')} ${index + 1}`}
                    hitSlop={10}
                    onPress={() => setPhotos((current) => current.filter((p) => p.id !== photo.id))}
                    style={{ position: 'absolute', top: 4, end: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="close" size={14} color={colors.white} />
                  </Pressable>
                </View>
              ))}
              {photos.length < maxPhotos ? (
                <Pressable
                  testID="add-photos"
                  accessibilityRole="button"
                  accessibilityLabel={t('publish.addPhoto')}
                  disabled={uploading}
                  onPress={addPhotos}
                  style={{ width: 92, height: 92, borderRadius: radius.button, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.mutedSoft, alignItems: 'center', justifyContent: 'center', gap: 4 }}
                >
                  {uploading ? <ActivityIndicator color={colors.brand} /> : <Icon name="plus" color={colors.muted} />}
                  <AppText variant="muted" style={{ fontSize: 12, lineHeight: 16 }}>{t('publish.addPhoto')}</AppText>
                </Pressable>
              ) : null}
            </View>
            <AppText variant="muted" style={{ fontSize: 13, lineHeight: 20 }}>{t(reel ? 'publish.coverHint' : 'publish.photosHint')}</AppText>
          </View>

          <Field testID="title" label={t('publish.listingTitle')} value={title} onChangeText={setTitle} maxLength={100} />
          <Field
            testID="description"
            label={t('publish.description')}
            hint={t('publish.descriptionHint')}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={4000}
            style={{ minHeight: 110, paddingVertical: space.md, textAlignVertical: 'top' }}
          />
          <Field testID="price" label={t(auction ? 'publish.startPrice' : 'publish.price')} value={price} onChangeText={(v) => setPrice(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />

          {auction ? (
            <>
              <Field testID="increment" label={t('publish.minIncrement')} value={increment} onChangeText={(v) => setIncrement(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />
              <Field testID="buy-now-price" label={t('publish.buyNowPrice')} value={buyNowPrice} onChangeText={(v) => setBuyNowPrice(v.replace(/[^0-9.]/g, ''))} keyboardType="decimal-pad" ltr />
              <View style={{ gap: space.sm }}>
                {sectionTitle('publish.duration')}
                <Chips
                  wrap
                  testID="pick-duration"
                  value={String(durationDays)}
                  onChange={(d) => d && setDurationDays(Number(d) as (typeof AUCTION_DURATION_DAYS)[number])}
                  options={AUCTION_DURATION_DAYS.map((d) => ({ value: String(d) as string | null, label: d === 1 ? t('publish.durationDay') : t('publish.durationDays', { count: d }) }))}
                />
              </View>
              <Notice tone="info" text={`${t('publish.auctionRules')} ${t('auction.depositNote')}`} />
            </>
          ) : null}

          {market === 'used' ? (
            <View style={{ gap: space.sm }}>
              {sectionTitle('listing.condition')}
              <Chips<ItemCondition | null> wrap testID="pick-condition" value={condition} onChange={setCondition} options={ITEM_CONDITIONS.map((c) => ({ value: c as ItemCondition | null, label: t(conditionKey(c)) }))} />
            </View>
          ) : null}

          {fields.map((field) => {
            const label = `${name({ nameAr: field.labelAr, nameEn: field.labelEn })}${field.unit ? ` (${field.unit})` : ''}${field.required ? ' *' : ''}`;
            if (field.type === 'select') {
              return (
                <View key={field.key} style={{ gap: space.sm }}>
                  <AppText variant="label">{label}</AppText>
                  <Chips
                    wrap
                    testID={`attr-${field.key}`}
                    value={attributes[field.key] ?? null}
                    onChange={(value) => setAttributes((a) => ({ ...a, [field.key]: value ?? '' }))}
                    options={(field.options ?? []).map((o) => ({ value: o.value as string | null, label: name({ nameAr: o.labelAr, nameEn: o.labelEn }) }))}
                  />
                </View>
              );
            }
            return (
              <Field
                key={field.key}
                testID={`attr-${field.key}`}
                label={label}
                value={attributes[field.key] ?? ''}
                onChangeText={(v) => setAttributes((a) => ({ ...a, [field.key]: field.type === 'number' ? v.replace(/[^0-9.]/g, '') : v }))}
                keyboardType={field.type === 'number' ? 'decimal-pad' : 'default'}
                ltr={field.type === 'number'}
              />
            );
          })}

          <Field testID="city" label={t('listing.city')} value={city} onChangeText={setCity} maxLength={60} />
          {auction || estate ? null : (
            <>
          <Field testID="quantity" label={t('publish.quantity')} value={quantity} onChangeText={(v) => setQuantity(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" ltr />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
            <AppText variant="label" style={{ fontSize: 15 }}>{t('publish.delivery')}</AppText>
            <View style={{ width: 56, alignItems: 'center', direction: 'ltr' }}>
              <Switch testID="delivery" accessibilityLabel={t('publish.delivery')} value={delivery} onValueChange={setDelivery} trackColor={{ true: colors.brand, false: colors.border }} />
            </View>
          </View>

            </>
          )}

          {errorNotice}
          <Button testID="next" variant="ink" label={t('publish.preview')} onPress={() => setStep('preview')} disabled={!contentReady} />
          <Button variant="text" label={t('publish.back')} onPress={() => setStep('category')} />
        </>
      ) : null}

      {step === 'preview' ? (
        <>
          <View testID="preview" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, overflow: 'hidden' }}>
            <Image source={{ uri: photos[0]?.uri }} style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: colors.bg }} resizeMode="cover" />
            <View style={{ padding: space.lg, gap: space.sm }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Badge label={t(`market.${market}`)} tone={market} />
                {reel ? <Badge label={t('reels.badge')} tone="muted" /> : null}
                {auction ? <Badge label={`${t('auction.badge')} · ${durationDays === 1 ? t('publish.durationDay') : t('publish.durationDays', { count: durationDays })}`} tone="muted" /> : null}
                {(delivery && !estate) || auction ? <Badge label={t('listing.badgeDelivery')} tone="delivery" /> : null}
                {market === 'used' && condition ? <Badge label={t(conditionKey(condition))} tone="muted" /> : null}
              </View>
              <AppText variant="title">{title}</AppText>
              <AppText style={{ fontFamily: fonts.heading, fontSize: 20, color: colors.brandText }}>{formatPrice(price)}</AppText>
              <AppText variant="muted">{[main && name(main), sub && name(sub), city].filter(Boolean).join(' · ')}</AppText>
              <AppText>{description}</AppText>
            </View>
          </View>
          {errorNotice}
          <Button testID="publish" label={t('publish.publish')} onPress={publish} loading={busy} />
          <Button variant="text" label={t('publish.back')} onPress={() => setStep('content')} />
        </>
      ) : null}

      {step === 'done' ? (
        <>
          <Notice tone="success" text={t('publish.done')} />
          <Button testID="view-listing" label={t('publish.view')} onPress={() => publishedId && router.push(`/listing/${publishedId}`)} />
          <Button testID="add-another" variant="outline" label={t('publish.another')} onPress={reset} />
        </>
      ) : null}
    </ScrollView>
  );
}
