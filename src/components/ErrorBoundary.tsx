import { Component, type ReactNode, type ErrorInfo } from 'react';
import { t, useLanguage } from '../i18n';
import { ARMY_STORAGE_KEY, buildCrashReport, readStoredArmy, sendCrashReport } from '../lib/crashReport';

interface Props {
  children: ReactNode;
  /** Called when the user dismisses the error panel (e.g. close the modal). */
  onClose?: () => void;
  /** Short label for what failed, shown in the panel (e.g. "Print View"). */
  label?: string;
  /**
   * 'overlay' (default): a panel over the app, for the modals. 'inline': a box in place of the piece that failed, so one broken unit card
   * leaves the rest of the list usable. 'page': the last resort around the whole app.
   */
  variant?: 'overlay' | 'inline' | 'page';
  /** Inline only: when this value changes the piece is tried again. */
  resetKey?: unknown;
  /** Inline only: takes the broken piece out (removes the unit from the list). */
  onRemove?: () => void;
}
interface State { error: Error | null; repairing: boolean; stack: string; sending: 'idle' | 'sending' | 'sent' | 'failed' }

const HEALED = 'c40k_crash_healed';
const session = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

/**
 * index.html repairs a page left EMPTY by a crash: it clears the stale build and reloads once. That stays the first answer, because a stale
 * build is the usual cause. So the page-level panel is shown only when that repair cannot help: it already ran in this tab, or the same
 * error came back after it.
 */
const repairAlreadyTried = (error: Error) => !!session.get('c40k_sw_selfheal') || session.get(HEALED) === error.message;

/**
 * Catches render/runtime errors in its subtree so a single component crash shows a readable panel
 * instead of blanking the whole app (React unmounts the tree on an uncaught error). Used around the
 * lazy modals — a bad roster used to make Print View blank the entire page with no message —, around each unit card and around the app.
 * The panel can send the error with the open list, so a crash reaches us without the player having to describe it.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, repairing: false, stack: '', sending: 'idle' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error, sending: 'idle' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface it for anyone with the console open / for bug reports.
    console.error('[ErrorBoundary]', this.props.label ?? '', error, info.componentStack);
    this.setState({ stack: info.componentStack ?? '' });
    if (this.props.variant === 'page' && !repairAlreadyTried(error)) {
      session.set(HEALED, error.message);
      // Stay empty while the repair works; if it has not reloaded the page by then, show the panel.
      this.setState({ repairing: true });
      setTimeout(() => this.setState({ repairing: false }), 6000);
      // React does not raise a window error for one it caught; the repair in index.html listens for it.
      window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
    }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  private send = async () => {
    const { error, stack } = this.state;
    if (!error) return;
    this.setState({ sending: 'sending' });
    const ok = await sendCrashReport(buildCrashReport(error, stack, this.props.label ?? 'a view'));
    this.setState({ sending: ok ? 'sent' : 'failed' });
  };

  private download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(readStoredArmy() ?? {}, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'custom40k-army.json'; a.click();
    URL.revokeObjectURL(url);
  };

  private startClean = () => {
    if (!confirm(t(useLanguage.getState().language, 'errStartCleanConfirm'))) return;
    try { sessionStorage.removeItem(ARMY_STORAGE_KEY); } catch { /* storage blocked */ }
    location.reload();
  };

  render() {
    const { error, sending } = this.state;
    const { variant = 'overlay', label, onClose, onRemove } = this.props;
    if (!error) return this.props.children;
    const lang = useLanguage.getState().language;
    // Left empty on purpose: the repair in index.html acts on an empty page.
    if (variant === 'page' && (this.state.repairing || !repairAlreadyTried(error))) return null;

    const plain = 'px-3 py-1.5 bg-zinc-900 border border-zinc-600 text-zinc-300 text-xs hover:bg-zinc-800 uppercase tracking-wide rounded disabled:opacity-50';
    const strong = 'px-3 py-1.5 bg-red-900/60 border border-red-700 text-red-200 text-xs hover:bg-red-800/60 uppercase tracking-wide rounded disabled:opacity-50';
    const report = (
      <button onClick={this.send} disabled={sending === 'sending' || sending === 'sent'} className={strong}>
        {t(lang, sending === 'sending' ? 'bugSending' : sending === 'sent' ? 'errReportSent' : 'errReport')}
      </button>
    );
    const note = <p className="text-[11px] text-zinc-500 mt-2 leading-snug">{t(lang, sending === 'failed' ? 'bugError' : 'errReportNote')}</p>;
    const message = (
      <pre className="text-[11px] text-red-300 bg-black/40 border border-zinc-700 rounded p-2 overflow-auto max-h-40 whitespace-pre-wrap">
        {error.message}
      </pre>
    );

    if (variant === 'inline') return (
      <div role="alert" className="mb-2 border border-red-900/60 bg-red-950/20 px-3 py-2">
        <div className="font-cinzel text-[12px] uppercase tracking-wider text-red-400 mb-1">⚠ {label ?? t(lang, 'errTitle')}</div>
        <p className="text-[11px] text-zinc-400 leading-relaxed mb-2">{t(lang, 'errInlineBody')}</p>
        {message}
        <div className="mt-2 flex flex-wrap gap-2">
          {report}
          <button onClick={() => this.setState({ error: null })} className={plain}>{t(lang, 'errRetry')}</button>
          {onRemove && <button onClick={onRemove} className={plain}>{t(lang, 'removeFromList')}</button>}
        </div>
        {note}
      </div>
    );

    return (
      <div role="alert" className={`fixed inset-0 z-[100] flex items-center justify-center p-6 ${variant === 'page' ? 'bg-zinc-950' : 'bg-black/80'}`}>
        <div className="max-w-lg w-full bg-zinc-900 border-2 border-red-800 rounded p-5 text-zinc-200">
          <div className="text-red-400 font-cinzel uppercase tracking-widest text-sm mb-2">
            {variant === 'page' ? t(lang, 'errTitle') : label ?? t(lang, 'errTitle')}
          </div>
          <p className="text-[13px] text-zinc-300 mb-2">
            {t(lang, variant === 'page' ? 'errPageBody' : 'errBody')}
          </p>
          {message}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {report}
            {variant === 'page' ? (
              <>
                <button onClick={this.download} className={plain}>{t(lang, 'errDownloadList')}</button>
                <button onClick={this.startClean} className={plain}>{t(lang, 'errStartClean')}</button>
                <button onClick={() => location.reload()} className={plain}>{t(lang, 'errReload')}</button>
              </>
            ) : (
              <button onClick={() => { this.setState({ error: null }); onClose?.(); }} className={plain}>{t(lang, 'close')}</button>
            )}
          </div>
          {note}
        </div>
      </div>
    );
  }
}
