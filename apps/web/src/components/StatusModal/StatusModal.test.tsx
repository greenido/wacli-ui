import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusModal } from './StatusModal.tsx';
import { useAppStore } from '../../store/appStore.ts';

const getMode = vi.hoisted(() => vi.fn());
const setMode = vi.hoisted(() => vi.fn());
const sendStatus = vi.hoisted(() => vi.fn());

vi.mock('../../api/client.ts', () => ({
  api: { getMode, setMode, sendStatus },
  ApiClientError: class extends Error {},
}));

function renderModal() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StatusModal />
    </QueryClientProvider>
  );
}

/** The FormData the one post sent, as plain entries. */
function postedFields(): Record<string, FormDataEntryValue> {
  expect(sendStatus).toHaveBeenCalledTimes(1);
  return Object.fromEntries((sendStatus.mock.calls[0][0] as FormData).entries());
}

describe('StatusModal', () => {
  beforeEach(() => {
    localStorage.clear();
    getMode.mockReset().mockResolvedValue({ readOnly: false });
    setMode.mockReset().mockResolvedValue({ readOnly: false });
    sendStatus.mockReset().mockResolvedValue({ sent: true, messageId: '3EB0STATUS' });
    useAppStore.getState().setActiveModal('status');
  });

  it('renders nothing unless it is the open modal', () => {
    useAppStore.getState().setActiveModal(null);
    renderModal();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('posts a text status only after the second, explicit confirmation', async () => {
    const user = userEvent.setup();
    renderModal();

    expect(screen.getByRole('button', { name: 'POST…' })).toBeDisabled();
    await user.type(screen.getByLabelText('Status text'), 'Engine runs!');
    expect(screen.getByTestId('status-preview')).toHaveTextContent('Engine runs!');
    await user.click(screen.getByRole('radio', { name: 'Background #2F5BD3' }));
    await user.selectOptions(screen.getByRole('combobox'), 'Bold');

    await user.click(screen.getByRole('button', { name: 'POST…' }));
    expect(sendStatus).not.toHaveBeenCalled();
    expect(screen.getByText(/status privacy allows/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'POST TO STATUS' }));
    expect(await screen.findByText('Posted to your status.')).toBeInTheDocument();
    expect(postedFields()).toEqual({
      confirm: 'true',
      message: 'Engine runs!',
      backgroundColor: '#2F5BD3',
      font: '6',
    });
  });

  it('posts a photo with its caption and no text-only styling', async () => {
    const user = userEvent.setup();
    URL.createObjectURL ??= () => 'blob:preview';
    URL.revokeObjectURL ??= () => {};
    renderModal();

    await user.click(screen.getByRole('tab', { name: /PHOTO/ }));
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'sunset.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText('Photo or video'), photo);
    await user.type(screen.getByLabelText('Caption'), 'Sunset');
    await user.click(screen.getByRole('button', { name: 'POST…' }));
    await user.click(screen.getByRole('button', { name: 'POST TO STATUS' }));

    await screen.findByText('Posted to your status.');
    const fields = postedFields();
    expect(fields.message).toBe('Sunset');
    expect((fields.file as File).name).toBe('sunset.jpg');
    expect(fields).not.toHaveProperty('backgroundColor');
    expect(fields).not.toHaveProperty('font');
  });

  it('keeps the draft and shows why when the post fails', async () => {
    const user = userEvent.setup();
    sendStatus.mockRejectedValue(new Error('store is locked'));
    renderModal();

    await user.type(screen.getByLabelText('Status text'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'POST…' }));
    await user.click(screen.getByRole('button', { name: 'POST TO STATUS' }));

    expect(await screen.findByText(/store is locked/)).toBeInTheDocument();
    expect(screen.getByLabelText('Status text')).toHaveValue('Hello');
  });

  it('goes live before posting when safe mode is on, and posts nothing if that is refused', async () => {
    const user = userEvent.setup();
    getMode.mockResolvedValue({ readOnly: true });
    setMode.mockRejectedValue(new Error('mode change refused'));
    renderModal();

    await user.type(screen.getByLabelText('Status text'), 'Hello');
    await user.click(screen.getByRole('button', { name: 'POST…' }));
    expect(await screen.findByText(/Safe read-only mode is on/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'POST TO STATUS' }));

    await waitFor(() => expect(setMode).toHaveBeenCalledWith(false));
    expect(await screen.findByText(/mode change refused/)).toBeInTheDocument();
    expect(sendStatus).not.toHaveBeenCalled();
  });
});
