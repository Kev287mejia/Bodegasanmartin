import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, KeyRound, Power } from 'lucide-react';
import { ROLES, ROLE_META, type Role } from '@sanmartin/shared';
import { api, ApiError } from '../../servicios';
import { useAuth } from '../../contextos/SesionContexto';
import { formatDateTime } from '../../utilidades/formato';
import { Modal, OctagonButton, PageHeader, StatusBadge } from '../../componentes/interfaz/Primitivos';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [resetUser, setResetUser] = useState<{ id: string; username: string } | null>(null);
  const [newPass, setNewPass] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    username: '',
    fullName: '',
    email: '',
    password: '',
    role: 'DESPACHADOR' as Role,
  });

  const { data } = useQuery({
    queryKey: ['users-overview'],
    queryFn: api.users.list,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['users-overview'] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.users.create(form);
      setForm({ username: '', fullName: '', email: '', password: '', role: 'DESPACHADOR' });
      setCreateOpen(false);
      setFeedback('Usuario creado correctamente.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Error al crear usuario.');
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    setError(null);
    try {
      await api.users.update(id, { isActive: !isActive });
      setFeedback(!isActive ? 'Usuario activado.' : 'Usuario suspendido.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar el usuario.');
    }
  };

  const handleRoleChange = async (id: string, role: Role) => {
    setError(null);
    try {
      await api.users.update(id, { role });
      setFeedback('Rol actualizado.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cambiar el rol.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setError(null);
    try {
      await api.users.resetPassword(resetUser.id, newPass);
      setNewPass('');
      setResetUser(null);
      setFeedback(`Contraseña actualizada para @${resetUser.username}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo actualizar la contraseña.');
    }
  };

  return (
    <div>
      <PageHeader
        title="Usuarios"
        actions={
          <OctagonButton variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="w-4 h-4" /> Nuevo Usuario
          </OctagonButton>
        }
      />

      {feedback && (
        <div className="mb-4 p-3 bg-[#F0FDF4] border-l-4 border-[#15803D] text-xs font-mono text-[#15803D]">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 bg-[#FEF2F2] border-l-4 border-[#E60000] text-xs font-mono text-[#B91C1C]">
          {error}
        </div>
      )}

      <section className="sm-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F6F2] text-[#69645C] border-b border-[#E6E2D9] text-xs font-semibold">
                <th className="px-5 py-3">Usuario</th>
                <th className="px-5 py-3">Rol</th>
                <th className="px-5 py-3">Estado</th>
                <th className="px-5 py-3">Último acceso</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] text-sm">
              {(data?.users ?? []).map((u) => {
                const isSelf = u.id === currentUser?.id;
                return (
                  <tr key={u.id} className="hover:bg-[#FAF9F6] transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-[#171614]">{u.fullName}</div>
                      <div className="text-xs text-[#69645C]">
                        @{u.username} {u.email ? `· ${u.email}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        disabled={isSelf}
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u.id, e.target.value as Role)}
                        className="px-2.5 py-1.5 sm-input bg-white text-xs disabled:opacity-50"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_META[r].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge tone={u.isActive ? 'green' : 'red'}>
                        {u.isActive ? 'Activo' : 'Suspendido'}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#69645C] tabular-nums">
                      {formatDateTime(u.lastLoginAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => setResetUser({ id: u.id, username: u.username })}
                        className="px-3 py-1.5 rounded-lg border border-[#E6E2D9] hover:border-[#171614] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer bg-white transition-colors"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Clave
                      </button>
                      {!isSelf && (
                        <button
                          onClick={() => void handleToggleActive(u.id, u.isActive)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            u.isActive
                              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#DC141A] hover:text-white'
                              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#047857] hover:text-white'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" /> {u.isActive ? 'Suspender' : 'Activar'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nuevo Usuario"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
                Usuario *
              </label>
              <input
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="despacho.turno2"
                className="w-full px-3 py-2 border border-[#0C0C0E] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
                Rol *
              </label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                className="w-full px-2.5 py-2 border border-[#0C0C0E] font-mono text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_META[r].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
              Nombre completo *
            </label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-[#0C0C0E] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
                Correo (opcional)
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-[#DCD9D0] text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
                Contraseña *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Mínimo 8 caracteres"
                className="w-full px-3 py-2 border border-[#0C0C0E] font-mono text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#DCD9D0]">
            <OctagonButton type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </OctagonButton>
            <OctagonButton type="submit">Crear Usuario</OctagonButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetUser)}
        onClose={() => setResetUser(null)}
        title={`Cambiar contraseña · @${resetUser?.username ?? ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-mono font-semibold uppercase mb-1">
              Nueva contraseña (mín. 8 caracteres)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              className="w-full px-3 py-2 border border-[#0C0C0E] font-mono text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <OctagonButton type="button" variant="ghost" onClick={() => setResetUser(null)}>
              Cancelar
            </OctagonButton>
            <OctagonButton type="submit">Guardar</OctagonButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
