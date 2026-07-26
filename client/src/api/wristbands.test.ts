import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('axios', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

import axios from 'axios';
import { createTopupIntent, requestRefund } from './wristbands';

const post = axios.post as unknown as ReturnType<typeof vi.fn>;

describe('wristbands api client', () => {
  beforeEach(() => {
    post.mockReset();
  });

  it('createTopupIntent posts the amount + email and returns the response data', async () => {
    post.mockResolvedValue({ data: { url: '/payment/mock-checkout?intentId=x' } });

    const result = await createTopupIntent('band-1', 12.5, 'ada@example.com');

    expect(post).toHaveBeenCalledWith('/api/codes/band-1/topup/intent', {
      amount: 12.5,
      email: 'ada@example.com',
    });
    expect(result).toEqual({ url: '/payment/mock-checkout?intentId=x' });
  });

  it('requestRefund posts the full bank-detail payload', async () => {
    post.mockResolvedValue({ data: { status: 'ok' } });

    await requestRefund(
      'band-2',
      'Ada Lovelace',
      'DE89370400440532013000',
      'COBADEFFXXX',
      'ada@example.com'
    );

    expect(post).toHaveBeenCalledWith('/api/codes/band-2/refund-request', {
      fullName: 'Ada Lovelace',
      iban: 'DE89370400440532013000',
      bic: 'COBADEFFXXX',
      email: 'ada@example.com',
    });
  });
});
