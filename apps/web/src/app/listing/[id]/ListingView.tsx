'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { conditionKey, marketKey, type Listing, type MessageKey } from '@be3li/shared';
import { useAuth, useI18n } from '@be3li/web-kit';
import { toError, useShop } from '../../shop';

/** صفحة المنتج: الصور، السعر، التفاصيل، البائع، والشراء (أو التواصل للعقار). */
export function ListingView({ id, initial }: { id: string; initial: Listing | null }) {
  const { t, locale } = useI18n();
  const { api, status, user } = useAuth();
  const { price, refreshCart } = useShop();
  const router = useRouter();
  const [listing, setListing] = useState<Listing | null | undefined>(initial ?? undefined);
  const [photo, setPhoto] = useState(0);
  const [inCart, setInCart] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  // Not public: maybe the signed-in owner's own hidden listing.
  useEffect(() => {
    if (initial || status === 'loading') return;
    void api.listings.get(id).then(setListing).catch(() => setListing(null));
  }, [api, id, initial, status]);

  if (listing === undefined) return <p className="muted center">{t('common.loading')}</p>;
  if (listing === null) {
    return (
      <div className="empty">
        <strong>{t('listing.notFound')}</strong>
        <Link className="btn btn-outline" href="/">{t('nav.home')}</Link>
      </div>
    );
  }

  const mine = user?.id === listing.seller.id;
  const name = (c: { nameAr: string; nameEn: string }) => (locale === 'ar' ? c.nameAr : c.nameEn);
  const login = () => router.push(`/login?next=${encodeURIComponent(`/listing/${listing.id}`)}`);

  async function addToCart() {
    if (status !== 'signedIn') return login();
    setError(null);
    try {
      await api.cart.set(listing!.id, 1);
      setInCart(true);
      await refreshCart();
    } catch (e) {
      setError(toError(e));
    }
  }

  function buyNow() {
    if (status !== 'signedIn') return login();
    router.push(`/checkout?listing=${listing!.id}`);
  }

  return (
    <article className="product">
      <div className="gallery">
        {listing.videoId ? (
          <video data-testid="listing-video" src={api.mediaUrl(listing.videoId)} poster={listing.coverImageId ? api.mediaUrl(listing.coverImageId) : undefined} controls playsInline muted />
        ) : (
          <img data-testid="main-photo" src={api.mediaUrl(listing.imageIds[photo] ?? listing.imageIds[0])} alt={listing.title} />
        )}
        {!listing.videoId && listing.imageIds.length > 1 ? (
          <div className="thumbs">
            {listing.imageIds.map((imageId, index) => (
              <button key={imageId} type="button" className={index === photo ? 'is-on' : ''} aria-label={t('listing.photoOf', { n: index + 1, total: listing.imageIds.length })} onClick={() => setPhoto(index)}>
                <img src={api.mediaUrl(imageId)} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="stack product-info">
        {listing.status === 'hidden' ? <p className="notice notice-error">{t('listing.hiddenByAdmin', { reason: listing.hiddenReason ?? '' })}</p> : null}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <span className={`badge ${listing.market === 'new' ? 'badge-brand' : 'badge-used'}`}>{t(marketKey(listing.market))}</span>
          {listing.deliveryEnabled ? <span className="badge badge-delivery">{t('listing.badgeDelivery')}</span> : null}
          {listing.isRealEstate ? <span className="badge badge-muted">{t('listing.badgeRealEstate')}</span> : null}
          {listing.condition ? <span className="badge badge-muted">{t(conditionKey(listing.condition))}</span> : null}
        </div>
        <h1>{listing.title}</h1>
        <p className="product-price" data-testid="listing-price">{price(listing.price)}</p>

        <div className="seller-card">
          <span className="avatar">{listing.seller.businessName.trim().charAt(0)}</span>
          <span>
            <strong>{listing.seller.businessName}</strong>
            {listing.seller.verified ? <span className="verified">✓ {t('listing.verified')}</span> : null}
          </span>
        </div>

        {listing.isRealEstate ? (
          listing.contact && !mine ? (
            <div className="stack" style={{ gap: 'var(--space-sm)' }}>
              <p className="muted">{t('listing.contactOnly')}</p>
              <div className="row">
                <a className="btn btn-ink grow" data-testid="call" href={`tel:${listing.contact.phone}`}>{t('listing.call')} · <bdi dir="ltr">{listing.contact.phone}</bdi></a>
                <a className="btn btn-whatsapp grow" data-testid="whatsapp" target="_blank" rel="noreferrer" href={`https://wa.me/${listing.contact.phone.replace(/\D/g, '')}?text=${encodeURIComponent(t('listing.whatsappText', { title: listing.title }))}`}>{t('listing.whatsapp')}</a>
              </div>
            </div>
          ) : (
            <p className="muted">{t('listing.ownListing')}</p>
          )
        ) : mine ? (
          <p className="muted">{t('listing.ownListing')}</p>
        ) : listing.quantity < 1 ? (
          <button className="btn btn-brand" disabled>{t('listing.soldOut')}</button>
        ) : (
          <>
            {error ? <p role="alert" className="notice notice-error">{t(error)}</p> : null}
            <div className="row">
              <button type="button" className="btn btn-outline grow" data-testid="add-to-cart" onClick={addToCart} disabled={inCart}>{t(inCart ? 'listing.inCart' : 'listing.addToCart')}</button>
              <button type="button" className="btn btn-brand grow" data-testid="buy-now" onClick={buyNow}>{t('listing.buyNow')} · {price(listing.price)}</button>
            </div>
          </>
        )}

        <section>
          <h2>{t('listing.details')}</h2>
          <dl className="specs">
            <div><dt>{t('listing.category')}</dt><dd>{name(listing.category)}</dd></div>
            <div><dt>{t('listing.city')}</dt><dd>{listing.city}</dd></div>
            {listing.isRealEstate ? null : <div><dt>{t('listing.quantity')}</dt><dd>{listing.quantity}</dd></div>}
            {listing.attributesSchema
              .filter((field) => listing.attributes[field.key] !== undefined)
              .map((field) => {
                const raw = listing.attributes[field.key];
                const option = field.options?.find((o) => o.value === raw);
                return (
                  <div key={field.key}>
                    <dt>{name({ nameAr: field.labelAr, nameEn: field.labelEn })}</dt>
                    <dd>{option ? name({ nameAr: option.labelAr, nameEn: option.labelEn }) : `${raw}${field.unit ? ` ${field.unit}` : ''}`}</dd>
                  </div>
                );
              })}
          </dl>
        </section>
        <section>
          <h2>{t('listing.description')}</h2>
          <p className="pre">{listing.description}</p>
        </section>
      </div>
    </article>
  );
}
