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

export function HomeDesktop({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('home.ariaLabel')}
      data-testid="home-desktop-layout"
      className="mx-auto flex w-full max-w-[1040px] flex-col gap-5"
    >
      <HomeHeader localDate={vm.stats?.local_date} />

      <GlassCard
        variant="hero"
        className="grid grid-cols-[auto_1fr_auto] items-center gap-7 p-7"
      >
        <SprintRing vm={vm} />

        <div className="flex min-w-0 flex-col items-start gap-3.5">
          <QueuePills vm={vm} align="start" />
          <SprintMiniStepper align="start" />
          <HomeErrorAlert error={vm.error} />
          <InsufficientWordsCard vm={vm} />
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <StartSprintButton vm={vm} className="min-w-[216px]" />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <PaceBadgeButton vm={vm} />
            <EstimatedTimeLabel vm={vm} />
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-12 items-start gap-5">
        <div className="col-span-7">
          <MasterySummaryCard vm={vm} />
        </div>
        <div className="col-span-5">
          <StreakSummaryCard vm={vm} showHeatmap />
        </div>
      </div>
    </section>
  );
}
