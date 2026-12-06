import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  UserRound,
  LockKeyhole,
  Sun,
  Moon,
  Monitor,
  Download,
  Check,
  Smartphone,
  LogOut,
  ShieldCheck,
  Users,
  UserPlus,
  Clock,
  Pencil,
  Trash2,
  Power,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { usePwa } from '../context/PwaContext.jsx';
import { useOnline } from '../hooks/useOnline.js';
import { api } from '../services/api.js';
import { initials } from '../utils/format.js';
import { Button, Field, FormError, Dialog } from '../components/UI.jsx';
import { useToast } from '../components/Toast.jsx';
export default function Settings() {
  const { user, setUser, accept, logout } = useAuth(),
    { theme, setTheme } = useTheme(),
    pwa = usePwa(),
    online = useOnline(),
    notify = useToast(),
    client = useQueryClient();
  const [brotherForm, setBrotherForm] = useState({ name: '' });
  const [accountForm, setAccountForm] = useState({ name: '', email: '', password: '', role: 'admin' });
  const [editingBrother, setEditingBrother] = useState(null);
  const [editingBrotherName, setEditingBrotherName] = useState('');
  const [deletingBrother, setDeletingBrother] = useState(null);
  const [deletingUser, setDeletingUser] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [userEditForm, setUserEditForm] = useState({ name: '', email: '', role: 'admin', password: '' });
  const lockQuery = useQuery({ queryKey: ['workspace-settings', user.id], queryFn: ({ signal }) => api('/team/settings', { signal }), enabled: user.role !== 'cashier' });
  const [lockForm, setLockForm] = useState({ entryLockEnabled: false, entryLockStart: '20:00', entryLockEnd: '08:00' });
  useEffect(() => { if (lockQuery.data) setLockForm({ entryLockEnabled: lockQuery.data.entryLockEnabled, entryLockStart: lockQuery.data.entryLockStart, entryLockEnd: lockQuery.data.entryLockEnd }); }, [lockQuery.data]);
  const lockMutation = useMutation({ mutationFn: (data) => api('/team/settings', { method: 'PATCH', body: data }), onSuccess: (result) => { client.setQueryData(['workspace-settings', user.id], result); notify('Entry time restriction updated.'); } });
  const brothersQuery = useQuery({
    queryKey: ['team-members', user.id],
    queryFn: ({ signal }) => api('/team/members', { signal }),
    enabled: user.role !== 'cashier',
  });
  const brotherMutation = useMutation({
    mutationFn: (data) => api('/team/members', { method: 'POST', body: data }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-members'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['entries'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setBrotherForm({ name: '' });
      notify(`${result.member.name} added to the accounts list.`);
    },
  });
  const accountsQuery = useQuery({
    queryKey: ['team-accounts', user.id],
    queryFn: ({ signal }) => api('/team/accounts', { signal }),
    enabled: user.role !== 'cashier',
  });
  const updateBrotherMutation = useMutation({
    mutationFn: ({ id, name }) => api(`/team/members/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-members'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['entries'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setEditingBrother(null);
      notify(`${result.member.name} updated.`);
    },
  });
  const deleteBrotherMutation = useMutation({
    mutationFn: (id) => api(`/team/members/${id}`, { method: 'DELETE' }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-members'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['entries'] });
      client.invalidateQueries({ queryKey: ['trash'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setDeletingBrother(null);
      notify(`Account removed. ${result.preservedEntries ?? 0} historical transaction(s) kept.`);
    },
  });
  const accountMutation = useMutation({
    mutationFn: (data) => api('/team/accounts', { method: 'POST', body: data }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-accounts'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setAccountForm({ name: '', email: '', password: '', role: 'admin' });
      notify(result.account.linkedExistingAccount ? 'Existing login linked to this cashbook.' : `${result.account.role === 'cashier' ? 'Cashier' : 'Admin'} account created.`);
    },
  });
  const updateUserMutation = useMutation({
    mutationFn: ({ id, data }) => api(`/team/accounts/${id}`, { method: 'PATCH', body: data }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-accounts'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setEditingUser(null);
      setUserEditForm({ name: '', email: '', role: 'admin', password: '' });
      notify(result.account ? 'Login account updated. If its password or role changed, it must sign in again.' : 'Login account updated.');
    },
  });
  const statusUserMutation = useMutation({
    mutationFn: ({ id, isActive }) => api(`/team/accounts/${id}/status`, { method: 'PATCH', body: { isActive } }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ['team-accounts'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      notify(`${result.account.name} ${result.account.isActive ? 'enabled' : 'disabled'}.`);
    },
  });
  const deleteUserMutation = useMutation({
    mutationFn: (id) => api(`/team/accounts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['team-accounts'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      setDeletingUser(null);
      notify('Login account permanently deleted. Its ledger entries were preserved.');
    },
  });
  const [profile, setProfile] = useState({ name: user.name, timezone: user.timezone }),
    [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' }),
    [confirmation, setConfirmation] = useState(null),
    [signingOut, setSigningOut] = useState(false),
    [showInstall, setShowInstall] = useState(false);
  const profileMutation = useMutation({
    mutationFn: (data) => api('/auth/profile', { method: 'PATCH', body: data }),
    onSuccess: (result) => {
      setUser(result.user);
      client.invalidateQueries({ queryKey: ['workspace-settings'] });
      notify('Your profile has been updated.');
    },
  });
  const passwordMutation = useMutation({
    mutationFn: (data) => api('/auth/password', { method: 'POST', body: data }),
    onSuccess: (result) => {
      accept(result);
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      notify('Password updated. All other sessions were signed out.');
    },
  });
  const updatePassword = (event) => {
    event.preventDefault();
    if (passwords.newPassword !== passwords.confirm) {
      notify('Your new passwords do not match.', 'error');
      return;
    }
    passwordMutation.mutate({
      currentPassword: passwords.currentPassword,
      newPassword: passwords.newPassword,
    });
  };
  const signOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setSigningOut(false);
      setConfirmation(null);
    }
  };
  return (
    <div className="page settings-page">
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
        </div>
        <span className="settings-user-avatar">{initials(user.name)}</span>
      </div>
      <nav className="settings-tools-nav" aria-label="Settings tools">
        <Link to="/activity" className="settings-tool-link">
          <Activity size={17} />
          <span>Activity logs</span>
          <ArrowUpRight size={14} />
        </Link>
        {user.role !== 'cashier' && (
          <Link to="/trash" className="settings-tool-link">
            <Trash2 size={17} />
            <span>Trash</span>
            <ArrowUpRight size={14} />
          </Link>
        )}
      </nav>
      {user.role !== 'cashier' && (
        <section className="panel team-admin-panel">
          <div className="setting-section-heading">
            <span className="setting-icon"><Users size={21} /></span>
            <div><h2>Accounts</h2><p>Add each account once. Saved names will appear in every cash entry.</p></div>
          </div>
          <form className="admin-create-form account-create-form" onSubmit={(event) => { event.preventDefault(); brotherMutation.mutate(brotherForm); }}>
            <FormError error={brotherMutation.error} />
            <Field label="Account name"><input value={brotherForm.name} onChange={(event) => setBrotherForm({ name: event.target.value })} minLength={2} maxLength={80} required placeholder="Enter account name" /></Field>
            <div className="setting-form-footer"><Button loading={brotherMutation.isPending} disabled={!online}><UserPlus size={17} /> Add account</Button></div>
          </form>
          <div className="team-member-list">
            <h3>Saved accounts</h3>
            {brothersQuery.isPending ? <div className="team-loading"><span /><span /><span /></div> : brothersQuery.isError ? <p className="field-error">{brothersQuery.error.message}</p> : brothersQuery.data.members.length ? brothersQuery.data.members.map((member) => <div className="team-member-row" key={member.id}><span className="avatar">{initials(member.name)}</span><span><strong>{member.name}</strong><small>{member.active === false ? 'Archived account · historical entries kept' : 'Ledger account'}</small></span><span className={`role-pill ${member.active === false ? '' : 'admin'}`}>{member.active === false ? 'Archived' : 'Account'}</span><span className="team-row-actions">{member.active !== false && <button type="button" className="icon-button bordered" aria-label={`Edit ${member.name}`} onClick={() => { setEditingBrother(member); setEditingBrotherName(member.name); }}><Pencil size={15} /></button>}<button type="button" className="icon-button bordered delete-action" aria-label={`Permanently delete ${member.name}`} onClick={() => { setDeletingBrother(member); deleteBrotherMutation.reset(); }}><Trash2 size={15} /></button></span></div>) : <p className="muted">No accounts added yet.</p>}
          </div>
        </section>
      )}
      {user.role !== 'cashier' && (
        <section className="panel team-admin-panel">
          <div className="setting-section-heading">
            <span className="setting-icon"><ShieldCheck size={21} /></span>
            <div><h2>Login accounts</h2><p>{user.role === 'super_admin' ? 'Create and manage Admin and Cashier logins. Super Admin remains a single account.' : 'Enable or disable Cashier logins when staff access needs to change.'}</p></div>
          </div>
          {user.role === 'super_admin' && (
            <form className="admin-create-form" onSubmit={(event) => { event.preventDefault(); accountMutation.mutate({ ...accountForm, password: accountForm.password || undefined }); }}>
              <FormError error={accountMutation.error} />
              <Field label="Account holder name"><input value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} minLength={2} maxLength={80} required placeholder="Full name" /></Field>
              <Field label="Email address"><input type="email" value={accountForm.email} onChange={(event) => setAccountForm({ ...accountForm, email: event.target.value })} required placeholder="account@example.com" /></Field>
              <Field label="Password" ><input type="password" value={accountForm.password} onChange={(event) => setAccountForm({ ...accountForm, password: event.target.value })} minLength={6} maxLength={128} autoComplete="new-password" placeholder="New account password" /></Field>
              <Field label="Role"><select value={accountForm.role} onChange={(event) => setAccountForm({ ...accountForm, role: event.target.value })}><option value="admin">Admin</option><option value="cashier">Cashier</option></select></Field>
              <div className="setting-form-footer"><Button loading={accountMutation.isPending} disabled={!online}><UserPlus size={17} /> Create account</Button></div>
            </form>
          )}
          <div className="team-member-list">
            <h3>Current accounts</h3>
            <FormError error={statusUserMutation.error || deleteUserMutation.error} />
            {accountsQuery.isPending ? <div className="team-loading"><span /><span /><span /></div> : accountsQuery.isError ? <p className="field-error">{accountsQuery.error.message}</p> : (accountsQuery.data?.accounts || []).map((account) => <div className="team-member-row" key={account.id}>
              <span className="avatar">{initials(account.name)}</span>
              <span><strong>{account.name}</strong><small>{account.email} · {account.isActive === false ? 'Disabled' : 'Active'}</small></span>
              <span className={`role-pill ${account.role}`}>{account.role === 'super_admin' ? 'Super Admin' : account.role === 'cashier' ? 'Cashier' : 'Admin'}</span>
              {account.role !== 'super_admin' && <span className="team-row-actions">
                {(user.role === 'super_admin' || account.role === 'cashier') && <button type="button" className={`icon-button bordered account-status-button ${account.isActive === false ? 'restore-action' : ''}`} aria-label={`${account.isActive === false ? 'Enable' : 'Disable'} ${account.name}`} title={account.isActive === false ? 'Enable account' : 'Disable account'} disabled={statusUserMutation.isPending} onClick={() => statusUserMutation.mutate({ id: account.id, isActive: account.isActive === false })}><Power size={15} /> <span>{account.isActive === false ? 'Enable' : 'Disable'}</span></button>}
                {user.role === 'super_admin' && <>
                  <button type="button" className="icon-button bordered" aria-label={`Edit ${account.name}`} onClick={() => { setEditingUser(account); setUserEditForm({ name: account.name, email: account.email, role: account.role, password: '' }); }}><Pencil size={15} /></button>
                  <button type="button" className="icon-button bordered delete-action" aria-label={`Delete ${account.name}`} title="Delete login account" onClick={() => { setDeletingUser(account); deleteUserMutation.reset(); }}><Trash2 size={15} /></button>
                </>}
              </span>}
            </div>)}
          </div>
        </section>
      )}
      {user.role !== 'cashier' && (
        <section className="panel settings-card time-lock-panel">
          <div className="setting-section-heading">
            <span className="setting-icon"><Clock size={21} /></span>
            <div><h2>Daily entry hours</h2><p>Automatically stop new cash entries during the hours you choose.</p></div>
          </div>
          <form className="form-stack" onSubmit={(event) => { event.preventDefault(); lockMutation.mutate(lockForm); }}>
            <FormError error={lockQuery.error || lockMutation.error} />
            <label className="toggle-setting"><input type="checkbox" checked={lockForm.entryLockEnabled} onChange={(event) => setLockForm({ ...lockForm, entryLockEnabled: event.target.checked })} /><span><strong>Enable entry time restriction</strong><small>When enabled, cash-in and cash-out submissions are blocked outside the allowed hours.</small></span></label>
            <div className="form-grid time-lock-fields">
              <Field label="Lock entries from"><input type="time" value={lockForm.entryLockStart} onChange={(event) => setLockForm({ ...lockForm, entryLockStart: event.target.value })} required /></Field>
              <Field label="Allow entries again at"><input type="time" value={lockForm.entryLockEnd} onChange={(event) => setLockForm({ ...lockForm, entryLockEnd: event.target.value })} required /></Field>
            </div>
            <p className="setting-description">Example: 8:00 PM to 8:00 AM. The restriction is enforced by the server using {lockQuery.data?.timezone || user.timezone} time.</p>
            <div className="setting-form-footer"><Button loading={lockMutation.isPending} disabled={!online || lockQuery.isPending}><Check size={17} /> Save entry hours</Button></div>
          </form>
        </section>
      )}
      <div className="settings-grid">
        {user.role !== 'cashier' && (
        <section className="panel settings-card">
          <div className="setting-section-heading">
            <span className="setting-icon">
              <UserRound size={21} />
            </span>
            <div>
              <h2>Personal details</h2>
              <p>Update your account details.</p>
            </div>
          </div>
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              profileMutation.mutate(profile);
            }}
          >
            <FormError error={profileMutation.error} />
            <Field label="Full name">
              <input
                value={profile.name}
                autoComplete="name"
                minLength={2}
                maxLength={80}
                required
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              />
            </Field>
            <Field label="Email address" hint="This is your sign-in address.">
              <input value={user.email} readOnly disabled type="email" />
            </Field>
            <div className="form-grid">
              <Field label="Currency" hint="Fixed for this ledger.">
                <input value={user.currency} readOnly disabled />
              </Field>
              <Field label="Timezone">
                <select
                  value={profile.timezone}
                  onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}
                >
                  {[
                    'Asia/Karachi',
                    'Asia/Dubai',
                    'Asia/Kolkata',
                    'Europe/London',
                    'America/New_York',
                    'UTC',
                  ].map((zone) => (
                    <option key={zone}>{zone}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="setting-form-footer">
              <Button loading={profileMutation.isPending} disabled={!online}>
                <Check size={17} /> Save profile
              </Button>
            </div>
          </form>
        </section>
        )}
        {user.role !== 'cashier' && (
        <section className="panel settings-card">
          <div className="setting-section-heading">
            <span className="setting-icon">
              <LockKeyhole size={21} />
            </span>
            <div>
              <h2>Password & security</h2>
              <p>Manage your sign-in security.</p>
            </div>
          </div>
          <form className="form-stack" onSubmit={updatePassword}>
            <FormError error={passwordMutation.error} />
            <Field label="Current password">
              <input
                type="password"
                value={passwords.currentPassword}
                autoComplete="current-password"
                required
                maxLength={128}
                onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
              />
            </Field>
            <Field
              label="New password"
              hint="Use at least 6 characters."
            >
              <input
                type="password"
                value={passwords.newPassword}
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={128}
                onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
              />
            </Field>
            <Field label="Confirm new password">
              <input
                type="password"
                value={passwords.confirm}
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={128}
                onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
              />
            </Field>
            <div className="security-note">
              <ShieldCheck size={16} />
              <span>Changing your password signs out all other sessions. Sessions expire after 365 days.</span>
            </div>
            <div className="setting-form-footer">
              <Button variant="secondary" loading={passwordMutation.isPending} disabled={!online}>
                Update password
              </Button>
            </div>
          </form>
        </section>
        )}
        <section className="panel settings-card">
          <div className="setting-section-heading">
            <span className="setting-icon">
              <Sun size={21} />
            </span>
            <div>
              <h2>Appearance</h2>
              <p>Choose the display theme.</p>
            </div>
          </div>
          <div className="theme-options">
            {[
              ['light', 'Light', Sun],
              ['dark', 'Dark', Moon],
              ['system', 'System', Monitor],
            ].map(([value, label, Icon]) => (
              <button
                key={value}
                onClick={() => setTheme(value)}
                className={`theme-option ${theme === value ? 'selected' : ''}`}
                aria-pressed={theme === value}
              >
                <div className={`theme-preview ${value}`}>
                  <span />
                  <div>
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <span>
                  <Icon size={16} />
                  {label}
                  {theme === value && <Check size={16} />}
                </span>
              </button>
            ))}
          </div>
          <p className="setting-description">System follows your device’s appearance setting.</p>
        </section>
        <section className="panel settings-card install-card">
          <div className="setting-section-heading">
            <span className="setting-icon">
              <Smartphone size={21} />
            </span>
            <div>
              <h2>Cashbook, one tap away</h2>
              <p>Install Cashbook on this device.</p>
            </div>
          </div>
          <p>
            Add Cashbook to your home screen for quick access on your phone or computer.
          </p>
          <div className="install-benefits">
            <span>
              <Check size={15} /> Full-screen workspace
            </span>
            <span>
              <Check size={15} /> Quick home-screen access
            </span>
          </div>
          <Button
            variant="secondary"
            disabled={pwa.installed}
            onClick={async () => {
              if (!(await pwa.install())) setShowInstall(true);
            }}
          >
            {pwa.installed ? <Check size={17} /> : <Download size={17} />}{' '}
            {pwa.installed ? 'App installed' : 'Install Cashbook'}
          </Button>
          <small className="muted">
            An internet connection is required to view and save entries.
          </small>
        </section>
      </div>
      <section className="panel session-panel">
        <div>
          <h2>Account sessions</h2>
          <p>Sign out from this device.</p>
        </div>
        <div className="heading-actions">
          <Button variant="secondary" onClick={() => setConfirmation('this')}>
            <LogOut size={17} /> Sign out
          </Button>
        </div>
      </section>
      <Dialog
        open={!!editingBrother}
        onClose={() => !updateBrotherMutation.isPending && setEditingBrother(null)}
        title="Edit account"
        description="Change the ledger account name. Existing transactions will use the updated name."
      >
        <form className="form-stack" onSubmit={(event) => { event.preventDefault(); updateBrotherMutation.mutate({ id: editingBrother.id, name: editingBrotherName }); }}>
          <FormError error={updateBrotherMutation.error} />
          <Field label="Account name"><input value={editingBrotherName} onChange={(event) => setEditingBrotherName(event.target.value)} minLength={2} maxLength={80} required /></Field>
          <div className="dialog-footer">
            <Button type="button" variant="secondary" onClick={() => setEditingBrother(null)} disabled={updateBrotherMutation.isPending}>Cancel</Button>
            <Button loading={updateBrotherMutation.isPending} disabled={!online}>Save changes</Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={!!deletingBrother}
        onClose={() => !deleteBrotherMutation.isPending && setDeletingBrother(null)}
        title="Delete this account?"
        description={deletingBrother ? `${deletingBrother.name} will be removed from the active accounts list. All existing transactions, receipts and reports will be preserved under this account's historical name.` : ''}
      >
        <div className="form-stack">
          <FormError error={deleteBrotherMutation.error} />
        </div>
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={() => setDeletingBrother(null)} disabled={deleteBrotherMutation.isPending}>Cancel</Button>
          <Button variant="danger" loading={deleteBrotherMutation.isPending} disabled={!online} onClick={() => deleteBrotherMutation.mutate(deletingBrother.id)}>Delete account</Button>
        </div>
      </Dialog>
      <Dialog
        open={!!editingUser}
        onClose={() => !updateUserMutation.isPending && setEditingUser(null)}
        title="Edit login account"
        description="Update the user's name, email, role or set a new password."
      >
        <form className="form-stack" onSubmit={(event) => { event.preventDefault(); updateUserMutation.mutate({ id: editingUser.id, data: { name: userEditForm.name, email: userEditForm.email, role: userEditForm.role, ...(userEditForm.password ? { password: userEditForm.password } : {}) } }); }}>
          <FormError error={updateUserMutation.error} />
          <Field label="Full name"><input value={userEditForm.name} onChange={(event) => setUserEditForm({ ...userEditForm, name: event.target.value })} minLength={2} maxLength={80} required /></Field>
          <Field label="Email address"><input type="email" value={userEditForm.email} onChange={(event) => setUserEditForm({ ...userEditForm, email: event.target.value })} required /></Field>
          <Field label="Role"><select value={userEditForm.role} onChange={(event) => setUserEditForm({ ...userEditForm, role: event.target.value })}><option value="admin">Admin</option><option value="cashier">Cashier</option></select></Field>
          <Field label="New password" hint="Leave blank to keep the current password. Setting a new password signs out this user on all devices."><input type="password" value={userEditForm.password} onChange={(event) => setUserEditForm({ ...userEditForm, password: event.target.value })} minLength={6} maxLength={128} autoComplete="new-password" placeholder="Enter a new password" /></Field>
          <div className="dialog-footer">
            <Button type="button" variant="secondary" onClick={() => setEditingUser(null)} disabled={updateUserMutation.isPending}>Cancel</Button>
            <Button loading={updateUserMutation.isPending} disabled={!online}>Save changes</Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={!!deletingUser}
        onClose={() => !deleteUserMutation.isPending && setDeletingUser(null)}
        title="Permanently delete this login account?"
        description={deletingUser ? `${deletingUser.name} will no longer be able to sign in. Their existing ledger entries will remain attached to their saved account.` : ''}
      >
        <div className="form-stack">
          <FormError error={deleteUserMutation.error} />
          <div className="form-error trash-warning" role="note"><Trash2 size={18} /><span>This login account cannot be recovered after deletion.</span></div>
          <div className="dialog-footer">
            <Button type="button" variant="secondary" onClick={() => setDeletingUser(null)} disabled={deleteUserMutation.isPending}>Cancel</Button>
            <Button variant="danger" loading={deleteUserMutation.isPending} disabled={!online} onClick={() => deleteUserMutation.mutate(deletingUser.id)}>Delete permanently</Button>
          </div>
        </div>
      </Dialog>
      <Dialog
        open={!!confirmation}
        onClose={() => !signingOut && setConfirmation(null)}
        title="Sign out of Cashbook?"
        description="Your saved entries will be here when you return."
      >
        <div className="dialog-footer">
          <Button variant="secondary" disabled={signingOut} onClick={() => setConfirmation(null)}>
            Stay here
          </Button>
          <Button loading={signingOut} onClick={signOut}>
            Sign out
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={showInstall}
        onClose={() => setShowInstall(false)}
        title="Install Cashbook"
        description="Open the deployed HTTPS site in your regular browser."
      >
        <div className="install-instructions">
          <p>
            <strong>Android / Chrome:</strong> Open the browser menu and choose “Install app” or
            “Add to Home screen”.
          </p>
          <p>
            <strong>iPhone / Safari:</strong> Tap Share, then “Add to Home Screen”.
          </p>
          <p>
            <strong>Desktop:</strong> Use the install icon in the browser’s address bar, or its Apps
            menu.
          </p>
          <p className="muted">
            The install option depends on your browser and becomes available on HTTPS or localhost.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
