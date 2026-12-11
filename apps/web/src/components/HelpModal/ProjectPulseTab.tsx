import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, RefreshCw, WifiOff } from 'lucide-react';
import { api } from '../../api/client.ts';
import type { ProjectStats } from '../../types.ts';
import {
  fillDays,
  formatCount,
  formatDay,
  periodChange,
  rollingAverage,
  starsGained,
  sum,
  timeAgo,
  versionRows,
} from '../../lib/projectStats.ts';
import {
  BarList,
  Card,
  ColumnLineLegend,
  DailyChart,
  DailyTable,
  Segmented,
  StatTile,
  TableToggle,
  type DailyPoint,
  type Delta,
} from './charts.tsx';

type Range = '30' | '90' | 'all';
const RANGES: { id: Range; label: string }[] = [
  { id: '30', label: '30D' },
  { id: '90', label: '90D' },
  { id: 'all', label: 'ALL' },
];

const Link: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-0.5 text-mc-accent hover:underline"
  >
    {children}
    <ExternalLink size={10} aria-hidden />
  </a>
);

function changeDelta(changePct: number | null, period: string): Delta | null {
  if (changePct === null) return null;
  const rounded = Math.round(changePct);
  return {
    text: `${rounded > 0 ? '+' : ''}${rounded}% vs prior ${period}`,
    direction: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat',
  };
}

/** Daily values and their 7-day average, the average computed before any range is cut. */
function withAverage(series: { day: string; value: number }[], range: Range): DailyPoint[] {
  const avg = rollingAverage(series.map((d) => d.value));
  const points = series.map((d, i) => ({ day: d.day, bar: d.value, line: avg[i] }));
  return range === 'all' ? points : points.slice(-Number(range));
}

const DownloadsCard: React.FC<{ stats: ProjectStats }> = ({ stats }) => {
  const [range, setRange] = useState<Range>('90');
  const [showTable, setShowTable] = useState(false);
  const daily = useMemo(() => fillDays(stats.npm.daily, (d) => d.downloads), [stats]);
  const points = useMemo(() => withAverage(daily, range), [daily, range]);
  const shown = sum(points.map((p) => p.bar));

  return (
    <Card
      title="Downloads per day"
      subtitle={`${formatCount(shown)} from npm ${range === 'all' ? 'since the first release' : `in the last ${range} days`}`}
      actions={
        <>
          <Segmented label="Time range" options={RANGES} value={range} onChange={setRange} />
          <TableToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} what="downloads" />
        </>
      }
    >
      {showTable ? (
        <DailyTable points={points} barName="Downloads" lineName="7-day avg" />
      ) : (
        <>
          <DailyChart label="npm downloads per day" points={points} barName="Downloads" lineName="7-day avg" />
          <ColumnLineLegend barName="Downloads" lineName="7-day average" />
        </>
      )}
    </Card>
  );
};

const TrafficCard: React.FC<{ stats: ProjectStats }> = ({ stats }) => {
  const [showTable, setShowTable] = useState(false);
  const points = useMemo<DailyPoint[]>(() => {
    const views = fillDays(stats.github.views, (d) => d.count);
    const uniques = new Map(stats.github.views.map((d) => [d.day, d.uniques]));
    return views.map((d) => ({ day: d.day, bar: d.value, line: uniques.get(d.day) ?? 0 }));
  }, [stats]);

  return (
    <Card
      title="Repo traffic"
      subtitle={
        points.length > 0
          ? `GitHub page views since ${formatDay(points[0].day, true)}`
          : 'GitHub page views, archived daily'
      }
      actions={
        points.length > 0 && (
          <TableToggle showTable={showTable} onToggle={() => setShowTable((v) => !v)} what="repo traffic" />
        )
      }
    >
      {points.length === 0 ? (
        <p className="text-[12px] text-mc-textMuted py-4 text-center">No traffic archived yet.</p>
      ) : showTable ? (
        <DailyTable points={points} barName="Views" lineName="Visitors" formatLine={formatCount} />
      ) : (
        <>
          <DailyChart
            label="GitHub repository views and unique visitors per day"
            points={points}
            barName="Views"
            lineName="Visitors"
            formatLine={formatCount}
            height={140}
          />
          <ColumnLineLegend barName="Page views" lineName="Unique visitors" />
        </>
      )}
    </Card>
  );
};

const Skeleton: React.FC = () => (
  <div className="space-y-3 animate-pulse" aria-hidden>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[74px] rounded border border-mc-border bg-mc-bg/60" />
      ))}
    </div>
    <div className="h-[230px] rounded border border-mc-border bg-mc-bg/60" />
    <div className="grid sm:grid-cols-2 gap-2">
      <div className="h-[160px] rounded border border-mc-border bg-mc-bg/60" />
      <div className="h-[160px] rounded border border-mc-border bg-mc-bg/60" />
    </div>
  </div>
);

