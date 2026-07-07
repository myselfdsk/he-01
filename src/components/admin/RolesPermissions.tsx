import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, doc, setDoc, deleteDoc, query, orderBy } from 'firebase/firestore';
import { db } from '../../firebase';
import { Role, RolePermissions, PermissionAction } from '../../types';
import { Plus, Trash2, Shield, Check, X, Info, Lock } from 'lucide-react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';

const COLLECTIONS = [
  'tournaments', 'games', 'organizations', 'users', 'payments', 
  'announcements', 'content', 'disputes', 'logs', 'admin'
];

const ACTIONS: PermissionAction[] = ['read', 'create', 'update', 'delete'];

const RolesPermissions: React.FC = () => {
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleForm, setRoleForm] = useState<Partial<Role>>({
    name: '',
    description: '',
    permissions: {},
    badgeUrl: '',
    priority: 0,
    isDefault: false
  });

  useEffect(() => {
    const q = query(collection(db, 'roles'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const rolesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Role));
      setRoles(rolesData);
      setLoading(false);
      
      // Seed default roles if none exist or if super_admin is missing
      if (rolesData.length === 0 || !rolesData.find(r => r.id === 'super_admin')) {
        seedDefaultRoles();
      }
    });

    return () => unsubscribe();
  }, []);

  const seedDefaultRoles = async () => {
    const playerRole: Role = {
      id: 'player',
      name: 'Player',
      description: 'Default role for all new users. Read-only access to public content.',
      isDefault: true,
      permissions: {
        tournaments: ['read'],
        games: ['read'],
        organizations: ['read'],
        leaderboard: ['read']
      },
      createdAt: new Date().toISOString()
    };

    const superAdminRole: Role = {
      id: 'super_admin',
      name: 'Super Admin',
      description: 'Full access to all platform features and administrative tools.',
      isDefault: false,
      permissions: {
        tournaments: ['read', 'create', 'update', 'delete'],
        games: ['read', 'create', 'update', 'delete'],
        organizations: ['read', 'create', 'update', 'delete'],
        users: ['read', 'create', 'update', 'delete'],
        payments: ['read', 'create', 'update', 'delete'],
        announcements: ['read', 'create', 'update', 'delete'],
        content: ['read', 'create', 'update', 'delete'],
        disputes: ['read', 'create', 'update', 'delete'],
        logs: ['read', 'create', 'update', 'delete'],
        admin: ['read', 'create', 'update', 'delete'],
        roles: ['read', 'create', 'update', 'delete'],
        settings: ['read', 'create', 'update', 'delete']
      },
      createdAt: new Date().toISOString()
    };

    await setDoc(doc(db, 'roles', 'player'), playerRole);
    await setDoc(doc(db, 'roles', 'super_admin'), superAdminRole);
  };

  const handleTogglePermission = (collectionName: string, action: PermissionAction) => {
    const currentPermissions = { ...(roleForm.permissions || {}) };
    const collectionPermissions = [...(currentPermissions[collectionName] || [])];

    if (collectionPermissions.includes(action)) {
      currentPermissions[collectionName] = collectionPermissions.filter(a => a !== action);
    } else {
      currentPermissions[collectionName] = [...collectionPermissions, action];
    }

    // Remove collection key if no permissions left
    if (currentPermissions[collectionName].length === 0) {
      delete currentPermissions[collectionName];
    }

    setRoleForm({ ...roleForm, permissions: currentPermissions });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleForm.name) return toast.error('Role name is required');

    const loadingToast = toast.loading(editingRole ? 'Updating role...' : 'Creating role...');
    try {
      const roleId = editingRole?.id || roleForm.name.toLowerCase().replace(/\s+/g, '_');
      const finalRole: Role = {
        id: roleId,
        name: roleForm.name,
        description: roleForm.description || '',
        permissions: roleForm.permissions || {},
        badgeUrl: roleForm.badgeUrl || '',
        priority: Number(roleForm.priority) || 0,
        isDefault: roleForm.isDefault || false,
        createdAt: editingRole?.createdAt || new Date().toISOString()
      };

      // If this is set as default, unset others
      if (finalRole.isDefault) {
        const otherDefaults = roles.filter(r => r.isDefault && r.id !== roleId);
        for (const r of otherDefaults) {
          await setDoc(doc(db, 'roles', r.id), { ...r, isDefault: false });
        }
      }

      await setDoc(doc(db, 'roles', roleId), finalRole);
      toast.success(editingRole ? 'Role updated!' : 'Role created!', { id: loadingToast });
      setIsModalOpen(false);
      setEditingRole(null);
      setRoleForm({ name: '', description: '', permissions: {}, badgeUrl: '', priority: 0, isDefault: false });
    } catch (error) {
      console.error("Role save error:", error);
      toast.error('Failed to save role', { id: loadingToast });
    }
  };

  const handleDelete = async (roleId: string) => {
    if (roleId === 'player') return toast.error('Cannot delete the default player role');
    if (!window.confirm('Are you sure you want to delete this role?')) return;

    const loadingToast = toast.loading('Deleting role...');
    try {
      await deleteDoc(doc(db, 'roles', roleId));
      toast.success('Role deleted!', { id: loadingToast });
    } catch (error) {
      console.error("Role delete error:", error);
      toast.error('Failed to delete role', { id: loadingToast });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h2 className="text-2xl font-black tracking-tighter">Roles & Permissions</h2>
          <p className="text-xs text-white/40 font-medium uppercase tracking-widest">Manage access control for the entire platform</p>
        </div>
        <button 
          onClick={() => {
            setEditingRole(null);
            setRoleForm({ name: '', description: '', permissions: {}, badgeUrl: '', priority: 0, isDefault: false });
            setIsModalOpen(true);
          }}
          className="flex items-center gap-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all"
        >
          <Plus className="w-4 h-4" />
          Create Role
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {roles.map((role) => (
          <motion.div 
            key={role.id}
            layoutId={role.id}
            className="p-6 bg-white/5 border border-white/10 rounded-3xl space-y-4 relative group"
          >
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {role.badgeUrl ? (
                    <img src={role.badgeUrl} alt={role.name} className="w-6 h-6 object-contain" referrerPolicy="no-referrer" />
                  ) : (
                    <Shield className="w-5 h-5 text-emerald-500" />
                  )}
                  <h3 className="text-lg font-bold uppercase tracking-tight">{role.name}</h3>
                  {role.isDefault && (
                    <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-500 text-[8px] font-black rounded uppercase tracking-widest">Default</span>
                  )}
                </div>
                <p className="text-xs text-white/40 line-clamp-2">{role.description}</p>
              </div>
              <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button 
                  onClick={() => {
                    setEditingRole(role);
                    setRoleForm(role);
                    setIsModalOpen(true);
                  }}
                  className="p-2 hover:bg-white/10 rounded-lg text-white/40 hover:text-white transition-all"
                >
                  <Lock className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => handleDelete(role.id)}
                  className="p-2 hover:bg-red-500/10 rounded-lg text-white/40 hover:text-red-400 transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-[10px] font-black text-white/20 uppercase tracking-widest">Permissions Summary</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(role.permissions).map(([col, acts]) => (
                  <div key={col} className="px-2 py-1 bg-white/5 rounded-lg border border-white/5 flex items-center gap-2">
                    <span className="text-[10px] font-bold text-white/60 capitalize">{col}</span>
                    <div className="flex gap-1">
                      {acts.map(a => (
                        <span key={a} className="w-1.5 h-1.5 rounded-full bg-emerald-500" title={a} />
                      ))}
                    </div>
                  </div>
                ))}
                {Object.keys(role.permissions).length === 0 && (
                  <p className="text-[10px] text-white/20 italic">No permissions assigned</p>
                )}
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Role Editor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            onClick={() => setIsModalOpen(false)} 
            className="absolute inset-0 bg-black/90 backdrop-blur-md" 
          />
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }} 
            animate={{ opacity: 1, scale: 1, y: 0 }} 
            exit={{ opacity: 0, scale: 0.9, y: 20 }} 
            className="relative w-full max-w-4xl bg-[#0a0a0a] border border-white/10 rounded-[40px] overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="p-8 border-b border-white/5 flex items-center justify-between bg-white/5">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center">
                  <Shield className="w-6 h-6 text-black" />
                </div>
                <div>
                  <h2 className="text-2xl font-black uppercase tracking-tight">{editingRole ? 'Edit Role' : 'Create New Role'}</h2>
                  <p className="text-xs text-white/40 font-medium uppercase tracking-widest">Configure collection-level access</p>
                </div>
              </div>
              <button onClick={() => setIsModalOpen(false)} className="p-3 hover:bg-white/5 rounded-2xl transition-all">
                <X className="w-6 h-6 text-white/40" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-8 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Role Name</label>
                    <input 
                      required 
                      type="text" 
                      value={roleForm.name} 
                      onChange={e => setRoleForm({...roleForm, name: e.target.value})} 
                      placeholder="e.g. Moderator"
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-all" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Badge URL (Optional)</label>
                    <div className="flex gap-4">
                      <input 
                        type="text" 
                        value={roleForm.badgeUrl} 
                        onChange={e => setRoleForm({...roleForm, badgeUrl: e.target.value})} 
                        placeholder="https://example.com/badge.png"
                        className="flex-1 bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-all" 
                      />
                      {roleForm.badgeUrl && (
                        <div className="w-14 h-14 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-center overflow-hidden">
                          <img src={roleForm.badgeUrl} alt="Preview" className="w-10 h-10 object-contain" referrerPolicy="no-referrer" />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Display Priority (Higher = First)</label>
                    <input 
                      type="number" 
                      value={roleForm.priority} 
                      onChange={e => setRoleForm({...roleForm, priority: parseInt(e.target.value) || 0})} 
                      placeholder="0"
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 transition-all" 
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Description</label>
                    <textarea 
                      value={roleForm.description} 
                      onChange={e => setRoleForm({...roleForm, description: e.target.value})} 
                      placeholder="What can this role do?"
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 focus:outline-none focus:border-emerald-500/50 h-32 resize-none transition-all" 
                    />
                  </div>
                  <div className="flex items-center gap-4 p-4 bg-white/5 rounded-2xl border border-white/5">
                    <input 
                      type="checkbox" 
                      id="isDefault"
                      checked={roleForm.isDefault} 
                      onChange={e => setRoleForm({...roleForm, isDefault: e.target.checked})} 
                      className="w-5 h-5 rounded border-white/10 bg-white/5 text-emerald-500 focus:ring-emerald-500/50" 
                    />
                    <label htmlFor="isDefault" className="text-sm font-bold uppercase tracking-tight cursor-pointer">Set as Default Role</label>
                    <Info className="w-4 h-4 text-white/20 ml-auto" />
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Permissions Matrix</label>
                  <div className="space-y-2">
                    {COLLECTIONS.map((col) => (
                      <div key={col} className="p-4 bg-white/5 rounded-2xl border border-white/5 flex items-center justify-between group hover:bg-white/10 transition-all">
                        <span className="text-sm font-bold uppercase tracking-tight text-white/60 group-hover:text-white">{col}</span>
                        <div className="flex gap-2">
                          {ACTIONS.map((action) => {
                            const isActive = roleForm.permissions?.[col]?.includes(action);
                            return (
                              <button
                                key={action}
                                type="button"
                                onClick={() => handleTogglePermission(col, action)}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all border ${
                                  isActive 
                                    ? 'bg-emerald-500 border-emerald-500 text-black' 
                                    : 'bg-white/5 border-white/10 text-white/20 hover:text-white/60 hover:border-white/20'
                                }`}
                              >
                                {action}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </form>

            <div className="p-8 border-t border-white/5 bg-white/5 flex gap-4">
              <button 
                type="button" 
                onClick={() => setIsModalOpen(false)} 
                className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl text-xs font-black uppercase tracking-widest border border-white/10 transition-all"
              >
                Discard Changes
              </button>
              <button 
                onClick={handleSubmit}
                className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-400 text-black rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
              >
                {editingRole ? 'Update Role' : 'Create Role'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default RolesPermissions;
