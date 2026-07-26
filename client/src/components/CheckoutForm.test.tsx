import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CheckoutForm from './CheckoutForm';

vi.mock('../api/wristbands', () => ({
  createTopupIntent: vi.fn(),
}));
import { createTopupIntent } from '../api/wristbands';

const mockedCreate = createTopupIntent as unknown as ReturnType<typeof vi.fn>;

function renderForm(overrides: { onCancel?: () => void } = {}) {
  render(
    <CheckoutForm uuid="band-1" onSuccess={() => {}} onCancel={overrides.onCancel ?? (() => {})} />
  );
}

describe('CheckoutForm', () => {
  beforeEach(() => {
    mockedCreate.mockReset();
  });

  it('keeps the Pay button disabled until an email is entered', () => {
    renderForm();
    expect(screen.getByRole('button', { name: /^pay$/i })).toBeDisabled();
  });

  it('invokes onCancel when the Cancel button is clicked', () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('submits the parsed amount and trimmed email', async () => {
    // Reject so the component halts before its window.location redirect; the
    // call arguments (the behaviour under test) are recorded regardless.
    mockedCreate.mockRejectedValue(new Error('halt-before-redirect'));
    renderForm();

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: '  ada@example.com  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^pay$/i }));

    await waitFor(() => expect(mockedCreate).toHaveBeenCalledWith('band-1', 10, 'ada@example.com'));
  });
});
