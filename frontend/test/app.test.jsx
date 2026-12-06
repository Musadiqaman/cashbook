import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EntryForm } from '../src/components/ledger/EntryForm.jsx';
import { EntryTable } from '../src/components/ledger/EntryTable.jsx';
import Transactions from '../src/pages/Transactions.jsx';
import Settings from '../src/pages/Settings.jsx';
import AuthPage from '../src/pages/AuthPage.jsx';
import Dashboard from '../src/pages/Dashboard.jsx';
import Trash from '../src/pages/Trash.jsx';
import { ThemeProvider } from '../src/context/ThemeContext.jsx';
import { api, ApiError } from '../src/services/api.js';
const mocks = vi.hoisted(() => ({
  notify: vi.fn(),
  accept: vi.fn(),
  setUser: vi.fn(),
  logout: vi.fn(),
  user: {
    id: 'user1',
    name: 'Ayesha Khan',
    email: 'ayesha@example.com',
    currency: 'PKR',
    timezone: 'Asia/Karachi',
    role: 'admin',
  },
}));
vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ ...mocks, user: mocks.user }),
}));
vi.mock('../src/components/Toast.jsx', () => ({ useToast: () => mocks.notify }));
vi.mock('../src/context/PwaContext.jsx', () => ({
  usePwa: () => ({ installed: false, install: async () => false }),
}));
vi.mock('../src/services/api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  api: vi.fn(),
}));
function mount(component, path = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <ThemeProvider>{component}</ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const entry = {
  id: '123',
  type: 'in',
  amountMinor: 10025,
  userId: 'user1',
  memberId: 'user1',
  memberName: 'Ayesha Khan',
  userName: 'Ayesha Khan',
  category: 'Sales',
  title: 'Client payment',
  note: 'Paid today',
  occurredOn: '2026-10-01',
  reference: 'CB-ABC123',
  status: 'posted',
  version: 2,
};
beforeEach(() => {
  api.mockReset();
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
});
describe('cash entry workflows', () => {
  it('submits cash in as a decimal string with an idempotency key and selected account', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/team/members' ? { members: [{ id: 'user1', name: 'Ayesha Khan', role: 'admin' }] } : { entry }));
    mount(<EntryForm type="in" />);
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Ayesha Khan' });
    await user.selectOptions(screen.getByLabelText('Account'), 'user1');
    await user.type(screen.getByLabelText(/Amount/), '125.50');
    await user.type(screen.getByLabelText('Description'), 'Client invoice');
    await user.click(screen.getByRole('button', { name: /Record cash in/ }));
    await waitFor(() => expect(api.mock.calls.some(([path]) => path === '/entries')).toBe(true));
    const createCall = api.mock.calls.find(([path]) => path === '/entries');
    expect(createCall[1]).toMatchObject({
      method: 'POST',
      body: expect.objectContaining({ type: 'in', amount: '125.50', title: 'Client invoice', memberId: 'user1', occurredOn: expect.any(String), images: [] }),
    });
    expect(createCall[1].headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(screen.getByLabelText(/Amount/)).toHaveValue(''));
  });
  it('cash out form includes an account selector and an admin entry date, with no category field', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/team/members' ? { members: [{ id: 'user1', name: 'Ayesha Khan', role: 'admin' }] } : { entry: { ...entry, type: 'out' } }));
    mount(<EntryForm type="out" />);
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Ayesha Khan' });
    await user.selectOptions(screen.getByLabelText('Account'), 'user1');
    await user.type(screen.getByLabelText(/Amount/), '42.25');
    await user.type(screen.getByLabelText('Description'), 'Office supplies');
    expect(screen.getByLabelText('Entry date')).toBeInTheDocument();
    expect(screen.queryByLabelText(/category/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Note/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Record cash out/ }));
    await waitFor(() => expect(api.mock.calls.some(([path]) => path === '/entries')).toBe(true));
    const createCall = api.mock.calls.find(([path]) => path === '/entries');
    expect(createCall[1].body).toMatchObject({ type: 'out', amount: '42.25', title: 'Office supplies', memberId: 'user1', occurredOn: expect.any(String), images: [] });
  });
  it('rejects invalid precision before sending a request', async () => {
    api.mockResolvedValue({ members: [{ id: 'user1', name: 'Ayesha Khan' }] });
    mount(<EntryForm />);
    await screen.findByRole('option', { name: 'Ayesha Khan' });
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'user1' } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '1.001' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Invoice' } });
    fireEvent.click(screen.getByRole('button', { name: /Record cash in/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('two decimal places');
    expect(api.mock.calls.some(([path]) => path === '/entries')).toBe(false);
  });
  it('network retry preserves idempotency key and typed fields', async () => {
    let submits = 0;
    api.mockImplementation((path) => {
      if (path === '/team/members') return Promise.resolve({ members: [{ id: 'user1', name: 'Ayesha Khan', role: 'admin' }] });
      submits += 1;
      return submits === 1 ? Promise.reject(new ApiError('Connection lost')) : Promise.resolve({ entry });
    });
    mount(<EntryForm />);
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'Ayesha Khan' });
    await user.selectOptions(screen.getByLabelText('Account'), 'user1');
    await user.type(screen.getByLabelText(/Amount/), '12.30');
    await user.type(screen.getByLabelText('Description'), 'Payment');
    await user.click(screen.getByRole('button', { name: /Record cash in/ }));
    await screen.findByText('Connection lost');
    await user.click(screen.getByRole('button', { name: /Record cash in/ }));
    await waitFor(() => expect(api.mock.calls.filter(([path]) => path === '/entries')).toHaveLength(2));
    const submits = api.mock.calls.filter(([path]) => path === '/entries');
    expect(submits[0][1].headers['Idempotency-Key']).toBe(submits[1][1].headers['Idempotency-Key']);
  });
  it('editing includes the current version to prevent lost updates', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/team/members' ? { members: [{ id: 'user1', name: 'Ayesha Khan', role: 'admin' }] } : { entry: { ...entry, version: 3 } }));
    mount(<EntryForm entry={entry} />);
    await screen.findByRole('option', { name: 'Ayesha Khan' });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }));
    await waitFor(() => expect(api.mock.calls.some(([path]) => path === '/entries/123')).toBe(true));
    const editCall = api.mock.calls.find(([path]) => path === '/entries/123');
    expect(editCall).toEqual([
      '/entries/123',
      expect.objectContaining({
        method: 'PATCH',
        body: expect.objectContaining({ version: 2, amount: '100.25' }),
      }),
    ]);
  });
  it('deletes an entry after confirmation instead of voiding it', async () => {
    api.mockResolvedValue({ trashed: true });
    mount(<EntryTable entries={[entry]} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Move Client payment to Trash' }));
    await user.click(screen.getByRole('button', { name: 'Move to Trash' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/entries/123', { method: 'DELETE' }));
  });
});
describe('trash workflows', () => {
  it('restores a trashed entry and can permanently delete it', async () => {
    api.mockImplementation((path) => {
      if (path.startsWith('/trash?')) return Promise.resolve({ items: [{ ...entry, status: 'trashed', deletedAt: '2026-10-02T10:00:00.000Z', deletedByName: 'Ayesha Khan' }], hasMore: false });
      return Promise.resolve({ restored: true, permanentlyDeleted: true });
    });
    mount(<Trash />);
    const user = userEvent.setup();
    await screen.findByText('Client payment');
    await user.click(screen.getByRole('button', { name: 'Restore Client payment' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/trash/123/restore', { method: 'PATCH' }));
    await user.click(screen.getByRole('button', { name: 'Permanently delete Client payment' }));
    await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/trash/123', { method: 'DELETE' }));
  });
});

describe('account and navigation workflows', () => {
  it('login sends credentials to the backend and accepts the secure session', async () => {
    const result = { user: mocks.user, csrfToken: 'memory-only' };
    api.mockImplementation((path) => Promise.resolve(path === '/auth/setup-status' ? { registrationOpen: false } : result));
    mount(<AuthPage />, '/login');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email address'), 'ayesha@example.com');
    await user.type(screen.getByLabelText('Password'), 'Long safe password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mocks.accept).toHaveBeenCalledWith(result));
    expect(localStorage.getItem('token')).toBeNull();
  });
  it('registration collects name and fixed ledger currency', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/auth/setup-status' ? { registrationOpen: true } : { user: mocks.user, csrfToken: 'abc' }));
    mount(<AuthPage register />, '/register');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Full name'), 'Ayesha Khan');
    await user.type(screen.getByLabelText('Email address'), 'ayesha@example.com');
    await user.type(screen.getByLabelText('Password'), 'A secure passphrase');
    await user.selectOptions(screen.getByLabelText('Account currency'), 'AED');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/auth/register',
        expect.objectContaining({
          body: expect.objectContaining({ currency: 'AED', name: 'Ayesha Khan' }),
        }),
      ),
    );
  });
  it('cursor pages advance and changing filters resets to the first page', async () => {
    api.mockImplementation((path) =>
      Promise.resolve({
        items: [entry],
        nextCursor: path.includes('cursor=') ? null : 'signed-cursor',
      }),
    );
    mount(<Transactions />, '/transactions');
    const user = userEvent.setup();
    await screen.findByText('Client payment');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.stringContaining('cursor=signed-cursor'),
        expect.anything(),
      ),
    );
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cash out' }));
    await waitFor(() => expect(api.mock.calls.at(-1)[0]).toContain('type=out'));
    expect(api.mock.calls.at(-1)[0]).not.toContain('cursor=');
    expect(screen.getByText('Page 1')).toBeInTheDocument();
  });
  it('dashboard keeps the charts and brother summary while hiding net cash flow and recent transactions', async () => {
    api.mockImplementation((path) =>
      Promise.resolve(
        path.startsWith('/dashboard')
          ? {
              balanceMinor: 0,
              period: { inMinor: 0, outMinor: 0, count: 0 },
              previous: { inMinor: 0, outMinor: 0, count: 0 },
              series: [],
              members: [],
            }
          : path === '/team/members' ? { members: [] } : { items: [] },
      ),
    );
    mount(<Dashboard />);
    expect(await screen.findByText('Balance')).toBeInTheDocument();
    expect(screen.getByText('Cash in')).toBeInTheDocument();
    expect(screen.getByText('Cash out')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByText('Net cash flow')).not.toBeInTheDocument();
    expect(screen.queryByText('Recent transactions')).not.toBeInTheDocument();
    expect(screen.getByText('Cash flow')).toBeInTheDocument();
    expect(screen.getByText('Account summary')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Today/ })).toBeInTheDocument();
  });
  it('dark mode updates the page and persists only appearance preference', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/team/settings' ? { entryLockEnabled: false, entryLockStart: '20:00', entryLockEnd: '08:00', timezone: 'Asia/Karachi' } : path === '/team/members' ? { members: [] } : { accounts: [] }));
    mount(<Settings />);
    await userEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('cashbook-theme')).toBe('dark');
    expect(localStorage.length).toBe(1);
  });
  it('password confirmation mismatch does not send an update', async () => {
    api.mockImplementation((path) => Promise.resolve(path === '/team/settings' ? { entryLockEnabled: false, entryLockStart: '20:00', entryLockEnd: '08:00', timezone: 'Asia/Karachi' } : path === '/team/members' ? { members: [] } : { accounts: [] }));
    mount(<Settings />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Current password'), 'Current password 123');
    await user.type(screen.getByLabelText('New password'), 'New password 123');
    await user.type(screen.getByLabelText('Confirm new password'), 'Different password 123');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(mocks.notify).toHaveBeenCalledWith('Your new passwords do not match.', 'error');
    expect(api.mock.calls.some(([path]) => path === '/auth/password')).toBe(false);
  });
  it('password update sends current and new passwords and accepts rotated session', async () => {
    const result = { user: mocks.user, csrfToken: 'new-csrf' };
    api.mockImplementation((path) => Promise.resolve(path === '/team/settings' ? { entryLockEnabled: false, entryLockStart: '20:00', entryLockEnd: '08:00', timezone: 'Asia/Karachi' } : path === '/team/members' ? { members: [] } : result));
    mount(<Settings />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Current password'), 'Current password 123');
    await user.type(screen.getByLabelText('New password'), 'New password 123');
    await user.type(screen.getByLabelText('Confirm new password'), 'New password 123');
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/auth/password', {
        method: 'POST',
        body: { currentPassword: 'Current password 123', newPassword: 'New password 123' },
      }),
    );
    expect(mocks.accept).toHaveBeenCalledWith(result);
  });
});
