'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { roleKey, type AdminStats, type MessageKey } from '@be3li/shared';
import { Be3liMark } from '@be3li/ui/web';
import { colors } from '@be3li/ui';
import { useAuth, useI18n } from '@be3li/web-kit';
import { AdminShell } from './AdminShell';
import { FolderArt, Icon } from './icons';

const INK = '#111111';

/** Stat card: "done/total", a segmented bar, and a note. */
function Stat({ title, done, total, note, href }: { title: string; done: number; total: number; note: string; href: string }) {
  const ratio = total > 0 ? done / total : 0;
  const filled = Math.round(ratio * 6);
  return (
    <Link href={href} className="dash-card dash-stat">
      <div className="dash-card-head">
        <h2>{title}</h2>
        <Icon name="dots" />
      </div>
      <p className="dash-number ltr">
        {done}/{total}
      </p>
      <div className="dash-segments" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={i < filled ? 'on' : undefined} />
        ))}
      </div>
      <div className="dash-stat-foot">
        <span>{note}</span>
        <span className="ltr">{Math.round(ratio * 100)}%</span>
      </div>
    </Link>
  );
}

/** Smooth line through points (Catmull-Rom to cubic Bézier). */
function smoothPath(points: [number, number][]): string {
  if (points.length < 2) return '';
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const [p1, p2] = [points[i], points[i + 1]];
    const p3 = points[i + 2] ?? p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

/** Axis ticks: four evenly spaced whole numbers up to a rounded maximum. */
function scale(max: number): number[] {
  const top = Math.max(4, Math.ceil(max / 4) * 4);
  return [top, (top * 3) / 4, top / 2, top / 4];
}

/** Bars = new users per day (the busiest day highlighted); line = seller applications. */
function ActivityChart({ days, weekday }: { days: AdminStats['days']; weekday(date: string): string }) {
  const W = 520, H = 250, left = 34, top = 14, bottom = 34;
  const plotH = H - top - bottom;
  const ticks = scale(Math.max(...days.map((d) => Math.max(d.newUsers, d.applications))));
  const y = (v: number) => top + plotH - (v / ticks[0]) * plotH;
  const step = (W - left) / days.length;
  const barW = Math.min(52, step * 0.72);
  const peak = days.reduce((best, d, i) => (d.newUsers > days[best].newUsers ? i : best), 0);
  const line = smoothPath(days.map((d, i) => [left + step * i + step / 2, y(d.applications)]));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" role="img" style={{ direction: 'ltr' }}>
      {ticks.map((tick) => (
        <g key={tick}>
          <text x={0} y={y(tick) + 4} className="chart-label">{tick}</text>
          <line x1={left} x2={W} y1={y(tick)} y2={y(tick)} stroke="#ECECEC" strokeDasharray="4 5" />
        </g>
      ))}
      {days.map((d, i) => {
        const height = Math.max(d.newUsers > 0 ? 10 : 0, (d.newUsers / ticks[0]) * plotH);
        const x = left + step * i + (step - barW) / 2;
        return (
          <g key={d.date}>
            {/* A faint column marks each day; the day's own bar sits on top of it. */}
            <rect x={x} y={top + plotH * 0.12} width={barW} height={plotH * 0.88} rx={9} fill="#F6F6F6" />
            {height > 0 ? (
              <rect x={x} y={top + plotH - height} width={barW} height={height} rx={9} fill={i === peak ? colors.brand : '#DCDCDC'} />
            ) : null}
            <text x={left + step * i + step / 2} y={H - 8} textAnchor="middle" className="chart-label">
              {weekday(d.date)}
            </text>
          </g>
        );
      })}
      <path d={line} fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  );
}

