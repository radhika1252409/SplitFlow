import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { sendChatMessage, type ChatMessage } from '../services/aiChat';
import {
  getGroupDetails,
  getGroupExpenses,
  getGroupBalances,
  getUserGroups,
} from '../services/group';
import { supabase } from '../lib/supabase';
import { optimizeDebts } from '../utils/debtOptimizer';
import {
  Brain,
  X,
  Send,
  Trash2,
  Cpu,
  Sparkles,
  User,
  Bot,
} from 'lucide-react';

export const AIChatWidget: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();

  // Determine active group ID from location pathname if useParams fails
  const pathParts = location.pathname.split('/');
  const activeGroupId = pathParts[1] === 'groups' && pathParts[2] ? pathParts[2] : undefined;

  // Widget visibility states
  const [isOpen, setIsOpen] = useState(false);
  const [showApiKeyDrawer, setShowApiKeyDrawer] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => localStorage.getItem('splitflow_gemini_key') || '');

  // Conversation state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);

  // Context compiling variables
  const [activeContext, setActiveContext] = useState('');

  const chatEndRef = useRef<HTMLDivElement>(null);

  // 1. Conversation History Persistence
  const storageKey = activeGroupId ? `splitflow_chat_group_${activeGroupId}` : 'splitflow_chat_global';

  useEffect(() => {
    // Load history when storageKey changes (e.g. user moves between groups)
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      try {
        setMessages(JSON.parse(stored));
      } catch (err) {
        setMessages([]);
      }
    } else {
      // Provide a friendly welcome message if there is no history
      const welcome: ChatMessage = {
        role: 'model',
        parts: [{
          text: activeGroupId
            ? `👋 **Hi! I'm your Group Financial Advisor.**\n\nI have scanned this group's recent expenses, member balances, and budget configurations. Ask me about spending patterns, who owes who, or cost-saving tips!`
            : `👋 **Hi! I'm your SplitFlow Advisor.**\n\nI have summarized your general dashboard balance stats. Ask me anything about your total split balances, or get budgeting recommendations!`
        }]
      };
      setMessages([welcome]);
    }
  }, [storageKey, activeGroupId]);

  useEffect(() => {
    // Save messages on history updates
    if (messages.length > 0) {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    }
  }, [messages, storageKey]);

  // 2. Context Gathering Logic
  useEffect(() => {
    const compileContext = async () => {
      if (!user) return;

      try {
        if (activeGroupId) {
          // GATHER ACTIVE GROUP DETAILS
          const [detailsRes, expRes, balRes] = await Promise.all([
            getGroupDetails(activeGroupId),
            getGroupExpenses(activeGroupId),
            getGroupBalances(activeGroupId),
          ]);

          const group = detailsRes.group;
          const expenses = expRes.expenses || [];
          const balances = balRes.balances || [];

          if (group) {
            let ctx = `ACTIVE WORKSPACE: GROUP VIEW\n`;
            ctx += `Group Name: "${group.name}"\n`;
            ctx += `Description: "${group.description || 'N/A'}"\n`;
            ctx += `Monthly Overall Budget Limit: ₹${group.budget || 'No budget cap set'}\n`;
            ctx += `Category Targets: ${JSON.stringify(group.category_budgets || {})}\n\n`;

            ctx += `MEMBERS NET BALANCES:\n`;
            balances.forEach((b: any) => {
              const meta = group.members?.find((m: any) => m.profile_id === b.profile_id);
              const name = meta?.profile?.full_name || meta?.profile?.email?.split('@')[0] || 'Unknown Member';
              ctx += `- ${name}: ${Number(b.net_balance) >= 0 ? 'owes' : 'owed'} ₹${Math.abs(Number(b.net_balance)).toFixed(2)}\n`;
            });

            ctx += `\nSIMPLIFIED SETTLEMENTS RECOMMENDATIONS:\n`;
            const optimizationBalances = balances.map((b: any) => {
              const meta = group.members?.find((m: any) => m.profile_id === b.profile_id);
              return {
                profileId: b.profile_id,
                fullName: meta?.profile?.full_name || meta?.profile?.email?.split('@')[0] || 'Unknown',
                email: meta?.profile?.email || '',
                netBalance: Number(b.net_balance),
              };
            });
            const optimized = optimizeDebts(optimizationBalances);
            if (optimized.length === 0) {
              ctx += `- All members are completely settled.\n`;
            } else {
              optimized.forEach(tx => {
                ctx += `- ${tx.senderName} owes ${tx.receiverName} ₹${tx.amount.toFixed(2)}\n`;
              });
            }

            ctx += `\nRECENT EXPENSES TIMELINE:\n`;
            expenses.slice(0, 15).forEach(e => {
              const name = e.payer?.full_name || e.payer?.email.split('@')[0] || 'Member';
              ctx += `- [${e.expense_date}] "${e.description}" under Category "${e.category}": ₹${e.amount} (Paid by ${name})\n`;
            });

            setActiveContext(ctx);
          }
        } else {
          // GATHER DASHBOARD STATS
          const [groupRes, balRes] = await Promise.all([
            getUserGroups(user.id),
            supabase.from('v_user_group_balances').select('net_balance').eq('profile_id', user.id),
          ]);

          const groups = groupRes.groups || [];
          const balances = balRes.data || [];

          let totalNet = 0;
          let totalOwed = 0;
          let totalOwe = 0;

          balances.forEach((row: any) => {
            const bal = Number(row.net_balance);
            totalNet += bal;
            if (bal > 0) totalOwed += bal;
            else if (bal < 0) totalOwe += Math.abs(bal);
          });

          let ctx = `ACTIVE WORKSPACE: GENERAL DASHBOARD\n`;
          ctx += `User Email: ${user.email}\n`;
          ctx += `User Combined Net Balance: ₹${totalNet.toFixed(2)}\n`;
          ctx += `User Total Owed: ₹${totalOwed.toFixed(2)}\n`;
          ctx += `User Total Owe: ₹${totalOwe.toFixed(2)}\n\n`;

          ctx += `JOINED GROUPS:\n`;
          groups.forEach((g, idx) => {
            ctx += `${idx + 1}. "${g.name}" (Invite Code: ${g.invite_code}, Budget: ${g.budget ? `₹${g.budget}` : 'Unlimited'})\n`;
          });

          setActiveContext(ctx);
        }
      } catch (err) {
        console.error('Failed to gather context text:', err);
      }
    };

    compileContext();
  }, [activeGroupId, location.pathname, user, isOpen]);

  // 3. Scroll feed to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSendMessage = async (textToSend: string) => {
    if (!textToSend.trim() || loading) return;

    const userMsg: ChatMessage = {
      role: 'user',
      parts: [{ text: textToSend }]
    };

    // Add user message to state
    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setLoading(true);

    try {
      // Send chat message with active compiled context
      const response = await sendChatMessage(textToSend, messages, activeContext);
      
      const modelMsg: ChatMessage = {
        role: 'model',
        parts: [{ text: response.text }]
      };

      setMessages(prev => [...prev, modelMsg]);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    if (!window.confirm('Clear all conversation history?')) return;
    localStorage.removeItem(storageKey);
    setMessages([
      {
        role: 'model',
        parts: [{
          text: activeGroupId
            ? `🧹 Chat history cleared.\n\nAsk me about this group's budgets, settlements, or cost metrics!`
            : `🧹 Chat history cleared.\n\nAsk me about your dashboard metrics or general cost suggestions!`
        }]
      }
    ]);
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('splitflow_gemini_key', apiKeyInput.trim());
    setShowApiKeyDrawer(false);
    window.location.reload(); // reload to instantiate services with new key
  };

  // Quick Prompt Recommendations
  const quickPrompts = activeGroupId
    ? [
        'Who owes who in this group?',
        'Analyze our category budgets',
        'Suggest 3 cost saving tips',
      ]
    : [
        'Summarize my net balances',
        'Explain smart debt optimization',
        'How does SplitFlow protect my data?',
      ];

  if (!user) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
      
      {/* 1. COLLAPSED BUBBLE BUTTON */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="h-14 w-14 rounded-full bg-gradient-to-tr from-purple-500 via-brand-500 to-teal-400 text-slate-950 flex items-center justify-center shadow-2xl shadow-brand-500/25 hover:scale-105 active:scale-95 transition-all duration-300 group cursor-pointer relative"
        >
          <div className="absolute inset-0 rounded-full bg-brand-500/20 animate-ping group-hover:animate-none opacity-75"></div>
          <Brain className="h-6 w-6 stroke-[2] z-10" />
        </button>
      )}

      {/* 2. EXPANDED CHAT PANEL */}
      {isOpen && (
        <div className="w-[22rem] sm:w-[24rem] h-[32rem] bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden glass-panel animate-slide-up">
          
          {/* Header */}
          <div className="p-4 bg-slate-950 border-b border-slate-800 flex justify-between items-center shrink-0">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
                <Sparkles className="h-4.5 w-4.5" />
              </div>
              <div className="text-left">
                <h3 className="text-sm font-bold text-white leading-none">SplitFlow Advisor</h3>
                <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider block mt-1">Context Aware AI</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* API Key settings button */}
              <button
                onClick={() => setShowApiKeyDrawer(!showApiKeyDrawer)}
                className="p-1.5 border border-transparent hover:border-slate-850 hover:bg-slate-900 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
                title="AI Settings"
              >
                <Cpu className="h-4 w-4" />
              </button>

              {/* Clear messages history */}
              <button
                onClick={handleClearChat}
                className="p-1.5 border border-transparent hover:border-slate-850 hover:bg-slate-900 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
                title="Clear Chat History"
              >
                <Trash2 className="h-4 w-4" />
              </button>

              {/* Close Panel */}
              <button
                onClick={() => {
                  setIsOpen(false);
                  setShowApiKeyDrawer(false);
                }}
                className="p-1.5 border border-transparent hover:border-slate-850 hover:bg-slate-900 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* API KEY CONFIG DRAWER OVERLAY */}
          {showApiKeyDrawer && (
            <form onSubmit={handleSaveKey} className="p-4 bg-slate-950 border-b border-slate-850 space-y-2 text-left animate-fade-in">
              <h4 className="text-xs font-bold text-white flex items-center gap-1">
                <Cpu className="h-3.5 w-3.5 text-purple-400" />
                Gemini API Authorization
              </h4>
              <p className="text-[10px] text-slate-500 leading-normal">
                Credentials are saved only in your local browser and are never transmitted to outside database servers.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-white focus-ring"
                />
                <button
                  type="submit"
                  className="px-3 py-1 bg-brand-500 text-slate-950 rounded-lg text-xs font-bold transition-all hover:bg-brand-400 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 scroll-smooth">
            {messages.map((msg, i) => {
              const isAI = msg.role === 'model';
              
              return (
                <div key={i} className={`flex items-start gap-2.5 ${isAI ? 'justify-start' : 'justify-end'}`}>
                  {isAI && (
                    <div className="h-7 w-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center shrink-0 border border-purple-500/10">
                      <Bot className="h-4.5 w-4.5" />
                    </div>
                  )}
                  
                  <div className={`p-3 max-w-[80%] rounded-2xl text-xs leading-relaxed text-left ${
                    isAI 
                      ? 'bg-slate-950/40 text-slate-300 border border-slate-850/60 rounded-tl-none font-medium prose prose-invert max-w-none' 
                      : 'bg-gradient-to-tr from-brand-500/10 to-teal-500/10 text-brand-200 border border-brand-500/20 rounded-tr-none font-bold'
                  }`}>
                    {/* Basic parsing for markdown bullet points, bold tags, code tags */}
                    {msg.parts.map((p, partIdx) => (
                      <div key={partIdx} className="space-y-1.5 whitespace-pre-wrap">
                        {p.text.split('\n').map((line, lineIdx) => {
                          if (line.startsWith('* ') || line.startsWith('- ')) {
                            return (
                              <div key={lineIdx} className="pl-3.5 relative text-slate-300 font-medium">
                                <span className="absolute left-1 top-1.5 h-1.5 w-1.5 rounded-full bg-purple-400" />
                                {line.substring(2)}
                              </div>
                            );
                          }
                          
                          // Basic check for bold lines
                          if (line.trim().startsWith('**') && line.trim().endsWith('**')) {
                            return <div key={lineIdx} className="font-extrabold text-white mt-2 first:mt-0">{line.replace(/\*\*/g, '')}</div>;
                          }

                          // Inline code blocks / lists formatting
                          return <div key={lineIdx}>{line}</div>;
                        })}
                      </div>
                    ))}
                  </div>

                  {!isAI && (
                    <div className="h-7 w-7 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {/* Loading Indicator */}
            {loading && (
              <div className="flex items-start gap-2.5 justify-start animate-pulse">
                <div className="h-7 w-7 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center shrink-0 border border-purple-500/10">
                  <Bot className="h-4.5 w-4.5" />
                </div>
                <div className="p-3 bg-slate-950/40 border border-slate-850/60 rounded-2xl rounded-tl-none flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400 animate-bounce delay-100" />
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400 animate-bounce delay-200" />
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400 animate-bounce delay-300" />
                </div>
              </div>
            )}
            
            <div ref={chatEndRef} />
          </div>

          {/* Quick Prompts Feed */}
          {messages.length < 5 && !loading && (
            <div className="px-4 py-2 shrink-0 flex flex-wrap gap-1.5 justify-start border-t border-slate-850 bg-slate-950/20">
              {quickPrompts.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendMessage(p)}
                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-850 hover:border-purple-500/30 hover:bg-slate-800 rounded-lg text-[10px] font-semibold text-slate-400 hover:text-white transition-all text-left truncate max-w-full cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          {/* Input Panel */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage(inputText);
            }}
            className="p-3 bg-slate-950 border-t border-slate-800 flex gap-2 items-center shrink-0"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask Advisor something..."
              disabled={loading}
              className="flex-1 px-3.5 py-2 bg-slate-900/60 border border-slate-800 focus-ring rounded-xl text-xs text-white placeholder-slate-600 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !inputText.trim()}
              className="h-8.5 w-8.5 rounded-xl bg-purple-500 text-white flex items-center justify-center transition-all hover:bg-purple-600 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 shadow-lg shadow-purple-500/15"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

        </div>
      )}

    </div>
  );
};
