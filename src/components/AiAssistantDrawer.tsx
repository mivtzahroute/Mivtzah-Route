import { FormEvent, useRef, useState } from 'react';
import { Loader2, MessageSquare, Send, X } from 'lucide-react';
import { MivtzahBrandMark } from './MivtzahLogo';
import { apiUrl, safeParseJsonResponse } from '../lib/api';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface AiAssistantDrawerProps {
  workspaceContext: {
    activeProjectName?: string;
    activeProjectType?: string;
    activeRouteTitle?: string;
    stopsCount?: number;
    checkedInCount?: number;
    role?: string;
  };
  onClose: () => void;
}

const SUGGESTED_PROMPTS = [
  'How do I add contacts to a project and divide them into routes?',
  'How do I duplicate a project or copy a route to another project?',
  'How do I mark Mezuzah or Tefillin on my contacts?',
  'How do I optimize a route from my start location?',
];

export function AiAssistantDrawer({ workspaceContext, onClose }: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: `Shalom! I'm your Mivtzah Routes AI Helper. Ask me how to organize Projects, add & divide Project Contacts into routes, duplicate projects or copy routes across projects, mark Mezuzah or Tefillin on contacts, optimize stops, or run volunteer check-ins.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  async function sendPrompt(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const historySnapshot = messages;
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(apiUrl('/api/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
          context: workspaceContext,
        }),
      });
      const data = await safeParseJsonResponse<{ reply?: string; error?: string }>(
        res,
        'AI assistant requires the Node backend server. Run npm run dev / npm start or set VITE_API_BASE_URL.'
      );
      if (!res.ok || !data.reply) {
        setError(data.error || 'Unable to get a response from the assistant.');
        return;
      }
      setMessages((prev) => [...prev, { role: 'model', text: data.reply as string }]);
      setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 40);
    } catch {
      setError('Network error while contacting the Mivtzah Routes assistant.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  return (
    <aside
      aria-label="Mivtzah Routes AI Help Assistant"
      className="fixed bottom-4 right-4 z-50 flex h-[540px] w-[calc(100vw-2rem)] max-w-[400px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-teal-800/60 bg-[#005147] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <MivtzahBrandMark size="sm" />
          <div className="min-w-0">
            <h2 className="text-xs font-bold tracking-tight truncate">Mivtzah Routes AI Help</h2>
            <p className="text-[11px] text-teal-200 truncate">
              {workspaceContext.activeProjectName || 'Projects, Contacts & Dispatch Guide'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI helper"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-teal-200 hover:bg-[#0A6A5E] hover:text-white cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F9FC]">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-[#005147] text-white'
                  : 'border border-slate-200 bg-white text-slate-800'
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0D7A6B]" aria-hidden="true" />
            <span>Thinking...</span>
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {error}
          </div>
        )}
      </div>

      {messages.length <= 2 && (
        <div className="border-t border-slate-200 bg-white px-3 py-2 flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendPrompt(q)}
              className="rounded-lg border border-teal-200/80 bg-teal-50/60 px-2.5 py-1 text-[11px] font-medium text-[#005147] hover:bg-teal-100/70 cursor-pointer text-left"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3 flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about projects, contacts, routes..."
          aria-label="Ask AI assistant"
          className="flex-1 min-h-[36px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-[#0D7A6B] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full bg-[#0D7A6B] text-white hover:bg-[#0A6357] disabled:opacity-50 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
