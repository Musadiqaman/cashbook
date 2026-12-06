import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
export function useMembers(includeDeleted = false) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['team-members', user.id, includeDeleted],
    queryFn: ({ signal }) => api(`/team/members${includeDeleted ? '?includeDeleted=true' : ''}`, { signal }),
    staleTime: 60000,
  });
}
export function MemberSelect({ value = '', onChange, label = 'Account', className = '', allowAll = true, required = false, stacked = false, includeArchived = false, includeDeleted = false }) {
  const query = useMembers(includeDeleted);
  const members = (query.data?.members || []).filter((member) => {
    if (member.deleted) return includeDeleted && String(member.id) === String(value);
    return includeArchived || member.active !== false;
  });
  return (
    <label className={`member-select ${stacked ? 'stacked-member-select' : ''} ${className}`}>
      {label && <span>{label}</span>}
      <select value={value} onChange={(event) => onChange(event.target.value)} disabled={query.isPending} required={required}>
        {allowAll && <option value="">All accounts</option>}
        {!allowAll && <option value="">Select an account</option>}
         {members.map((member) => <option key={member.id} value={member.id}>{member.name}{member.deleted ? ' (Deleted · history kept)' : member.active === false ? ' (Archived)' : ''}</option>)}
      </select>
    </label>
  );
}
