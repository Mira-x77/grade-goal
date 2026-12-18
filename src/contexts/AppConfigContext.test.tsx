import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  initialize: vi.fn(async (_userId?: string | null) => {}),
  refreshFromStorage: vi.fn(),
  getStatus: vi.fn(),
}));

vi.mock('@/services/subscriptionService', () => ({
  SUBSCRIPTION_STORAGE_KEY: 'scoretarget_subscription',
  subscriptionService: mocks,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1', is_anonymous: false } }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));
vi.mock('@/lib/guest-auth', () => ({
  isGuestUser: () => false,
  getPersistedUserId: () => 'user-1',
}));
vi.mock('@/components/AuthSheet', () => ({ default: () => null }));
vi.mock('@/components/subscription/PremiumGateSheet', () => ({
  PremiumGateSheet: ({ open }: { open: boolean }) => (open ? <div data-testid="premium-gate" /> : null),
}));
vi.mock('@/components/subscription/DownloadLimitGateSheet', () => ({
  DownloadLimitGateSheet: ({ open }: { open: boolean }) => (open ? <div data-testid="download-gate" /> : null),
}));

const { AppConfigProvider, usePremium } = await import('./AppConfigContext');

let api: ReturnType<typeof usePremium> | null = null;
let isPremiumSeen: boolean[] = [];

function Probe() {
  const premium = usePremium();
  api = premium;
  isPremiumSeen.push(premium.isPremium);
  return <span data-testid="premium-state">{String(premium.isPremium)}</span>;
}

const freeStatus = { hasPremiumAccess: false, tier: 'free', unlockedSubjects: [] };
const premiumStatus = {
  hasPremiumAccess: true,
  tier: 'premium',
  unlockedSubjects: [],
  expires: '2027-01-17T00:00:00.000Z',
  daysRemaining: 30,
};

describe('AppConfigProvider premium gates', () => {
  beforeEach(() => {
    localStorage.clear();
    isPremiumSeen = [];
    api = null;
    mocks.initialize.mockClear();
    mocks.refreshFromStorage.mockReset();
    mocks.getStatus.mockReset();
    mocks.initialize.mockResolvedValue(undefined);
  });

  it('never opens a gate for a premium account even when React state is still stale', async () => {
    mocks.getStatus.mockResolvedValue(freeStatus);
    mocks.refreshFromStorage.mockReturnValue({ tier: 'free', status: 'active', unlockedSubjects: [] });

    render(
      <AppConfigProvider>
        <Probe />
      </AppConfigProvider>
    );
    await act(async () => {});

    // Simulate a grant that exists in localStorage (redeemed in another window)
    // while the provider state has not re-rendered yet.
    mocks.refreshFromStorage.mockReturnValue({ tier: 'premium', status: 'active', unlockedSubjects: [] });
    mocks.getStatus.mockResolvedValue(premiumStatus);

    const onSuccess = vi.fn();
    await act(async () => {
      await api!.openPremiumGate('Geography', onSuccess);
    });

    expect(screen.queryByTestId('premium-gate')).toBeNull();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('premium-state')).toHaveTextContent('true');
  });

  it('opens the gate for a real free account', async () => {
    mocks.getStatus.mockResolvedValue(freeStatus);
    mocks.refreshFromStorage.mockReturnValue({ tier: 'free', status: 'active', unlockedSubjects: [] });

    render(
      <AppConfigProvider>
        <Probe />
      </AppConfigProvider>
    );
    await act(async () => {});

    const onSuccess = vi.fn();
    await act(async () => {
      await api!.openPremiumGate('Geography', onSuccess);
    });

    expect(screen.getByTestId('premium-gate')).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('unlocks the current window when another tab writes the subscription to localStorage', async () => {
    mocks.getStatus.mockResolvedValue(freeStatus);
    mocks.refreshFromStorage.mockReturnValue({ tier: 'free', status: 'active', unlockedSubjects: [] });

    render(
      <AppConfigProvider>
        <Probe />
      </AppConfigProvider>
    );
    await act(async () => {});
    expect(screen.getByTestId('premium-state')).toHaveTextContent('false');

    mocks.refreshFromStorage.mockReturnValue({ tier: 'premium', status: 'active', unlockedSubjects: [] });
    mocks.getStatus.mockResolvedValue(premiumStatus);

    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'scoretarget_subscription' }));
    });

    expect(screen.getByTestId('premium-state')).toHaveTextContent('true');
  });
});
