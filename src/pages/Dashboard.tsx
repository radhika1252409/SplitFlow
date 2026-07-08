import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { getUserGroups, joinGroupWithInviteCode, type Group } from '../services/group';
import { supabase } from '../lib/supabase';
import {
  LogOut,
  Activity,
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  Wallet,
  Users,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';

export const Dashboard: React.FC = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [groupsError, setGroupsError] = useState<string | null>(null);

  // Financial aggregates state
  const [netBalance, setNetBalance] = useState(0);
  const [youAreOwed, setYouAreOwed] = useState(0);
  const [youOwe, setYouOwe] = useState(0);
  const [loadingStats, setLoadingStats] = useState(true);

  // Invite Code State
  const [inviteCode, setInviteCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinSuccess, setJoinSuccess] = useState(false);

  useEffect(() => {
    const fetchGroupsAndBalances = async () => {
      if (!user) return;
      setLoadingGroups(true);
      setLoadingStats(true);
      try {
        // 1. Fetch group listings
        const { groups: fetchedGroups, error } = await getUserGroups(user.id);
        if (error) {
          setGroupsError(error.message || 'Failed to fetch groups');
        } else {
          setGroups(fetchedGroups || []);
        }

        // 2. Fetch balances from view
        const { data: balanceData, error: balanceError } = await supabase
          .from('v_user_group_balances')
          .select('net_balance')
          .eq('profile_id', user.id);

        if (balanceError) {
          console.error('Error fetching user balances:', balanceError);
        } else {
          let totalNet = 0;
          let totalOwed = 0;
          let totalOwe = 0;

          (balanceData || []).forEach((row: any) => {
            const bal = Number(row.net_balance);
            totalNet += bal;
            if (bal > 0) {
              totalOwed += bal;
            } else if (bal < 0) {
              totalOwe += Math.abs(bal);
            }
          });

          setNetBalance(totalNet);
          setYouAreOwed(totalOwed);
          setYouOwe(totalOwe);
        }
      } catch (err: any) {
        setGroupsError(err.message || 'An error occurred while loading dashboard data');
      } finally {
        setLoadingGroups(false);
        setLoadingStats(false);
      }
    };

    fetchGroupsAndBalances();
  }, [user]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      navigate('/login');
    } catch (err) {
      console.error('Error signing out:', err);
    } finally {
      setLoggingOut(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) {
      setJoinError('Please enter an invite code');
      return;
    }
    if (!user) return;

    setJoinError(null);
    setJoining(true);
    try {
      const { group, error } = await joinGroupWithInviteCode(inviteCode.trim(), user.id);
      if (error) {
        setJoinError(error.message || 'Failed to join group');
      } else if (group) {
        setJoinSuccess(true);
        setTimeout(() => {
          navigate(`/groups/${group.id}`);
        }, 1200);
      }
    } catch (err: any) {
      setJoinError(err.message || 'An unexpected error occurred');
    } finally {
      setJoining(false);
    }
  };

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Member';

  // Bind to real DB aggregates
  const stats = [
    {
      title: 'Net Balance',
      amount: loadingStats ? '...' : `₹${netBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      type: netBalance > 0.009 ? 'positive' : netBalance < -0.009 ? 'negative' : 'neutral',
      icon: Wallet,
      desc: 'All groups combined',
    },
    {
      title: 'You are owed',
      amount: loadingStats ? '...' : `₹${youAreOwed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      type: 'positive',
      icon: ArrowDownLeft,
      desc: 'From outstanding splits',
    },
    {
      title: 'You owe',
      amount: loadingStats ? '...' : `₹${youOwe.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      type: 'negative',
      icon: ArrowUpRight,
      desc: 'To other members',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col relative overflow-hidden">
      {/* Decorative Blur Backgrounds */}
      <div className="absolute top-[-30%] right-[-10%] w-[60rem] h-[60rem] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-30%] left-[-10%] w-[60rem] h-[60rem] rounded-full bg-teal-500/5 blur-[120px] pointer-events-none" />

      {/* Glass Header */}
      <nav className="glass-panel border-b border-slate-800/80 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-brand-500 to-teal-400 flex items-center justify-center shadow-lg shadow-brand-500/25">
                <Activity className="h-5.5 w-5.5 text-slate-950 stroke-[2.5]" />
              </div>
              <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-300 bg-clip-text text-transparent">
                SplitFlow
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden sm:flex flex-col text-right">
                <span className="text-xs font-semibold text-slate-400">Authenticated user</span>
                <span className="text-sm font-bold text-slate-200">{user?.email}</span>
              </div>
              <div className="h-8 w-px bg-slate-800 hidden sm:block" />
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex items-center gap-2 px-4 py-2 border border-slate-800 rounded-xl hover:border-rose-500/40 hover:bg-rose-500/10 text-slate-300 hover:text-rose-400 text-sm font-semibold transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {loggingOut ? (
                  <div className="h-4 w-4 border-2 border-rose-400 border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <>
                    <LogOut className="h-4 w-4" />
                    <span>Log Out</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 z-10">
        {/* Welcome Section */}
        <div className="mb-8 animate-fade-in">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight text-left m-0 md:mb-1">
            Hi, {displayName}!
          </h1>
          <p className="text-slate-400 text-left text-sm mt-1 sm:mt-0">
            Here is a snapshot of your shared finances and split summaries.
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8 animate-slide-up">
          {stats.map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <div
                key={idx}
                className="glass-panel glass-panel-hover p-6 rounded-2xl border border-slate-800 flex items-start gap-4"
              >
                <div
                  className={`p-3 rounded-xl ${stat.type === 'positive'
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : stat.type === 'negative'
                      ? 'bg-rose-500/10 text-rose-400'
                      : 'bg-slate-800 text-slate-400'
                    }`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <div className="text-left">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    {stat.title}
                  </span>
                  <div className="text-2xl font-bold mt-1 text-white">{stat.amount}</div>
                  <span className="text-xs text-slate-500 mt-0.5 block">{stat.desc}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Groups & Quick Actions Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start animate-slide-up">
          {/* Groups List */}
          <div className="glass-panel rounded-2xl border border-slate-800 p-6 lg:col-span-2 space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Users className="h-5 w-5 text-brand-400" />
                Your Groups
              </h3>
              <Link
                to="/groups/create"
                className="text-xs font-bold text-brand-400 hover:text-brand-300 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3 w-3 stroke-[2.5]" />
                Create New
              </Link>
            </div>

            {loadingGroups ? (
              <div className="flex flex-col items-center justify-center py-12">
                <div className="h-8 w-8 border-3 border-brand-400 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-slate-400 text-xs mt-3 font-semibold">Loading your groups...</p>
              </div>
            ) : groupsError ? (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="text-sm text-rose-300 font-medium text-left">{groupsError}</div>
              </div>
            ) : groups.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-slate-800 rounded-xl">
                <Users className="h-10 w-10 text-slate-600 mx-auto mb-3 stroke-[1.5]" />
                <h4 className="text-sm font-bold text-white mb-1">No groups joined yet</h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
                  Create a new group to start splitting bills, or ask a friend for their group invite code.
                </p>
                <div className="flex justify-center gap-3">
                  <Link
                    to="/groups/create"
                    className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl text-xs font-bold text-slate-950 bg-gradient-to-r from-brand-400 to-teal-400 hover:from-brand-500 hover:to-teal-500 transition-all"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    Create a group
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {groups.map((group) => (
                  <Link
                    key={group.id}
                    to={`/groups/${group.id}`}
                    className="flex flex-col p-5 rounded-xl bg-slate-900/40 hover:bg-slate-900/80 border border-slate-800/60 hover:border-brand-500/30 transition-all group text-left"
                  >
                    <div className="flex justify-between items-start gap-2 mb-3">
                      <h4 className="text-base font-bold text-white group-hover:text-brand-400 transition-colors line-clamp-1">
                        {group.name}
                      </h4>
                      <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 tracking-wider shrink-0">
                        {group.invite_code}
                      </span>
                    </div>
                    {group.description && (
                      <p className="text-xs text-slate-400 line-clamp-2 mb-4 leading-relaxed">
                        {group.description}
                      </p>
                    )}
                    <div className="mt-auto pt-3 border-t border-slate-800/60 flex justify-between items-center text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Wallet className="h-3.5 w-3.5 text-slate-400" />
                        {group.budget ? `Budget: ₹${Number(group.budget).toLocaleString()}` : 'No budget set'}
                      </span>
                      <span className="text-brand-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 font-bold">
                        View Details
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar Panel */}
          <div className="space-y-6">
            {/* Join Group via Invite Code Card */}
            <div className="glass-panel rounded-2xl border border-slate-800 p-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Users className="h-5 w-5 text-brand-400" />
                Join a Group
              </h3>
              <form onSubmit={handleJoinGroup} className="space-y-4">
                <div>
                  <label htmlFor="invite-code" className="block text-xs font-semibold text-slate-400 mb-1.5 text-left">
                    Enter Invite Code
                  </label>
                  <input
                    id="invite-code"
                    type="text"
                    required
                    maxLength={8}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="e.g. A9XF72"
                    className="block w-full px-4 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-white placeholder-slate-600 focus-ring sm:text-sm font-bold uppercase tracking-wider text-center"
                    disabled={joining || joinSuccess}
                  />
                </div>

                {joinError && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-start gap-2 animate-fade-in">
                    <AlertCircle className="h-4.5 w-4.5 text-rose-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-rose-300 font-medium text-left">{joinError}</div>
                  </div>
                )}

                {joinSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-2 animate-fade-in">
                    <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-emerald-300 font-medium text-left">Joined successfully! Redirecting...</div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joining || joinSuccess}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold text-slate-300 border border-slate-800 hover:border-brand-500/30 hover:text-brand-400 hover:bg-brand-500/5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {joining ? (
                    <div className="h-4 w-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <span>Join Group</span>
                  )}
                </button>
              </form>
            </div>

            {/* Quick Actions Panel */}
            <div className="glass-panel rounded-2xl border border-slate-800 p-6">
              <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                <Activity className="h-5 w-5 text-brand-400" />
                Quick Actions
              </h3>
              <div className="space-y-3">
                <button
                  onClick={() => navigate('/groups/create')}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-slate-950 bg-gradient-to-r from-brand-400 to-teal-400 hover:from-brand-500 hover:to-teal-500 transition-all cursor-pointer shadow-lg shadow-brand-500/5"
                >
                  <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
                  Create a Group
                </button>
              </div>
            </div>

            <div className="glass-panel rounded-2xl border border-slate-800 p-5 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-left">
                <h4 className="text-sm font-bold text-white">System fully synced</h4>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Your session is actively stored via secure cookie token persistence. Refreshing will not log you out.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-6 text-center border-t border-slate-900 text-xs text-slate-500 font-medium">
        SplitFlow App • Built with React, TS, Tailwind CSS & Supabase
      </footer>
    </div>
  );
};
