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

export function HomeMobile({ vm }: { vm: HomeViewModel }) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t('home.ariaLabel')}
      data-testid="home-mobile-layout"
      className="mx-auto flex w-full flex-col gap-4"
    >
      <HomeHeader localDate={vm.stats?.local_date} />

      <GlassCard
        variant="hero"
        className="flex w-full flex-col items-center gap-5 p-5 text-center"
      >
        <SprintRing vm={vm} />
        <QueuePills vm={vm} align="center" />
        <SprintMiniStepper compact align="center" />
        <HomeErrorAlert error={vm.error} />
        <InsufficientWordsCard vm={vm} />
        <div className="flex w-full flex-col items-center gap-2.5">
          <StartSprintButton vm={vm} className="w-full" />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <PaceBadgeButton vm={vm} />
            <EstimatedTimeLabel vm={vm} />
          </div>
        </div>
      </GlassCard>

      <StreakSummaryCard vm={vm} />
      <MasterySummaryCard vm={vm} compact />
    </section>
  );
}
