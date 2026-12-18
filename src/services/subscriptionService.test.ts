import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalSubscription } from '@/types/subscription';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/lib/device-id', () => ({ getDeviceId: async () => 'device-1' }));

const { subscriptionService, SUBSCRIPTION_STORAGE_KEY } = await import('./subscriptionService');
const { hasPaidPremiumAccess } = await import('@/types/subscription');

function storedSub(overrides: Partial<LocalSubscription>): LocalSubscription {
  return {
    deviceId: 'device-1',
    tier: 'free',
    status: 'active',
    unlockedSubjects: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('subscriptionService cross-window freshness', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('adopts a premium subscription written by another tab instead of keeping cached free state', async () => {
    localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(storedSub({ updatedAt: '2026-12-01T00:00:00.000Z' })));
    const before = await subscriptionService.getSubscription();
    expect(hasPaidPremiumAccess(before)).toBe(false);

    // Another window redeems a code and writes the grant to shared localStorage.
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    localStorage.setItem(
      SUBSCRIPTION_STORAGE_KEY,
      JSON.stringify(
        storedSub({
          tier: 'premium',
          status: 'active',
          accessType: 'all_subjects',
          subscriptionCode: 'AAAA-BBBB-CCCC',
          expiresAt,
          updatedAt: '2026-12-18T00:00:00.000Z',
        })
      )
    );

    const after = await subscriptionService.getSubscription();
    expect(after.tier).toBe('premium');
    expect(after.expiresAt).toBe(expiresAt);
    expect(hasPaidPremiumAccess(after)).toBe(true);
  });

  it('refreshFromStorage exposes the latest localStorage value', () => {
    localStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(storedSub({ tier: 'premium', status: 'active' })));
    const refreshed = subscriptionService.refreshFromStorage();
    expect(refreshed?.tier).toBe('premium');
  });
});
