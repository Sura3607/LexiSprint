import { useTranslation } from 'react-i18next';
import '../../i18n';
import { GlassCard } from '../../components/GlassCard';
import {
  EstimatedTimeLabel,
  HomeErrorAlert,
  HomeHeader,
  InsufficientWordsCard,
  MasterySummaryCard,
  PaceBadgeButton,
  QueuePills,
  SprintMiniStepper,
  SprintRing,
  StartSprintButton,
  StreakSummaryCard,
  type HomeViewModel,
} from './SprintHeroParts';

export function HomeTablet({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('home.ariaLabel')}
      data-testid="home-tablet-layout"
      className="mx-auto flex w-full max-w-[920px] flex-col gap-5"
    >
      <HomeHeader localDate={vm.stats?.local_date} />

      <GlassCard
        variant="hero"
        className="grid grid-cols-[auto_1fr] items-center gap-6 p-6"
      >
        <SprintRing vm={vm} />

        <div className="flex min-w-0 flex-col items-start gap-3.5">
          <QueuePills vm={vm} align="start" />
          <SprintMiniStepper align="start" />
          <HomeErrorAlert error={vm.error} />
          <InsufficientWordsCard vm={vm} />
          <div className="flex w-full flex-wrap items-center gap-3">
            <StartSprintButton vm={vm} className="flex-1 min-w-[200px]" />
            <PaceBadgeButton vm={vm} />
            <EstimatedTimeLabel vm={vm} />
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <MasterySummaryCard vm={vm} />
        <StreakSummaryCard vm={vm} showHeatmap />
      </div>
    </section>
  );
}