const Pulse: React.FC<{ stats: ProjectStats; fetchedAt: string }> = ({ stats, fetchedAt }) => {
  const downloads = useMemo(() => fillDays(stats.npm.daily, (d) => d.downloads).map((d) => d.value), [stats]);
  const month = periodChange(downloads, 30);
  const week = periodChange(downloads, 7);
  const latest = stats.github.snapshots.at(-1);
  const gained = starsGained(stats.github.snapshots, 30);
  const recentViews = stats.github.views.slice(-14);

  const versions = stats.npm.versions
    ? versionRows(stats.npm.versions.downloads).map((r) => ({
        key: r.label,
        label: r.label,
        value: r.downloads,
        tag: r.latest ? 'latest' : undefined,
        muted: r.other,
        detail: `${formatCount(r.downloads)} downloads in the 7 days to ${formatDay(stats.npm.versions!.asOf, true)}`,
      }))
    : [];

  const referrers = (stats.github.referrers?.items ?? []).slice(0, 7).map((r) => ({
    key: r.referrer,
    label: r.referrer,
    value: r.count,
    detail: `${formatCount(r.count)} views from ${formatCount(r.uniques)} people`,
  }));

  const npmUrl = `https://www.npmjs.com/package/${encodeURIComponent(stats.packageName)}`;
  const repoUrl = `https://github.com/${stats.repo.split('/').map(encodeURIComponent).join('/')}`;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatTile
          label="Downloads, all time"
          value={formatCount(sum(downloads))}
          hint={stats.npm.daily[0] ? `since ${formatDay(stats.npm.daily[0].day, true)}` : undefined}
        />
        <StatTile label="Last 30 days" value={formatCount(month.current)} delta={changeDelta(month.changePct, '30d')} />
        <StatTile label="Last 7 days" value={formatCount(week.current)} delta={changeDelta(week.changePct, 'week')} />
        <StatTile
          label="GitHub stars"
          value={latest ? formatCount(latest.stars) : '—'}
          delta={gained !== null && gained !== 0 ? { text: `${gained > 0 ? '+' : ''}${gained} in 30 days`, direction: gained > 0 ? 'up' : 'down' } : null}
          hint={latest ? `${formatCount(latest.forks)} forks · ${formatCount(latest.openIssues)} open issues` : undefined}
        />
      </div>

      <DownloadsCard stats={stats} />

      <div className="grid sm:grid-cols-2 gap-3">
        <Card
          title="Versions in use"
          subtitle={stats.npm.versions ? `npm downloads per version, last 7 days` : undefined}
        >
          <BarList rows={versions} empty="No version numbers yet." />
        </Card>
        <Card
          title="Where visitors come from"
          subtitle={
            recentViews.length > 0
              ? `${formatCount(sum(recentViews.map((v) => v.count)))} repo views in GitHub's last 14 days`
              : 'Top referring sites, last 14 days'
          }
        >
          <BarList rows={referrers} empty="No referrers recorded yet." />
        </Card>
      </div>

      <TrafficCard stats={stats} />

      <p className="text-[11px] leading-relaxed text-mc-textMuted">
        Collected once a day from <Link href={npmUrl}>npm</Link> and <Link href={repoUrl}>GitHub</Link>, last
        on {formatDay(stats.updatedAt.slice(0, 10), true)}. Mission Control asked GitHub for this file{' '}
        {timeAgo(fetchedAt)}: one plain download of a public file, sent by this machine&apos;s server only
        because this tab was opened, with nothing about you or your chats. npm counts installs, including
        CI and mirrors, not people. Set <code className="font-mono text-mc-text">WACLI_PROJECT_STATS=0</code>{' '}
        to turn this tab off.
      </p>
    </div>
  );
};

export const ProjectPulseTab: React.FC = () => {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['project-stats'],
    queryFn: api.getProjectStats,
    staleTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (isPending) {
    return (
      <div role="status" aria-label="Loading project stats">
        <Skeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center text-center gap-3 py-10">
        <WifiOff size={22} className="text-mc-textMuted" aria-hidden />
        <p className="text-[12px] text-mc-textMuted max-w-sm" role="alert">
          {error.message}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-mc-border font-mono text-[11px] text-mc-text hover:bg-mc-surfaceHover disabled:opacity-50"
        >
          <RefreshCw size={12} className={isFetching ? 'animate-spin' : ''} aria-hidden />
          RETRY
        </button>
      </div>
    );
  }

  if (!data.enabled) {
    return (
      <p className="text-[12px] text-mc-textMuted py-10 text-center">
        Project stats are turned off on this machine (<code className="font-mono">WACLI_PROJECT_STATS=0</code>), so
        Mission Control does not fetch them.
      </p>
    );
  }

  return <Pulse stats={data.stats} fetchedAt={data.fetchedAt} />;
};
