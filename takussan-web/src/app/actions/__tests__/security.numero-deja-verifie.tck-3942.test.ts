// @vitest-environment jsdom
/** P340.04 (TCK-3942) — « déjà vérifié » relit le cadre du profil, comme une vérification réussie ; un autre refus, non. */
import { beforeEach, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';

const { apiRequestMock, revalidatePath } = vi.hoisted(() => ({ apiRequestMock: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/api', async (reel) => ({ ...(await reel<typeof import('@/lib/api')>()), apiRequest: (...a: unknown[]) => apiRequestMock(...a) }));
vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton-de-test' }));

const { phoneSendOtpAction, phoneVerifyOtpAction } = await import('../security');

beforeEach(() => vi.clearAllMocks());

it.each([
  ['l’envoi', () => phoneSendOtpAction()],
  ['la vérification', () => phoneVerifyOtpAction('123456')],
])('%s', async (_nom, agir) => {
  apiRequestMock.mockRejectedValue(new ApiError(422, { code: 'phone.code_invalid' }));
  await agir();
  expect(revalidatePath).not.toHaveBeenCalled();

  apiRequestMock.mockRejectedValue(new ApiError(422, { code: 'phone.already_verified' }));
  expect(await agir()).toMatchObject({ ok: false, code: 'phone.already_verified' });
  expect(revalidatePath).toHaveBeenCalledWith('/app/profile', 'layout');
});
