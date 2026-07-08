import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getGroupDetails,
  getGroupExpenses,
  getGroupSettlements,
  getGroupBalances,
  createExpenseWithSplits,
  createSettlement,
  deleteExpense,
  updateGroupBudget,
  type GroupDetails as GroupDetailsType,
  type Expense,
  type Settlement,
  type UserGroupBalance,
} from '../services/group';
import { optimizeDebts } from '../utils/debtOptimizer';
import { getBudgetRecommendations } from '../services/aiAdvisor';
import {
  ArrowLeft,
  Wallet,
  Copy,
  Check,
  Info,
  User,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Brain,
  CheckCircle2,
  AlertTriangle,
  Handshake,
  Cpu,
  Sparkles,
  Settings,
} from 'lucide-react';

export const GroupDetails: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const { user: currentUser } = useAuth();

  // Base details state
  const [group, setGroup] = useState<GroupDetailsType | null>(null);
  const [loadingGroup, setLoadingGroup] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Tab State
  const [activeTab, setActiveTab] = useState<'expenses' | 'budget' | 'settlement'>('expenses');

  // Business entities state
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [balances, setBalances] = useState<UserGroupBalance[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // AI Advisor State
  const [aiRecommendations, setAiRecommendations] = useState<any>(null);
  const [loadingAI, setLoadingAI] = useState(false);
  const [customApiKey, setCustomApiKey] = useState(() => localStorage.getItem('splitflow_gemini_key') || '');
  const [showApiKeyPanel, setShowApiKeyPanel] = useState(false);

  // Modal / Form toggle states
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [isManagingBudgets, setIsManagingBudgets] = useState(false);

  // Add Expense Form State
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState('Food');
  const [expPaidBy, setExpPaidBy] = useState('');
  const [expSplitMembers, setExpSplitMembers] = useState<string[]>([]);
  const [expError, setExpError] = useState<string | null>(null);
  const [expSubmitting, setExpSubmitting] = useState(false);

  // Budget Config Form State
  const [monthlyBudgetLimit, setMonthlyBudgetLimit] = useState('');
  const [categoryBudgetsConfig, setCategoryBudgetsConfig] = useState<Record<string, string>>({
    Food: '',
    Travel: '',
    Entertainment: '',
    Utilities: '',
    Other: '',
  });
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [budgetSubmitting, setBudgetSubmitting] = useState(false);

  const budgetCategories = ['Food', 'Travel', 'Entertainment', 'Utilities', 'Other'];

  // Initialize and reload data
  const loadGroupDetails = async () => {
    if (!groupId) return;
    try {
      const { group: fetchedGroup, error: fetchError } = await getGroupDetails(groupId);
      if (fetchError) {
        setError(fetchError.message);
      } else if (fetchedGroup) {
        setGroup(fetchedGroup);
        // Default paid-by & split members configuration for the expense form
        setExpPaidBy(currentUser?.id || '');
        const memberIds = fetchedGroup.members?.map(m => m.profile_id) || [];
        setExpSplitMembers(memberIds);

        // Load budget limits form defaults
        setMonthlyBudgetLimit(fetchedGroup.budget ? String(fetchedGroup.budget) : '');
        const limits = fetchedGroup.category_budgets || {};
        const config: Record<string, string> = {};
        budgetCategories.forEach(cat => {
          config[cat] = limits[cat] ? String(limits[cat]) : '';
        });
        setCategoryBudgetsConfig(config);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred while fetching group info');
    } finally {
      setLoadingGroup(false);
    }
  };

  const loadFinancialData = async () => {
    if (!groupId) return;
    setLoadingData(true);
    try {
      const [expRes, setRes, balRes] = await Promise.all([
        getGroupExpenses(groupId),
        getGroupSettlements(groupId),
        getGroupBalances(groupId),
      ]);

      if (expRes.error) console.error('Expenses error:', expRes.error);
      if (setRes.error) console.error('Settlements error:', setRes.error);
      if (balRes.error) console.error('Balances error:', balRes.error);

      setExpenses(expRes.expenses || []);
      setSettlements(setRes.settlements || []);
      setBalances(balRes.balances || []);
    } catch (err) {
      console.error('Failed to load group financial data:', err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    setLoadingGroup(true);
    loadGroupDetails();
  }, [groupId, currentUser]);

  useEffect(() => {
    loadFinancialData();
  }, [groupId]);

  const handleCopyInviteCode = () => {
    if (!group?.invite_code) return;
    navigator.clipboard.writeText(group.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Add Expense Submission
  const handleAddExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || !currentUser) return;

    if (!expDescription.trim()) {
      setExpError('Description is required');
      return;
    }
    const amt = parseFloat(expAmount);
    if (isNaN(amt) || amt <= 0) {
      setExpError('Amount must be a positive number');
      return;
    }
    if (expSplitMembers.length === 0) {
      setExpError('At least one member must be selected to split the cost');
      return;
    }

    setExpError(null);
    setExpSubmitting(true);
    try {
      const { error: createError } = await createExpenseWithSplits(
        groupId,
        expDescription.trim(),
        amt,
        expPaidBy,
        expSplitMembers,
        expCategory
      );

      if (createError) {
        setExpError(createError.message || 'Failed to record expense');
      } else {
        setIsAddingExpense(false);
        setExpDescription('');
        setExpAmount('');
        setExpCategory('Food');
        // Reload details & stats
        await loadFinancialData();
        // Clear old AI recommendations since the spend data changed
        setAiRecommendations(null);
      }
    } catch (err: any) {
      setExpError(err.message || 'An unexpected error occurred');
    } finally {
      setExpSubmitting(false);
    }
  };

  // Delete Expense Handler
  const handleDeleteExpense = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this expense? All corresponding splits will be deleted.')) return;
    try {
      const { error: delError } = await deleteExpense(id);
      if (delError) {
        alert(delError.message || 'Failed to delete expense');
      } else {
        await loadFinancialData();
        setAiRecommendations(null);
      }
    } catch (err: any) {
      alert(err.message || 'Error deleting expense');
    }
  };

  // Settle Debt Handler
  const handleSettleDebt = async (senderId: string, receiverId: string, amount: number) => {
    if (!groupId) return;
    const senderName = group?.members?.find(m => m.profile_id === senderId)?.profile?.full_name || 'Sender';
    const receiverName = group?.members?.find(m => m.profile_id === receiverId)?.profile?.full_name || 'Receiver';

    if (!window.confirm(`Record a settlement transaction? \n${senderName} paid ${receiverName} ₹${amount.toFixed(2)}`)) return;

    try {
      const { error: settleError } = await createSettlement(groupId, senderId, receiverId, amount);
      if (settleError) {
        alert(settleError.message || 'Failed to record settlement');
      } else {
        await loadFinancialData();
      }
    } catch (err: any) {
      alert(err.message || 'Error processing settlement');
    }
  };

  // Configure Budgets Submission
  const handleBudgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId) return;

    setBudgetError(null);
    setBudgetSubmitting(true);

    const overall = monthlyBudgetLimit.trim() ? parseFloat(monthlyBudgetLimit) : null;
    if (overall !== null && (isNaN(overall) || overall <= 0)) {
      setBudgetError('Overall budget must be a positive number');
      setBudgetSubmitting(false);
      return;
    }

    const limits: Record<string, number> = {};
    for (const cat of budgetCategories) {
      const val = categoryBudgetsConfig[cat].trim();
      if (val) {
        const parsed = parseFloat(val);
        if (isNaN(parsed) || parsed <= 0) {
          setBudgetError(`Budget limit for ${cat} must be a positive number`);
          setBudgetSubmitting(false);
          return;
        }
        limits[cat] = parsed;
      }
    }

    try {
      const { group: updated, error: budgetUpdateError } = await updateGroupBudget(groupId, overall, limits);
      if (budgetUpdateError) {
        setBudgetError(budgetUpdateError.message || 'Failed to update budget settings');
      } else if (updated) {
        setGroup(prev => prev ? { ...prev, budget: updated.budget, category_budgets: updated.category_budgets } : null);
        setIsManagingBudgets(false);
        setAiRecommendations(null);
      }
    } catch (err: any) {
      setBudgetError(err.message || 'An unexpected error occurred');
    } finally {
      setBudgetSubmitting(false);
    }
  };

  // Run AI Recommendations
  const runAIRecommendations = async () => {
    if (!group) return;
    setLoadingAI(true);
    try {
      const insights = await getBudgetRecommendations(group, expenses, customApiKey);
      setAiRecommendations(insights);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingAI(false);
    }
  };

  // Save Gemini Key to Local Storage
  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('splitflow_gemini_key', customApiKey.trim());
    setShowApiKeyPanel(false);
  };

  // Helper mapping members profiles
  const memberMap = React.useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    group?.members?.forEach(m => {
      if (m.profile) {
        map.set(m.profile_id, {
          name: m.profile.full_name || m.profile.email.split('@')[0],
          email: m.profile.email
        });
      }
    });
    return map;
  }, [group]);

  // Compute stats for debt optimizer
  const optimizationBalances = React.useMemo(() => {
    return balances.map(b => {
      const meta = memberMap.get(b.profile_id);
      return {
        profileId: b.profile_id,
        fullName: meta?.name || 'Unknown',
        email: meta?.email || 'unknown@company.com',
        netBalance: Number(b.net_balance)
      };
    });
  }, [balances, memberMap]);

  const optimizedTransactions = React.useMemo(() => {
    return optimizeDebts(optimizationBalances);
  }, [optimizationBalances]);

  // Filtering expenses
  const filteredExpenses = React.useMemo(() => {
    return expenses.filter(exp => {
      const matchSearch = exp.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        exp.payer?.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        exp.payer?.email.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCategory = categoryFilter === 'All' || exp.category === categoryFilter;
      return matchSearch && matchCategory;
    });
  }, [expenses, searchQuery, categoryFilter]);

  // Budget calculations
  const totalSpending = React.useMemo(() => {
    return expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
  }, [expenses]);

  const categorySpending = React.useMemo(() => {
    const map: Record<string, number> = {};
    expenses.forEach(exp => {
      const cat = exp.category || 'Other';
      map[cat] = (map[cat] || 0) + Number(exp.amount);
    });
    return map;
  }, [expenses]);

  const isMember = group?.members?.some((m) => m.profile_id === currentUser?.id);

  if (loadingGroup) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center">
        <div className="h-10 w-10 border-4 border-brand-400 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-slate-400 text-sm mt-4 font-semibold">Loading group space...</p>
      </div>
    );
  }

  if (error || !group || !isMember) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="glass-panel p-8 rounded-2xl border border-slate-800 text-center max-w-md w-full">
          <div className="inline-flex items-center justify-center p-3 rounded-full bg-rose-500/10 text-rose-400 mb-4">
            <Info className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-bold text-white mb-2">
            {!isMember && group ? 'Unauthorized Access' : 'Failed to load group'}
          </h3>
          <p className="text-slate-400 text-sm mb-6">
            {!isMember && group
              ? 'You are not a member of this group. Please join using the invite code on the dashboard.'
              : error || "We couldn't retrieve the details for this group."}
          </p>
          <Link
            to="/dashboard"
            className="inline-flex justify-center items-center py-2.5 px-5 bg-slate-900 border border-slate-800 rounded-xl text-sm font-semibold text-slate-300 hover:border-slate-700 hover:bg-slate-800 transition-all cursor-pointer"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col relative overflow-hidden">
      {/* Decorative Gradients */}
      <div className="absolute top-[-30%] right-[-10%] w-[60rem] h-[60rem] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-30%] left-[-10%] w-[60rem] h-[60rem] rounded-full bg-teal-500/5 blur-[120px] pointer-events-none" />

      {/* Navigation Header */}
      <nav className="glass-panel border-b border-slate-800/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <div className="flex items-center gap-4">
              <Link to="/dashboard" className="text-slate-400 hover:text-white transition-colors cursor-pointer">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <div className="h-4 w-px bg-slate-800" />
              <div className="text-left">
                <span className="text-[10px] font-bold text-brand-400 uppercase tracking-widest block">Active Group</span>
                <span className="text-base font-bold text-white tracking-tight">{group.name}</span>
              </div>
            </div>
            {/* Invite Code Badge */}
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-lg py-1.5 px-3">
              <span className="text-[10px] font-bold font-mono text-brand-400 select-all">{group.invite_code?.toUpperCase()}</span>
              <button
                onClick={handleCopyInviteCode}
                className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                title="Copy Invite Code"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 z-10 space-y-6">

        {/* Tab Selection */}
        <div className="flex border-b border-slate-800/80 gap-6">
          <button
            onClick={() => setActiveTab('expenses')}
            className={`pb-3 text-sm font-bold tracking-tight transition-all relative cursor-pointer ${activeTab === 'expenses' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Expenses Log
            {activeTab === 'expenses' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-500 rounded-full" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('budget')}
            className={`pb-3 text-sm font-bold tracking-tight transition-all relative cursor-pointer ${activeTab === 'budget' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Budgets & AI Advisor
            {activeTab === 'budget' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-500 rounded-full" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('settlement')}
            className={`pb-3 text-sm font-bold tracking-tight transition-all relative cursor-pointer ${activeTab === 'settlement' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
          >
            Settlements & Optimization
            {activeTab === 'settlement' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-500 rounded-full" />
            )}
          </button>
        </div>

        {/* LOADING INDICATOR FOR DATA RELOADS */}
        {loadingData && (
          <div className="h-1 bg-slate-900 overflow-hidden rounded-full">
            <div className="h-full bg-brand-500 animate-pulse-subtle w-1/3 rounded-full"></div>
          </div>
        )}

        {/* TAB 1: EXPENSES LOG */}
        {activeTab === 'expenses' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

            {/* Left Col: Lists expenses */}
            <div className="lg:col-span-2 space-y-4">

              {/* Search and Filters */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search expenses, payers..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-white focus-ring font-medium"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-4 py-2 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-300 font-semibold cursor-pointer"
                >
                  <option value="All">All Categories</option>
                  {budgetCategories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              {/* Expense List */}
              <div className="glass-panel rounded-2xl border border-slate-800 p-6 space-y-4">
                <div className="flex justify-between items-center border-b border-slate-800/80 pb-4">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Wallet className="h-5 w-5 text-brand-400" />
                    Transactions Timeline
                  </h3>
                  <button
                    onClick={() => setIsAddingExpense(true)}
                    className="inline-flex items-center gap-1.5 py-1.5 px-3 bg-gradient-to-r from-brand-400 to-teal-400 hover:from-brand-500 hover:to-teal-500 text-slate-950 rounded-xl text-xs font-bold transition-all shadow-md shadow-brand-500/5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                    Record Expense
                  </button>
                </div>

                {filteredExpenses.length === 0 ? (
                  <div className="text-center py-12">
                    <Wallet className="h-10 w-10 text-slate-600 mx-auto mb-3 stroke-[1.5]" />
                    <h4 className="text-sm font-bold text-white mb-1">No transactions found</h4>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      {expenses.length === 0
                        ? "No expenses have been recorded for this group yet. Click 'Record Expense' to get started."
                        : "No expenses match your search query or category filters."}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {filteredExpenses.map((exp) => {
                      const payerName = exp.payer?.full_name || exp.payer?.email.split('@')[0] || 'Unknown';
                      const isPayer = exp.paid_by === currentUser?.id;

                      return (
                        <div key={exp.id} className="py-4.5 flex items-start justify-between gap-4 first:pt-0 last:pb-0 group/exp">
                          <div className="flex items-start gap-3.5 text-left">
                            <div className="h-10 w-10 rounded-xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center shrink-0">
                              <span className="text-[10px] font-bold text-slate-500 uppercase">
                                {new Date(exp.expense_date).toLocaleDateString(undefined, { month: 'short' })}
                              </span>
                              <span className="text-sm font-extrabold text-slate-200">
                                {new Date(exp.expense_date).getDate()}
                              </span>
                            </div>
                            <div>
                              <h4 className="text-sm font-bold text-white leading-snug">{exp.description}</h4>
                              <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
                                <span>Paid by <strong className="text-slate-300 font-semibold">{payerName}</strong></span>
                                <span className="h-1 w-1 rounded-full bg-slate-700" />
                                <span className="px-2 py-0.5 rounded-md bg-slate-800/80 text-[10px] font-bold text-brand-400 border border-slate-700/30">
                                  {exp.category}
                                </span>
                              </p>
                              {/* Splits Breakdown Drawer */}
                              <div className="mt-2 text-[11px] text-slate-500 leading-normal flex gap-1.5 flex-wrap">
                                <span>Split:</span>
                                {exp.splits?.map(split => {
                                  const name = split.profile?.full_name || split.profile?.email.split('@')[0] || 'Member';
                                  return (
                                    <span key={split.id} className="bg-slate-900 border border-slate-800/60 rounded px-1.5 py-0.5 text-slate-400">
                                      {name}: ₹{Number(split.amount).toFixed(2)}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-base font-extrabold text-white">
                              ₹{Number(exp.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                            {isPayer && (
                              <button
                                onClick={() => handleDeleteExpense(exp.id)}
                                className="p-1.5 border border-slate-800 rounded-lg text-slate-500 hover:text-rose-400 hover:border-rose-500/20 hover:bg-rose-500/5 transition-all opacity-0 group-hover/exp:opacity-100 cursor-pointer"
                                title="Delete Expense"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right Col: Group stats summary */}
            <div className="space-y-6">

              {/* Personal Balance Card */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">Your Net Balance</h3>
                {(() => {
                  const myBal = balances.find(b => b.profile_id === currentUser?.id);
                  const net = myBal ? Number(myBal.net_balance) : 0;

                  return (
                    <div className="space-y-2">
                      <div className={`text-3xl font-extrabold ${net > 0.009 ? 'text-emerald-400' : net < -0.009 ? 'text-rose-400' : 'text-white'}`}>
                        {net > 0.009 ? '+' : ''}₹{net.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <p className="text-xs text-slate-500 leading-normal">
                        {net > 0.009
                          ? 'You paid more than your share. Other members will settle with you.'
                          : net < -0.009
                            ? 'You owe money to other members. Go to the Settle tab to resolve.'
                            : 'You are completely settled up!'}
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Members List summary */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4 flex justify-between items-center">
                  <span>Group Members</span>
                  <span className="text-xs text-slate-500">{group.members?.length} active</span>
                </h3>
                <div className="divide-y divide-slate-900 space-y-2">
                  {group.members?.map(member => {
                    const balanceRow = balances.find(b => b.profile_id === member.profile_id);
                    const net = balanceRow ? Number(balanceRow.net_balance) : 0;
                    const name = member.profile?.full_name || member.profile?.email.split('@')[0] || 'Member';

                    return (
                      <div key={member.id} className="flex justify-between items-center py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-6 w-6 rounded bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
                            <User className="h-3.5 w-3.5" />
                          </div>
                          <span className="text-xs font-semibold text-white truncate max-w-[120px]">{name}</span>
                        </div>
                        <span className={`text-xs font-bold ${net > 0.009 ? 'text-emerald-400' : net < -0.009 ? 'text-rose-400' : 'text-slate-400'}`}>
                          {net > 0.009 ? 'owes' : net < -0.009 ? 'owed' : 'settled'}: ₹{Math.abs(net).toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB 2: BUDGETS & AI ADVISOR */}
        {activeTab === 'budget' && (
          <div className="space-y-6">

            {/* Budgets Tracker Header Panel */}
            <div className="glass-panel p-6 rounded-2xl border border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 text-left">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-brand-500/10 text-brand-400 border border-brand-500/20 mb-3">
                  <TrendingUp className="h-3 w-3" />
                  Budget Progress Tracker
                </span>
                <h2 className="text-xl font-bold text-white">Monthly Shared Budgets</h2>
                <p className="text-slate-400 text-xs mt-1 leading-relaxed max-w-xl">
                  Configure dynamic targets to prevent group overspending. Use the AI Advisor for predictive forecasts.
                </p>
              </div>
              <button
                onClick={() => setIsManagingBudgets(true)}
                className="shrink-0 inline-flex items-center gap-1.5 py-2.5 px-4 bg-slate-900 border border-slate-800 hover:border-slate-700 hover:bg-slate-800/80 text-slate-300 rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                <Settings className="h-4 w-4" />
                Configure Budgets
              </button>
            </div>

            {/* Budget Progress Bars grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">

              {/* Overall Budget Card */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left md:col-span-1 space-y-4">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">Overall Budget Limit</span>
                <div className="flex justify-between items-end">
                  <div className="text-2xl font-extrabold text-white">
                    ₹{group.budget ? Number(group.budget).toLocaleString() : 'No Limit'}
                  </div>
                  <div className="text-xs text-slate-400 font-semibold">
                    Spent: ₹{totalSpending.toLocaleString()}
                  </div>
                </div>

                {group.budget && (
                  <div className="space-y-2">
                    <div className="h-2.5 w-full bg-slate-900 border border-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${totalSpending > Number(group.budget)
                            ? 'bg-rose-500 animate-pulse-subtle'
                            : (totalSpending / Number(group.budget)) > 0.8
                              ? 'bg-amber-500'
                              : 'bg-gradient-to-r from-brand-400 to-teal-400'
                          }`}
                        style={{ width: `${Math.min((totalSpending / Number(group.budget)) * 100, 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-500">
                      <span>{Math.round((totalSpending / Number(group.budget)) * 100)}% Spent</span>
                      <span>₹{(Number(group.budget) - totalSpending).toLocaleString()} Left</span>
                    </div>
                  </div>
                )}

                {totalSpending > (group.budget || 0) && group.budget && (
                  <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 rounded-xl flex gap-2 animate-fade-in">
                    <AlertTriangle className="text-rose-400 w-4 h-4 shrink-0 mt-0.5" />
                    <span className="text-[11px] font-medium text-rose-300">
                      Warning: Group has exceeded its configured monthly spending budget by ₹{(totalSpending - Number(group.budget)).toLocaleString()}!
                    </span>
                  </div>
                )}
              </div>

              {/* Category Budgets Card */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left md:col-span-2 space-y-4">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">Category Budget Limits</span>

                {Object.keys(group.category_budgets || {}).length === 0 ? (
                  <div className="text-center py-6">
                    <Info className="h-6 w-6 text-slate-600 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">No category limits defined. Click 'Configure Budgets' to set category spending caps.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {Object.keys(group.category_budgets || {}).map(cat => {
                      const limit = (group.category_budgets as any)[cat] || 0;
                      const spent = categorySpending[cat] || 0;
                      const pct = limit > 0 ? (spent / limit) * 100 : 0;
                      const overspent = spent > limit;

                      return (
                        <div key={cat} className="p-3 bg-slate-900/40 border border-slate-850 rounded-xl space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="text-xs font-bold text-white">{cat}</span>
                            <span className="text-[10px] font-bold text-slate-400">₹{spent.toFixed(0)} of ₹{limit.toFixed(0)}</span>
                          </div>
                          <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${overspent ? 'bg-rose-500' : pct > 80 ? 'bg-amber-500' : 'bg-brand-500'}`}
                              style={{ width: `${Math.min(pct, 100)}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[9px] font-bold text-slate-500">
                            <span>{pct.toFixed(0)}% consumed</span>
                            <span className={overspent ? 'text-rose-400' : ''}>
                              {overspent ? `Over: ₹${(spent - limit).toFixed(0)}` : `Left: ₹${(limit - spent).toFixed(0)}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>

            {/* AI Advisor Panel */}
            <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-800/80 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
                    <Brain className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white flex items-center gap-1.5">
                      AI Financial Advisor
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase tracking-wider">
                        Gemini Pro
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500">Intelligent spending projections and category optimization</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setShowApiKeyPanel(!showApiKeyPanel)}
                    className="p-2 border border-slate-800 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 transition-all cursor-pointer"
                    title="Gemini API Key Settings"
                  >
                    <Cpu className="h-4 w-4" />
                  </button>

                  <button
                    onClick={runAIRecommendations}
                    disabled={loadingAI}
                    className="inline-flex items-center gap-2 py-2 px-4.5 bg-gradient-to-r from-purple-500 to-brand-500 hover:from-purple-600 hover:to-brand-600 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-lg shadow-purple-500/10"
                  >
                    {loadingAI ? (
                      <>
                        <div className="h-3 w-3 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        Generating...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Analyze Spend Data
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Gemini Key Local Entry drawer */}
              {showApiKeyPanel && (
                <form onSubmit={handleSaveApiKey} className="p-4 bg-slate-900 border border-slate-850 rounded-xl space-y-3 animate-fade-in">
                  <h4 className="text-xs font-bold text-white">Set Local Gemini API Key</h4>
                  <p className="text-[11px] text-slate-400 leading-normal">
                    This key is saved only in your local browser cache (`localStorage`) and will not be sent to the backend. Leave blank to run standard offline heuristics.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={customApiKey}
                      onChange={(e) => setCustomApiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-white focus-ring"
                    />
                    <button
                      type="submit"
                      className="px-3 bg-brand-500 text-slate-950 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Save Key
                    </button>
                  </div>
                </form>
              )}

              {/* recommendations layout */}
              {aiRecommendations ? (
                <div className="space-y-4 animate-fade-in">

                  {/* Forecast alert */}
                  <div className={`p-4 rounded-xl border flex gap-3 ${aiRecommendations.isOverspendingDetected ? 'bg-rose-500/10 border-rose-500/20 text-rose-300' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'}`}>
                    {aiRecommendations.isOverspendingDetected ? (
                      <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-400" />
                    ) : (
                      <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-400" />
                    )}
                    <div className="text-xs">
                      <strong className="block text-white mb-0.5">Budget Alert Forecast</strong>
                      {aiRecommendations.forecastText}
                    </div>
                  </div>

                  {/* Recommendations Text rendered */}
                  <div className="p-5 bg-slate-900/30 border border-slate-850 rounded-xl text-sm leading-relaxed text-slate-300 markdown-body prose prose-invert max-w-none">
                    {aiRecommendations.recommendations.split('\n').map((line: string, i: number) => {
                      if (line.startsWith('### ')) {
                        return <h4 key={i} className="text-white font-extrabold mt-4 mb-2 first:mt-0 text-sm border-b border-slate-800 pb-1">{line.replace('### ', '')}</h4>;
                      } else if (line.startsWith('## ')) {
                        return <h3 key={i} className="text-white font-black mt-5 mb-2 first:mt-0 text-base">{line.replace('## ', '')}</h3>;
                      } else if (line.startsWith('* ') || line.startsWith('- ')) {
                        return <li key={i} className="ml-4 list-disc text-xs text-slate-300 mt-1">{line.replace(/^[*-\s]+/, '')}</li>;
                      } else if (line.trim().startsWith('**') && line.trim().endsWith('**')) {
                        return <p key={i} className="text-xs font-bold text-white mt-3 mb-1">{line.replace(/\*\*/g, '')}</p>;
                      }
                      return <p key={i} className="text-xs text-slate-400 mt-2 first:mt-0">{line}</p>;
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8 border border-dashed border-slate-800 rounded-xl text-slate-500">
                  <Sparkles className="h-8 w-8 text-slate-650 mx-auto mb-2 animate-pulse" />
                  <h4 className="text-xs font-bold text-white mb-0.5">Generate Smart Advisor Report</h4>
                  <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                    Click 'Analyze Spend Data' to load an automated forecast of current trends, overspending alerts, and saving optimizations.
                  </p>
                </div>
              )}

            </div>

          </div>
        )}

        {/* TAB 3: SETTLEMENTS & OPTIMIZATION */}
        {activeTab === 'settlement' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

            {/* Left Col: Debt simplification optimizer */}
            <div className="lg:col-span-2 space-y-6">

              {/* Debt optimizer transactions */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left space-y-4">
                <div className="border-b border-slate-800/80 pb-4">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-brand-500/10 text-brand-400 border border-brand-500/20 mb-3">
                    <Handshake className="h-3 w-3" />
                    Smart Optimization Enabled
                  </span>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    Min-Flow Consolidated Settlements
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-normal">
                    This algorithm simplifies transfers to resolve outstanding group debts in the minimum possible steps.
                  </p>
                </div>

                {optimizedTransactions.length === 0 ? (
                  <div className="text-center py-12">
                    <CheckCircle2 className="h-10 w-10 text-emerald-500/60 mx-auto mb-3 stroke-[1.5]" />
                    <h4 className="text-sm font-bold text-white mb-1">Everyone is settled up!</h4>
                    <p className="text-xs text-slate-400">There are no outstanding balances to optimize.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {optimizedTransactions.map((tx, idx) => (
                      <div key={idx} className="p-4 bg-slate-900/60 border border-slate-800/80 rounded-xl flex items-center justify-between gap-4">
                        <div className="text-xs text-slate-300">
                          <strong className="text-white font-bold">{tx.senderName}</strong> owes{' '}
                          <strong className="text-white font-bold">{tx.receiverName}</strong>
                          <div className="mt-1 text-[10px] text-slate-500 font-mono uppercase tracking-wider">
                            Direct Settlement Path
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-lg font-black text-white">
                            ₹{tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                          <button
                            onClick={() => handleSettleDebt(tx.senderId, tx.receiverId, tx.amount)}
                            className="py-1.5 px-3 bg-brand-500/10 hover:bg-brand-500 text-brand-400 hover:text-slate-950 border border-brand-500/20 rounded-lg text-[10px] font-bold tracking-tight transition-all cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Settlement History Log */}
              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left space-y-4">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-800/80 pb-3">
                  Historical Settlements
                </h3>

                {settlements.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No settlements recorded for this group yet.</p>
                ) : (
                  <div className="divide-y divide-slate-850 space-y-1">
                    {settlements.map((settle) => {
                      const senderName = settle.sender?.full_name || settle.sender?.email.split('@')[0] || 'Member';
                      const receiverName = settle.receiver?.full_name || settle.receiver?.email.split('@')[0] || 'Member';
                      return (
                        <div key={settle.id} className="py-3 flex justify-between items-center text-xs text-slate-300">
                          <div>
                            <span className="text-slate-400">
                              <strong className="text-white">{senderName}</strong> paid{' '}
                              <strong className="text-white">{receiverName}</strong>
                            </span>
                            <span className="block text-[9px] text-slate-500 mt-0.5">
                              {new Date(settle.created_at).toLocaleDateString(undefined, {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <span className="font-extrabold text-emerald-400">
                            +₹{Number(settle.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>

            {/* Right Col: Raw balances list */}
            <div className="space-y-6">

              <div className="glass-panel p-6 rounded-2xl border border-slate-800 text-left">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
                  Raw Financial Balances
                </h3>
                <div className="space-y-3">
                  {balances.map(b => {
                    const name = memberMap.get(b.profile_id)?.name || 'Member';
                    const net = Number(b.net_balance);

                    return (
                      <div key={b.profile_id} className="flex justify-between items-center text-xs">
                        <span className="font-medium text-slate-300">{name}</span>
                        {net > 0.009 ? (
                          <span className="font-semibold text-emerald-400">Owed ₹{net.toFixed(2)}</span>
                        ) : net < -0.009 ? (
                          <span className="font-semibold text-rose-400">Owes ₹{Math.abs(net).toFixed(2)}</span>
                        ) : (
                          <span className="text-slate-500 font-medium">Settled up</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

          </div>
        )}

      </main>

      {/* OVERLAY MODAL: RECORD EXPENSE */}
      {isAddingExpense && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 glass-panel shadow-2xl animate-slide-up text-left">
            <h3 className="text-lg font-bold text-white border-b border-slate-800/80 pb-3 mb-4">Record New Expense</h3>

            {expError && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl flex gap-2">
                <AlertTriangle className="text-rose-400 w-5 h-5 shrink-0 mt-0.5" />
                <span className="text-rose-300 text-sm">{expError}</span>
              </div>
            )}

            <form onSubmit={handleAddExpenseSubmit} className="space-y-4">

              {/* DESCRIPTION */}
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="e.g. Pizza, Taxi, Hotel booking"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 focus-ring rounded-xl text-white sm:text-sm font-medium"
                />
              </div>

              {/* AMOUNT & CATEGORY GRID */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 focus-ring rounded-xl text-white sm:text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Category</label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus-ring rounded-xl text-slate-300 sm:text-sm font-semibold cursor-pointer"
                  >
                    {budgetCategories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* PAID BY */}
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Paid By</label>
                <select
                  value={expPaidBy}
                  onChange={(e) => setExpPaidBy(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus-ring rounded-xl text-slate-300 sm:text-sm font-semibold cursor-pointer"
                >
                  {group.members?.map(m => {
                    const name = m.profile?.full_name || m.profile?.email.split('@')[0] || 'Member';
                    return (
                      <option key={m.profile_id} value={m.profile_id}>
                        {name} {m.profile_id === currentUser?.id ? '(You)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* SPLIT SPLITTING MEMBERS */}
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Split Between</label>
                <div className="p-3 bg-slate-950 border border-slate-850 rounded-xl max-h-32 overflow-y-auto space-y-2.5">
                  {group.members?.map(m => {
                    const name = m.profile?.full_name || m.profile?.email.split('@')[0] || 'Member';
                    const isChecked = expSplitMembers.includes(m.profile_id);

                    return (
                      <label key={m.id} className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-300 select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setExpSplitMembers([...expSplitMembers, m.profile_id]);
                            } else {
                              setExpSplitMembers(expSplitMembers.filter(id => id !== m.profile_id));
                            }
                          }}
                          className="rounded text-brand-500 focus:ring-brand-500 h-4 w-4 bg-slate-900 border-slate-800 cursor-pointer"
                        />
                        {name}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* SUBMIT BUTTONS */}
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setIsAddingExpense(false)}
                  className="px-4 py-2 border border-slate-850 hover:border-slate-800 hover:bg-slate-950 rounded-xl text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={expSubmitting}
                  className="px-4 py-2 bg-gradient-to-r from-brand-400 to-teal-400 hover:from-brand-500 hover:to-teal-500 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {expSubmitting ? 'Recording...' : 'Add Transaction'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* OVERLAY MODAL: CONFIGURE BUDGETS */}
      {isManagingBudgets && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 glass-panel shadow-2xl animate-slide-up text-left">
            <h3 className="text-lg font-bold text-white border-b border-slate-800/80 pb-3 mb-4">Configure Budget Limits</h3>

            {budgetError && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl flex gap-2">
                <AlertTriangle className="text-rose-400 w-5 h-5 shrink-0 mt-0.5" />
                <span className="text-rose-300 text-sm">{budgetError}</span>
              </div>
            )}

            <form onSubmit={handleBudgetSubmit} className="space-y-4">

              {/* OVERALL LIMIT */}
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1">Overall Monthly Budget (₹)</label>
                <input
                  type="number"
                  placeholder="e.g. 20000 (leave blank for no limit)"
                  value={monthlyBudgetLimit}
                  onChange={(e) => setMonthlyBudgetLimit(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 focus-ring rounded-xl text-white sm:text-sm font-medium"
                />
              </div>

              {/* CATEGORY LIMITS */}
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-1 border-b border-slate-850 pb-1 mb-2">
                  Category Limits (₹)
                </label>
                <div className="space-y-3.5 max-h-48 overflow-y-auto pr-1">
                  {budgetCategories.map(cat => (
                    <div key={cat} className="flex justify-between items-center gap-4">
                      <span className="text-xs font-bold text-slate-300">{cat} Budget</span>
                      <input
                        type="number"
                        placeholder="Unlimited"
                        value={categoryBudgetsConfig[cat]}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCategoryBudgetsConfig(prev => ({ ...prev, [cat]: val }));
                        }}
                        className="w-32 px-3 py-1.5 bg-slate-950 border border-slate-800 focus-ring rounded-lg text-xs font-semibold text-white text-right"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* BUTTONS */}
              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setIsManagingBudgets(false)}
                  className="px-4 py-2 border border-slate-855 hover:border-slate-800 hover:bg-slate-950 rounded-xl text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={budgetSubmitting}
                  className="px-4 py-2 bg-gradient-to-r from-brand-400 to-teal-400 hover:from-brand-500 hover:to-teal-500 text-slate-950 rounded-xl text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {budgetSubmitting ? 'Saving...' : 'Save Settings'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
};