/** Per day: approvals rise above the middle line, rejections hang below it. */
function DecisionsChart({ days, weekday }: { days: AdminStats['days']; weekday(date: string): string }) {
  const W = 400, H = 250, left = 34, top = 10, bottom = 30;
  const plotH = H - top - bottom;
  const shown = days.slice(-6);
  const ticks = scale(Math.max(...shown.map((d) => Math.max(d.approved, d.rejected))));
  const mid = top + plotH / 2;
  const unit = (plotH / 2 - 8) / ticks[0];
  const step = (W - left) / shown.length;
  const barW = Math.min(30, step * 0.55);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" role="img" style={{ direction: 'ltr' }}>
      {[ticks[0], ticks[2]].map((tick) => (
        <g key={tick}>
          <text x={0} y={mid - tick * unit + 4} className="chart-label">{tick}</text>
          <text x={0} y={mid + tick * unit + 4} className="chart-label">{tick}</text>
        </g>
      ))}
      <text x={0} y={mid + 4} className="chart-label">0</text>
      {shown.map((d, i) => {
        const cx = left + step * i + step / 2;
        const up = Math.max(d.approved > 0 ? 14 : 0, d.approved * unit);
        const down = Math.max(d.rejected > 0 ? 14 : 0, d.rejected * unit);
        return (
          <g key={d.date}>
            <line x1={cx} x2={cx} y1={top} y2={top + plotH} stroke="#EDEDED" />
            {up > 0 ? <rect x={cx - barW / 2} y={mid - 3 - up} width={barW} height={up} rx={9} fill={colors.brand} /> : null}
            {down > 0 ? <rect x={cx - barW / 2} y={mid + 3} width={barW} height={down} rx={9} fill={INK} /> : null}
            <text x={cx} y={H - 6} textAnchor="middle" className="chart-label">
              {weekday(d.date)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

type Tab = 'all' | 'reviewed' | 'pending';
const TABS: { id: Tab; label: MessageKey }[] = [
  { id: 'all', label: 'dash.tabAll' },
  { id: 'reviewed', label: 'dash.tabReviewed' },
  { id: 'pending', label: 'dash.tabPending' },
];

export default function DashboardPage() {
  const { status, api, user } = useAuth();
  const { t, locale } = useI18n();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [tab, setTab] = useState<Tab>('all');

  useEffect(() => {
    if (status === 'signedIn') void api.admin.stats().then(setStats).catch(() => undefined);
  }, [status, api]);

  const lang = locale === 'ar' ? 'ar-u-nu-latn' : 'en';
  const weekdayFormat = new Intl.DateTimeFormat(lang, { weekday: 'short', timeZone: 'UTC' });
  const weekday = (date: string) => weekdayFormat.format(new Date(`${date}T00:00:00Z`));
  const dateTime = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const dateOnly = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });

  if (!stats) return <AdminShell bare>{null}</AdminShell>;

  const { applications, users, categories } = stats;
  const reviewed = applications.approved + applications.rejected;
  const reviewedPct = applications.total > 0 ? Math.round((reviewed / applications.total) * 100) : 100;
  const tracked = stats.recentApplications
    .filter((a) => tab === 'all' || (tab === 'pending') === (a.status === 'pending'))
    .slice(0, 4);
  const ring = 2 * Math.PI * 22;

  const tracker = (
    <section className="dash-card dash-tracker">
      <div className="dash-tracker-head">
        <h2>{t('dash.tracker')}</h2>
        <span className="row">
          <Link href="/applications" className="adm-round soft" aria-label={t('admin.pending')}>
            <Icon name="bell" />
          </Link>
          <Link href="/applications" className="adm-round dark ltr" aria-label={t('dash.statReviewedNote', { count: applications.pending })}>
            {applications.pending}
          </Link>
        </span>
      </div>
      <div className="dash-tabs" role="group">
        {TABS.map((item) => (
          <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
            {t(item.label)}
          </button>
        ))}
      </div>
      <ul className="dash-tasks">
        {tracked.map((a) => (
          <li key={a.id}>
            <span className={`dash-check${a.status === 'pending' ? '' : ' done'}`} aria-hidden>
              {a.status === 'pending' ? null : <Icon name="check" size={14} />}
            </span>
            <Link href={`/applications/${a.id}`}>
              <strong>{a.businessName}</strong>
              <span className="dash-meta">
                <bdi>{a.applicantName ?? a.applicantPhone}</bdi>
                <i />
                {dateTime.format(new Date(a.createdAt))}
              </span>
            </Link>
          </li>
        ))}
        {tracked.length === 0 ? <li className="dash-empty">{t('dash.noneHere')}</li> : null}
      </ul>
      <Link href="/applications" className="dash-view-all">
        {t('dash.viewAllApplications')}
      </Link>
    </section>
  );

  return (
    <AdminShell bare aside={tracker}>
      <main className="dash">
        <Stat
          title={t('dash.statReviewed')}
          done={reviewed}
          total={applications.total}
          note={t('dash.statReviewedNote', { count: applications.pending })}
          href="/applications"
        />
        <Stat
          title={t('dash.statSellers')}
          done={users.sellersApproved}
          total={users.total}
          note={t('dash.statSellersNote', { count: users.total })}
          href="/users"
        />
        <Stat
          title={t('dash.statCategories')}
          done={categories.active}
          total={categories.total}
          note={t('dash.statCategoriesNote', { count: categories.total - categories.active })}
          href="/categories"
        />

        <section className="dash-hero">
          <div className="dash-hero-art" aria-hidden>
            <Be3liMark size={236} color={INK} />
          </div>
          <p className="dash-hero-label">{t('dash.heroLabel')}</p>
          <h1>
            <bdi>{user?.name ?? t('dash.heroFallback')}</bdi>
          </h1>
          <div className="dash-ring">
            <svg width="54" height="54" viewBox="0 0 54 54" aria-hidden>
              <circle cx="27" cy="27" r="22" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="5" />
              <circle
                cx="27" cy="27" r="22" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"
                strokeDasharray={`${(ring * reviewedPct) / 100} ${ring}`} transform="rotate(-90 27 27)"
              />
            </svg>
            <span className="ltr">{reviewedPct}%</span>
          </div>
          <Link href="/applications" className="dash-hero-pill">
            <Icon name="file" size={16} />
            {applications.pending > 0 ? t('dash.heroPending', { count: applications.pending }) : t('dash.heroClear')}
          </Link>
        </section>

        <section className="dash-card dash-progress">
          <div className="dash-card-head">
            <h2>{t('dash.activity')}</h2>
            <span className="dash-chip">{t('dash.last7')}</span>
          </div>
          <div className="dash-chart">
            <ActivityChart days={stats.days} weekday={weekday} />
          </div>
          <div className="dash-legend">
            <span><i style={{ background: colors.brand }} />{t('dash.newUsers')}</span>
            <span><i style={{ background: INK }} />{t('dash.newApplications')}</span>
          </div>
        </section>

        <section className="dash-card dash-docs">
          <div className="dash-card-head">
            <h2>{t('dash.categories')}</h2>
            <Link href="/categories" aria-label={t('dash.more')}><Icon name="dots" /></Link>
          </div>
          <div className="dash-folders">
            {stats.mainCategories.map((c) => (
              <Link key={c.id} href="/categories" className="dash-folder">
                <FolderArt muted={!c.isActive} />
                <span>{locale === 'ar' ? c.nameAr : c.nameEn}</span>
                <small>{t('dash.subCount', { count: c.children })}</small>
              </Link>
            ))}
          </div>
        </section>

        <section className="dash-card dash-list">
          <div className="dash-card-head">
            <h2>{t('dash.latestUsers')}</h2>
            <Link href="/users" aria-label={t('dash.more')}><Icon name="dots" /></Link>
          </div>
          <ul>
            {stats.recentUsers.map((u) => (
              <li key={u.id}>
                <strong><bdi>{u.name ?? u.phone}</bdi></strong>
                <span className="dash-meta">
                  <Icon name="calendar" size={14} />
                  {dateOnly.format(new Date(u.createdAt))}
                  <i />
                  {t(roleKey(u.role))}
                  <i />
                  <bdi>{u.phone}</bdi>
                </span>
              </li>
            ))}
          </ul>
          <Link href="/users" className="dash-view-all">
            {t('dash.viewAllUsers')}
          </Link>
        </section>

        <section className="dash-card dash-perf">
          <div className="dash-card-head">
            <h2>{t('dash.decisions')}</h2>
            <Link href="/applications" aria-label={t('dash.more')}><Icon name="dots" /></Link>
          </div>
          <div className="dash-legend">
            <span><i style={{ background: colors.brand }} />{t('dash.approved')}</span>
            <span><i style={{ background: INK }} />{t('dash.rejected')}</span>
          </div>
          <div className="dash-chart">
            <DecisionsChart days={stats.days} weekday={weekday} />
          </div>
        </section>
      </main>
    </AdminShell>
  );
}
